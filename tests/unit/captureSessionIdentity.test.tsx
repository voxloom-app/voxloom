/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureEvent } from '../../src/services/capture/types';
import { useDogfoodCapture } from '../../src/services/stt/useDogfoodCapture';
import { createMockSttModelStore } from '../../src/services/stt/mockStt';
import { createStubDeliveryAdapter } from '../../src/services/delivery';

// Only IPC/OS boundaries are synthetic; capture ownership and STT are real.
vi.unmock('../../src/services/capture/useCaptureState');
vi.unmock('../../src/services/capture/captureService');
const { invoke, listen } = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({ listen }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
let event: (payload: CaptureEvent) => void;
let starts: Array<{ request_id: string; generation: number }>;

beforeEach(() => {
  starts = [];
  listen.mockReset().mockImplementation(async (name, callback) => {
    if (name === 'capture:event') event = (payload) => callback({ payload });
    return () => {};
  });
  invoke.mockReset().mockImplementation(async (command, args) => {
    if (command === 'capture_status') return null;
    if (command === 'capture_list_devices') return [];
    if (command === 'capture_start') {
      const owner = { request_id: args.requestId, generation: starts.length + 1 };
      starts.push(owner);
      return { ...owner, mode: 'full' };
    }
    if (command === 'dictation_cancel_finish' || command === 'capture_cancel') return true;
    if (command === 'stt_transcribe') return { text: 'Synthetic current speech.', language: 'en' };
  });
});

async function setup(modelId = 'whisper-base.en') {
  const store = createMockSttModelStore();
  await store.download(modelId);
  const history = vi.fn();
  const copy = vi.fn();
  const h = renderHook(() => useDogfoodCapture({
    modelId, createModelStore: () => store,
    clipboard: { copy }, clipboardFallback: false, onHistoryRecord: history,
    deliveryPlatform: createStubDeliveryAdapter({ clipboard: { copy } }),
  }));
  await act(async () => {});
  await act(async () => { await h.result.current.start(); });
  return { ...h, store, history, copy };
}

function stopEvent(owner = starts[0], id = 'predecessor-pcm'): CaptureEvent {
  return { ...owner, kind: 'capture-stopped', audio: { id, duration_ms: 700, sample_rate_hz: 16000 } };
}

describe('per-dictation capture terminal ownership', () => {
  it.each(['whisper-tiny.en', 'whisper-base.en', 'whisper-large-v3-turbo', 'parakeet-tdt-0.6b-v2', 'parakeet-tdt-0.6b-v3'])(
    'releases late %s PCM with its predecessor lease, never the successor request', async (modelId) => {
      const h = await setup(modelId);
      const oldPreparation = invoke.mock.calls.find(([command]) => command === 'stt_prepare')?.[1].requestId;
      await act(async () => { await h.result.current.stop(); });
      const validation = deferred<Awaited<ReturnType<typeof h.store.status>>>();
      const available = await h.store.status(modelId);
      h.store.status = vi.fn(() => validation.promise);
      let starting!: Promise<void>;
      act(() => { h.result.current.cancel(); starting = h.result.current.start(); });
      await waitFor(() => expect(h.store.status).toHaveBeenCalled());
      await act(async () => { event(stopEvent()); });
      expect(h.result.current.phase).toBe('starting');
      expect(invoke.mock.calls.filter(([command, args]) => command === 'stt_release' && args.bufferId === 'predecessor-pcm'))
        .toEqual([['stt_release', { requestId: oldPreparation ?? 'pcm-predecessor-pcm', bufferId: 'predecessor-pcm' }]]);
      await act(async () => { validation.resolve(available); await starting; });
      const newPreparation = invoke.mock.calls.filter(([command]) => command === 'stt_prepare')[1]?.[1].requestId;
      if (newPreparation) {
        expect(newPreparation).not.toBe(oldPreparation);
        expect(invoke).not.toHaveBeenCalledWith('stt_cancel', { requestId: newPreparation });
        expect(invoke).not.toHaveBeenCalledWith('stt_release', { requestId: newPreparation });
      }
      expect(h.result.current.phase).toBe('recording');
      expect(h.history).not.toHaveBeenCalled();
      expect(h.copy).not.toHaveBeenCalled();
    });

  it.each(['stopped', 'cancelled', 'error'] as const)('keeps a late %s terminal on its cancelled predecessor during restart', async (kind) => {
    const h = await setup();
    await act(async () => { await h.result.current.stop(); });
    act(() => h.result.current.cancel());
    const validation = deferred<Awaited<ReturnType<typeof h.store.status>>>();
    const available = await h.store.status('whisper-base.en');
    h.store.status = vi.fn(() => validation.promise);
    let starting!: Promise<void>;
    act(() => { starting = h.result.current.start('gesture'); });
    await waitFor(() => expect(h.store.status).toHaveBeenCalled());
    await act(async () => {
      event(kind === 'stopped' ? stopEvent() : kind === 'cancelled'
        ? { ...starts[0], kind: 'capture-cancelled' }
        : { ...starts[0], kind: 'capture-error', category: 'capture-unavailable', message: 'Old microphone failed' });
    });
    const pendingPhase = h.result.current.phase;
    await act(async () => { validation.resolve(available); await starting; });
    expect(pendingPhase).toBe('starting');
    expect(h.result.current.phase).toBe('recording');
    expect(h.result.current.scopeReady).toBe(true);
    expect(invoke.mock.calls.filter(([command]) => command === 'stt_transcribe')).toHaveLength(0);
    expect(h.history).not.toHaveBeenCalled();
    expect(h.copy).not.toHaveBeenCalled();
    // The successor's genuine terminal still transcribes normally.
    await act(async () => { event(stopEvent(starts[1], 'successor-pcm')); });
    await waitFor(() => expect(h.history).toHaveBeenCalledWith(expect.objectContaining({ id: 'dogfood-successor-pcm' })));
    expect(h.result.current.phase).toBe('success');
  });

  it('preserves a normal current stop and its native identity', async () => {
    const h = await setup();
    await act(async () => { event(stopEvent()); });
    await waitFor(() => expect(h.history).toHaveBeenCalledOnce());
    expect(h.result.current.captureState).toMatchObject({ ...starts[0], kind: 'stopped' });
    expect(h.result.current.phase).toBe('success');
  });

  it('keeps a delayed stop-command failure on its original capture during restart', async () => {
    const h = await setup();
    const stopping = deferred<void>();
    const native = invoke.getMockImplementation()!;
    invoke.mockImplementation((command, args) => command === 'capture_stop' ? stopping.promise : native(command, args));
    let stopped!: Promise<void>;
    act(() => { stopped = h.result.current.stop(); });
    act(() => h.result.current.cancel());
    const validation = deferred<Awaited<ReturnType<typeof h.store.status>>>();
    const available = await h.store.status('whisper-base.en');
    h.store.status = vi.fn(() => validation.promise);
    let starting!: Promise<void>;
    act(() => { starting = h.result.current.start(); });
    await waitFor(() => expect(h.store.status).toHaveBeenCalled());
    await act(async () => { stopping.reject(new Error('Old stop failed')); await stopped; });
    const pendingPhase = h.result.current.phase;
    await act(async () => { event({ ...starts[0], kind: 'capture-cancelled' }); });
    await act(async () => { validation.resolve(available); await starting; });
    expect(pendingPhase).toBe('starting');
    expect(h.result.current.phase).toBe('recording');
  });

  it('does not join optimistic cancellation to a same-turn restart', async () => {
    const h = await setup();
    const validation = deferred<Awaited<ReturnType<typeof h.store.status>>>();
    const available = await h.store.status('whisper-base.en');
    h.store.status = vi.fn(() => validation.promise);
    let starting!: Promise<void>;
    act(() => { h.result.current.cancel(); starting = h.result.current.start(); });
    await waitFor(() => expect(h.store.status).toHaveBeenCalled());
    const pendingPhase = h.result.current.phase;
    await act(async () => { event({ ...starts[0], kind: 'capture-cancelled' }); });
    await act(async () => { validation.resolve(available); await starting; });
    expect(pendingPhase).toBe('starting');
    expect(h.result.current.phase).toBe('recording');
    expect(h.result.current.scopeReady).toBe(true);
  });
});
