/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureEvent, CaptureStatus } from '../../src/services/capture/types';
import { useDogfoodCapture } from '../../src/services/stt/useDogfoodCapture';
import { createMockSttModelStore } from '../../src/services/stt/mockStt';
import { createStubDeliveryAdapter } from '../../src/services/delivery';

vi.unmock('../../src/services/capture/useCaptureState');
vi.unmock('../../src/services/capture/captureService');
const { invoke, listen } = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({ listen }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
let event: (payload: CaptureEvent) => void;
let starts: CaptureStatus[];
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
      const status: CaptureStatus = { request_id: args.requestId, generation: starts.length + 1, mode: 'full' };
      starts.push(status);
      return status;
    }
    if (command === 'dictation_cancel_finish' || command === 'capture_cancel') return true;
    if (command === 'stt_transcribe') return { text: 'Synthetic speech.', language: 'en' };
  });
});

async function setup(modelId: string) {
  const store = createMockSttModelStore();
  await store.download(modelId);
  const history = vi.fn();
  const toast = vi.fn();
  const clipboard = { copy: vi.fn() };
  const h = renderHook(() => useDogfoodCapture({
    modelId, createModelStore: () => store, clipboard,
    onHistoryRecord: history, onToast: toast, deliveryPlatform: createStubDeliveryAdapter({ clipboard }),
  }));
  await act(async () => {});
  return { ...h, store, history, toast, clipboard };
}

function stopped(owner: CaptureStatus, id: string): CaptureEvent {
  return { kind: 'capture-stopped', request_id: owner.request_id, generation: owner.generation,
    audio: { id, duration_ms: 700, sample_rate_hz: 16000 } };
}

