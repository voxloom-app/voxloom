import { afterEach, expect, it, vi } from 'vitest';
import { emit } from '@tauri-apps/api/event';
import { dogfoodTranscribeAndCopy } from '../../../src/services/stt/dogfoodPath';
import { createMockSttEngine } from '../../../src/services/stt/mockStt';
import { tracePhase } from '../../../src/services/stt/stallTrace';

vi.mock('@tauri-apps/api/event', () => ({ emit: vi.fn(async () => {}) }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true }));

it('marks a packaged Mac dictation without a special build environment', async () => {
  vi.stubEnv('VITE_STALL_TRACE', undefined);
  vi.stubEnv('PROD', true);
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('MacIntel');
  try {
    const stop = tracePhase('recording');
    stop?.();
    expect(emit).toHaveBeenCalledWith('stall:mark', 'recording');
  } finally {
    vi.restoreAllMocks();
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it('bounds renderer pings when IPC stops responding and clears them on phase change', async () => {
  vi.stubEnv('VITE_STALL_TRACE', '1');
  vi.useFakeTimers();
  const stop = tracePhase('cleaning');
  await vi.advanceTimersByTimeAsync(6000);
  expect(emit).toHaveBeenCalledTimes(4);
  let resume!: () => void;
  vi.mocked(emit).mockImplementationOnce(() => new Promise<void>(resolve => { resume = resolve; }));
  await vi.advanceTimersByTimeAsync(180000);
  expect(emit).toHaveBeenCalledTimes(5);
  stop?.();
  resume();
  await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('bounds unacknowledged emissions across session restarts', async () => {
  vi.stubEnv('VITE_STALL_TRACE', '1');
  vi.useFakeTimers();
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  vi.mocked(emit).mockImplementation(() => blocked);
  for (let i = 0; i < 100; i++) {
    const stop = tracePhase('transcribing');
    await vi.advanceTimersByTimeAsync(2100);
    stop?.();
  }
  expect(vi.mocked(emit).mock.calls.filter(([, mark]) => mark === 'Pulse')).toHaveLength(1);
  expect(emit).toHaveBeenCalledTimes(33);
  release();
  await vi.advanceTimersByTimeAsync(0);
  tracePhase('idle');
  expect(emit).toHaveBeenCalledTimes(34);
});

it.each([false, true])('blocked target after cleanup (trace=%s)', async (enabled) => {
  vi.stubEnv('VITE_STALL_TRACE', enabled ? '1' : '0');
  let release!: () => void;
  let signal!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const entered = new Promise<void>(resolve => { signal = resolve; });
  const copy = vi.fn(async () => {});
  const target = {
    appName: 'private', appPid: 7, capturedAt: 1, elementId: 'private',
    elementRole: 'AXTextArea', insertable: true, kind: 'insertable' as const, reason: null,
  };
  const insertText = vi.fn().mockResolvedValue(undefined);
  const pending = dogfoodTranscribeAndCopy({
    audio: { duration_ms: 200, id: 'private', sample_rate_hz: 16_000 },
    clipboard: { copy },
    modelId: 'whisper-large-v3-turbo',
    createEngine: modelId => createMockSttEngine({ modelId, transcriptText: 'private' }),
    cleanup: async finalText => ({ status: 'fallback', reason: 'timeout', finalText }),
    deliveryPlatform: {
      clipboardRead: vi.fn(), clipboardRestore: vi.fn(), clipboardWrite: vi.fn(), insertText,
      snapshotTarget: async () => { signal(); await gate; return target; },
      validateTarget: async () => target,
    },
  });
  await entered;
  const stages = () => vi.mocked(emit).mock.calls.map(([, stage]) => stage);
  expect(insertText).not.toHaveBeenCalled();
  expect(stages()).toEqual(enabled ? ['Stt', 'TextReady', 'Timeout', 'Guard', 'Target'] : []);
  release();
  expect((await pending).delivery.status).toBe('inserted');
  expect(insertText).toHaveBeenCalledOnce();
  expect(copy).not.toHaveBeenCalled();
  expect(stages().slice(-2)).toEqual(enabled ? ['Delivery', 'DeliveryReturned'] : []);
  expect(JSON.stringify(vi.mocked(emit).mock.calls)).not.toContain('private');
});
