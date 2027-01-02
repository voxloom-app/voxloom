/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureState } from '../../src/services/capture/types';
import type { UseCaptureStateResult } from '../../src/services/capture/useCaptureState';
import { useDogfoodCapture } from '../../src/services/stt/useDogfoodCapture';
import { createMockSttModelStore } from '../../src/services/stt/mockStt';
import { createStubDeliveryAdapter } from '../../src/services/delivery';
import { releaseStoppedPcm } from '../../src/services/stt/prepareSession';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }));
vi.mock('../../src/services/capture/useCaptureState', () => ({ useCaptureState: () => null }));
vi.mock('../../src/services/shortcut/cancelScope', () => ({ beginCancelScope: async () => ({ dispose: async () => {}, finish: async () => true }) }));
const audio = { id: 'owned-stopped-pcm', duration_ms: 700, sample_rate_hz: 16000 };
const models = ['whisper-tiny.en', 'whisper-base.en', 'whisper-large-v3-turbo', 'parakeet-tdt-0.6b-v2', 'parakeet-tdt-0.6b-v3'];
beforeEach(() => { invoke.mockReset().mockResolvedValue(undefined); });

async function setup(modelId: string, ownedCaptureOnly = false, stalledBinding = false) {
  const store = createMockSttModelStore();
  await store.download(modelId);
  const api = {
    captureState: { kind: 'idle' }, startFullCaptureSession: vi.fn().mockResolvedValue('started'),
    cancelActiveCapture: vi.fn(), stopFullCapture: vi.fn().mockResolvedValue(undefined),
  } as unknown as UseCaptureStateResult;
  const dogfood = vi.fn().mockRejectedValue(new Error('Synthetic failure before native transcription'));
  const history = vi.fn();
  const clipboard = { copy: vi.fn() };
  const platform = createStubDeliveryAdapter({ clipboard });
  if (stalledBinding) platform.pasteBinding = () => new Promise(() => {});
  const h = renderHook(({ state }: { state: CaptureState }) => useDogfoodCapture({
    modelId, captureApi: { ...api, captureState: state }, createModelStore: () => store,
    clipboard, deliveryPlatform: platform, dogfood, ownedCaptureOnly, onHistoryRecord: history,
  }), { initialProps: { state: { kind: 'idle' } as CaptureState } });
  return { ...h, dogfood, history };
}
function releases() {
  return invoke.mock.calls.filter(([command, args]) => command === 'stt_release' && args.bufferId === audio.id);
}

it('repeats only a finished buffer’s disposal if the IPC reply never arrives', async () => {
  vi.useFakeTimers();
  try {
    invoke.mockReturnValueOnce(new Promise(() => {}));
    const done = releaseStoppedPcm(audio.id);
    expect(releases()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(releases()).toHaveLength(2);
    expect(releases()[1]).toEqual(releases()[0]);
    await done;
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

describe.each(models)('stopped PCM disposal for %s', (modelId) => {
  it('retries only disposal after a lost final acknowledgement', async () => {
    const h = await setup(modelId);
    await act(async () => { await h.result.current.start(); });
    let lost = true;
    invoke.mockImplementation(async (command, args) => {
      if (command === 'stt_release' && args.bufferId === audio.id && lost) {
        lost = false;
        throw new Error('Synthetic IPC loss');
      }
    });
    h.rerender({ state: { kind: 'stopped', audio } });
    await waitFor(() => expect(releases()).toHaveLength(2));
    expect(releases()[1][1]).toEqual({ bufferId: audio.id, requestId: `pcm-${audio.id}` });
    expect(h.dogfood).toHaveBeenCalledTimes(1);
    expect(h.history).not.toHaveBeenCalled();
  });
  it.each(['cancelled', 'unowned', 'pre-invoke-failure'] as const)('releases exactly the stopped buffer after %s', async (ending) => {
    const h = await setup(modelId, ending === 'unowned');
    if (ending !== 'unowned') await act(async () => { await h.result.current.start(); });
    if (ending === 'cancelled') act(() => h.result.current.cancel());
    h.rerender({ state: { kind: 'stopped', audio } });
    await waitFor(() => expect(releases()).toHaveLength(1));
    h.rerender({ state: { kind: 'stopped', audio } });
    expect(releases()).toHaveLength(1);
    expect(h.dogfood).toHaveBeenCalledTimes(ending === 'pre-invoke-failure' ? 1 : 0);
    expect(h.history).not.toHaveBeenCalled();
    expect(h.result.current.phase).toBe(ending === 'cancelled' ? 'cancelled' : ending === 'unowned' ? 'idle' : 'error');
    const preparation = invoke.mock.calls.find(([command]) => command === 'stt_prepare');
    if (preparation) expect(releases()[0][1].requestId).toBe(preparation[1].requestId);
  });

  it('releases after cancellation while the binding lookup remains pending', async () => {
    const h = await setup(modelId, false, true);
    await act(async () => { await h.result.current.start(); });
    h.rerender({ state: { kind: 'stopped', audio } });
    await waitFor(() => expect(h.result.current.phase).toBe('transcribing'));
    act(() => h.result.current.cancel());
    await waitFor(() => expect(releases()).toHaveLength(1));
    expect(h.dogfood).not.toHaveBeenCalled();
    expect(h.result.current.phase).toBe('cancelled');
  });
});

describe.each(models.slice(2))('disposal independent of %s admission', (modelId) => {
  it.each(['pending', 'rejected'] as const)('releases cancelled PCM while preparation is %s', async (admission) => {
    let resolve!: () => void;
    let reject!: (reason: unknown) => void;
    const preparing = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
    invoke.mockImplementation((command: string) => command === 'stt_prepare' ? preparing : Promise.resolve());
    const h = await setup(modelId);
    let starting!: Promise<void>;
    act(() => { starting = h.result.current.start(); });
    await waitFor(() => expect(invoke.mock.calls.some(([command]) => command === 'stt_prepare')).toBe(true));
    const requestId = invoke.mock.calls.find(([command]) => command === 'stt_prepare')![1].requestId;
    act(() => h.result.current.cancel());
    if (admission === 'rejected') await act(async () => { reject(new Error('Synthetic admission refusal')); await starting; });
    h.rerender({ state: { kind: 'stopped', audio } });
    await waitFor(() => expect(releases()).toHaveLength(1));
    expect(releases()[0][1]).toEqual({ requestId, bufferId: audio.id });
    expect(h.dogfood).not.toHaveBeenCalled();
    expect(h.history).not.toHaveBeenCalled();
    expect(h.result.current.phase).toBe('cancelled');
    if (admission === 'pending') await act(async () => { resolve(); await starting; });
  });
});