describe('hold restart during native microphone admission', () => {
  it('does not retire stopped PCM before transcription when a late start reply rejects', async () => {
    // Conditional IPC hardening: the native worker returns Ok after spawning;
    // an admitted start rejecting here models an unestablished transport loss.
    const h = await setup('whisper-large-v3-turbo');
    let rejectAdmission!: (error: unknown) => void;
    const admission = new Promise<CaptureStatus>((_resolve, reject) => { rejectAdmission = reject; });
    const native = invoke.getMockImplementation()!;
    invoke.mockImplementation((command, args) => {
      if (command === 'capture_start' && starts.length === 0) {
        starts.push({ request_id: args.requestId, generation: 1, mode: 'full' });
        return admission;
      }
      return native(command, args);
    });
    let first!: Promise<void>;
    act(() => { first = h.result.current.start('gesture'); });
    await waitFor(() => expect(starts).toHaveLength(1));
    const oldPreparation = invoke.mock.calls.find(([c]) => c === 'stt_prepare')![1].requestId;
    let second!: Promise<void>;
    act(() => { void h.result.current.stop(); second = h.result.current.start('gesture'); });
    await act(async () => {
      event(stopped(starts[0], 'before-late-rejection'));
      rejectAdmission(new Error('synthetic delayed capture_start IPC rejection'));
      await first;
    });
    await act(async () => { await second; });
    expect(starts).toHaveLength(2);
    expect(h.result.current.phase).toBe('recording');
    // The permissive IPC double can transcribe after a bare retirement, so
    // History alone is insufficient: preserve the reviewer's stronger fence.
    expect(invoke).not.toHaveBeenCalledWith('stt_release', { requestId: oldPreparation });
    await waitFor(() => expect(h.history).toHaveBeenCalledWith(expect.objectContaining({ id: 'dogfood-before-late-rejection' })));
    expect(invoke).toHaveBeenCalledWith('stt_release', { requestId: oldPreparation, bufferId: 'before-late-rejection' });
    const transcribeIndex = invoke.mock.calls.findIndex(([c, args]) => c === 'stt_transcribe'
      && args.requestId === oldPreparation && args.bufferId === 'before-late-rejection');
    const releaseIndex = invoke.mock.calls.findIndex(([c, args]) => c === 'stt_release' && args.requestId === oldPreparation);
    expect(transcribeIndex).toBeGreaterThanOrEqual(0);
    expect(releaseIndex).toBeGreaterThan(transcribeIndex);
    const newPreparation = invoke.mock.calls.filter(([c]) => c === 'stt_prepare')[1][1].requestId;
    expect(invoke).not.toHaveBeenCalledWith('stt_release', { requestId: newPreparation });
    expect(invoke).not.toHaveBeenCalledWith('stt_cancel', { requestId: newPreparation });
    expect(h.toast).not.toHaveBeenCalledWith(expect.stringContaining('rejection'));
    expect(h.clipboard.copy).not.toHaveBeenCalled();
    await act(async () => { event(stopped(starts[1], 'after-late-rejection')); });
    await waitFor(() => expect(h.history).toHaveBeenCalledWith(expect.objectContaining({ id: 'dogfood-after-late-rejection' })));
    expect(h.result.current.phase).toBe('success');
    expect(invoke).toHaveBeenCalledWith('stt_release', { requestId: newPreparation, bufferId: 'after-late-rejection' });
    // Only the successor delivers (the stub has no insert, so it Copies).
    expect(h.clipboard.copy).toHaveBeenCalledExactlyOnceWith('Synthetic speech.');
  });

  it('honors a second hold while the predecessor speech preparation admission is deferred', async () => {
    const h = await setup('whisper-large-v3-turbo');
    const admission = deferred<void>();
    const native = invoke.getMockImplementation()!;
    let preparations = 0;
    invoke.mockImplementation((command, args) => {
      if (command === 'stt_prepare' && ++preparations === 1) return admission.promise;
      return native(command, args);
    });
    let first!: Promise<void>;
    act(() => { first = h.result.current.start('gesture'); });
    await waitFor(() => expect(preparations).toBe(1));
    let second!: Promise<void>;
    act(() => { void h.result.current.stop(); second = h.result.current.start('gesture'); void h.result.current.start('gesture'); });
    await act(async () => { await second; });
    expect(starts).toHaveLength(1);
    expect(preparations).toBe(2);
    expect(h.result.current.phase).toBe('recording');
    await act(async () => { admission.resolve(); await first; });
    expect(starts).toHaveLength(1);
    expect(h.result.current.phase).toBe('recording');
    const [oldRequest, newRequest] = invoke.mock.calls.filter(([c]) => c === 'stt_prepare').map(([, args]) => args.requestId);
    expect(invoke).toHaveBeenCalledWith('stt_release', { requestId: oldRequest });
    expect(invoke).not.toHaveBeenCalledWith('stt_release', { requestId: newRequest });
    expect(invoke).not.toHaveBeenCalledWith('stt_cancel', { requestId: newRequest });
  });

  it('releases a failed predecessor preparation without retiring the waiting successor', async () => {
    const h = await setup('whisper-large-v3-turbo');
    const admission = deferred<CaptureStatus>();
    const native = invoke.getMockImplementation()!;
    invoke.mockImplementation((command, args) => {
      if (command === 'capture_start' && starts.length === 0) {
        starts.push({ request_id: args.requestId, generation: 1, mode: 'full' });
        return admission.promise;
      }
      return native(command, args);
    });
    let first!: Promise<void>;
    act(() => { first = h.result.current.start('gesture'); });
    await waitFor(() => expect(starts).toHaveLength(1));
    const oldRequest = invoke.mock.calls.find(([c]) => c === 'stt_prepare')![1].requestId;
    let second!: Promise<void>;
    act(() => { void h.result.current.stop(); second = h.result.current.start('gesture'); });
    await act(async () => { admission.resolve(starts[0]); await first; });
    await act(async () => { event({ kind: 'capture-error', request_id: starts[0].request_id, generation: 1,
      category: 'capture-unavailable', message: 'Synthetic predecessor failure' }); });
    await act(async () => { await second; });
    expect(h.result.current.phase).toBe('recording');
    expect(invoke).toHaveBeenCalledWith('stt_release', { requestId: oldRequest });
    const newRequest = invoke.mock.calls.filter(([c]) => c === 'stt_prepare')[1][1].requestId;
    expect(invoke).not.toHaveBeenCalledWith('stt_release', { requestId: newRequest });
    expect(invoke).not.toHaveBeenCalledWith('stt_cancel', { requestId: newRequest });
    expect(h.toast).not.toHaveBeenCalledWith('Synthetic predecessor failure');
    expect(h.history).not.toHaveBeenCalled();
  });

  it.each(['whisper-base.en', 'whisper-large-v3-turbo'])(
    'stops the pending %s predecessor before recording a coalesced second hold', async (modelId) => {
      const h = await setup(modelId);
      const admission = deferred<CaptureStatus>();
      const native = invoke.getMockImplementation()!;
      invoke.mockImplementation((command, args) => {
        if (command === 'capture_start' && starts.length === 0) {
          starts.push({ request_id: args.requestId, generation: 1, mode: 'full' });
          return admission.promise;
        }
        return native(command, args);
      });
      let first!: Promise<void>;
      act(() => { first = h.result.current.start('gesture'); });
      await waitFor(() => expect(starts).toHaveLength(1));
      const predecessorPreparation = invoke.mock.calls.find(([c]) => c === 'stt_prepare')?.[1].requestId;
      let second!: Promise<void>;
      act(() => {
        void h.result.current.stop();
        second = h.result.current.start('gesture');
        void h.result.current.start('gesture');
      });
      await act(async () => { admission.resolve(starts[0]); await first; });
      // The early stop can precede native admission. The admitted predecessor
      // still needs its post-admission stop; the successor must not see busy.
      expect(invoke.mock.calls.filter(([c]) => c === 'capture_stop')).toHaveLength(2);
      expect(starts).toHaveLength(1);
      expect(h.result.current.phase).toBe('starting');
      await act(async () => { event(stopped(starts[0], 'old-hold')); });
      await act(async () => { await second; });
      expect(starts).toHaveLength(2);
      expect(h.result.current.phase).toBe('recording');
      expect(h.toast).not.toHaveBeenCalledWith(expect.stringMatching(/already active/));
      // A clean released predecessor keeps its own History/PCM ownership.
      await waitFor(() => expect(h.history).toHaveBeenCalledWith(expect.objectContaining({ id: 'dogfood-old-hold' })));
      if (predecessorPreparation) {
        expect(invoke).toHaveBeenCalledWith('stt_release', { requestId: predecessorPreparation, bufferId: 'old-hold' });
      }
      const successorPreparation = invoke.mock.calls.filter(([c]) => c === 'stt_prepare')[1]?.[1].requestId;
      if (successorPreparation) {
        expect(invoke).not.toHaveBeenCalledWith('stt_cancel', { requestId: successorPreparation });
        expect(invoke).not.toHaveBeenCalledWith('stt_release', { requestId: successorPreparation });
      }
      const calls = h.history.mock.calls.length;
      await act(async () => { event({ kind: 'capture-cancelled', request_id: starts[0].request_id, generation: 1 }); });
      expect(h.result.current.phase).toBe('recording');
      expect(h.history).toHaveBeenCalledTimes(calls);
      // The superseded predecessor never delivers.
      expect(h.clipboard.copy).not.toHaveBeenCalled();
      await act(async () => { event(stopped(starts[1], 'new-hold')); });
      await waitFor(() => expect(h.history).toHaveBeenCalledWith(expect.objectContaining({ id: 'dogfood-new-hold' })));
      expect(h.result.current.phase).toBe('success');
      // Only the successor delivers (the stub has no insert, so it Copies).
      expect(h.clipboard.copy).toHaveBeenCalledExactlyOnceWith('Synthetic speech.');
    });
});
