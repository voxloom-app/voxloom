/** @vitest-environment jsdom */
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureErrorCategory, CaptureEvent, CaptureStatus } from '../../src/services/capture/types';
import { LoomBar } from '../../src/features/home/LoomBar';
import { useDogfoodCapture, type UseDogfoodCaptureResult } from '../../src/services/stt/useDogfoodCapture';
import { createMockSttModelStore } from '../../src/services/stt/mockStt';

vi.unmock('../../src/services/capture/useCaptureState');
vi.unmock('../../src/services/capture/captureService');
const { invoke, listen } = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({ listen }));
const disconnected = 'Your microphone disconnected or lost access. The next dictation will use System default if a microphone is available.';
let event: (payload: CaptureEvent) => void;

beforeEach(() => {
  listen.mockReset().mockImplementation(async (name, callback) => {
    if (name === 'capture:event') event = (payload) => callback({ payload });
    return () => {};
  });
  invoke.mockReset().mockImplementation(async (command) => {
    if (command === 'capture_status') return null;
    if (command === 'capture_list_devices') return [];
  });
});

async function startWithFailure(detail: string | Error, preferredDeviceId: string) {
  const native = invoke.getMockImplementation()!;
  invoke.mockImplementation((command, args) => command === 'capture_start'
    ? Promise.reject(detail) : native(command, args));
  const store = createMockSttModelStore();
  await store.download('whisper-base.en');
  const toast = vi.fn();
  let live!: UseDogfoodCaptureResult;
  function Probe() {
    live = useDogfoodCapture({ modelId: 'whisper-base.en', createModelStore: () => store,
      preferredDeviceId, clipboard: { copy: vi.fn() }, onToast: toast });
    return <LoomBar capture={{ dogfood: live, isNative: true, onCopy: vi.fn() }} pick={null} />;
  }
  render(<Probe />);
  await act(async () => {});
  // Keep failure and the start continuation in one React batch: the error
  // must travel in the result, not a capture-state ref waiting for a render.
  await act(async () => { await live.start('gesture'); });
  return { live, toast };
}

async function startWithNativeWorker(lateReply = false) {
  const native = invoke.getMockImplementation()!;
  const starts: CaptureStatus[] = [];
  let reply!: (status: CaptureStatus) => void;
  const admission = new Promise<CaptureStatus>((resolve) => { reply = resolve; });
  invoke.mockImplementation((command, args) => {
    if (command === 'capture_start') {
      // Native coordinator reserves the status and returns Ok, while its
      // worker emits capture:event independently (events.rs / lib.rs).
      const status: CaptureStatus = { request_id: args.requestId, generation: starts.length + 1, mode: 'full' };
      starts.push(status);
      return lateReply && starts.length === 1 ? admission : Promise.resolve(status);
    }
    if (command === 'dictation_cancel_finish' || command === 'capture_cancel') return Promise.resolve(true);
    return native(command, args);
  });
  const store = createMockSttModelStore();
  await store.download('whisper-base.en');
  const toast = vi.fn();
  let live!: UseDogfoodCaptureResult;
  function Probe() {
    live = useDogfoodCapture({ modelId: 'whisper-base.en', createModelStore: () => store,
      preferredDeviceId: 'input-v1:synthetic:selected-private-id', clipboard: { copy: vi.fn() }, onToast: toast });
    return <LoomBar capture={{ dogfood: live, isNative: true, onCopy: vi.fn() }} pick={null} />;
  }
  render(<Probe />);
  await act(async () => {});
  let first!: Promise<void>;
  act(() => { first = live.start('gesture'); });
  await waitFor(() => expect(starts).toHaveLength(1));
  if (!lateReply) await act(async () => { await first; });
  toast.mockClear();
  return { get live() { return live; }, toast, starts, first, reply };
}

describe('native worker errors through capture, dictation and Home', () => {
  const failures: Array<[CaptureErrorCategory, string, string]> = [
    ['capture-unavailable', 'capture-unavailable: microphone synthetic-private-label permission-denied busy is disconnected', disconnected],
    ['capture-unavailable', 'Audio device error (disconnect or revocation).', disconnected],
    ['capture-unavailable', 'Microphone identity changed.', 'Your microphone changed. Reselect it in Settings › Microphone, or choose System default.'],
    ['capture-unavailable', 'No audio received from device.', 'No audio came from the microphone. Check that it is connected and not muted.'],
    ['input-limit-exceeded', 'Audio ring buffer overflow.', 'Recording stopped because the audio buffer overflowed.'],
    ['capture-unavailable', 'capture-unavailable: unknown microphone id; synthetic-private detail', 'Microphone capture is not available.'],
    ['capture-unavailable', 'capture-unavailable: microphone is disconnected', disconnected],
    ['permission-denied', 'Microphone access denied. Enable in System Settings > Privacy & Security.', 'Microphone permission denied.'],
    ['busy', 'synthetic-private detail with no category token', 'A capture session is already active.'],
    ['input-limit-exceeded', 'synthetic-private capture limit detail', 'Capture limit reached.'],
    ['capture-unavailable', 'synthetic-private unexpected driver failure', 'Microphone capture is not available.'],
  ];
  it.each(failures)('normalizes explicit %s worker category: %s', async (category, detail, message) => {
    const h = await startWithNativeWorker();
    expect(h.live.phase).toBe('recording');
    await act(async () => { event({ kind: 'capture-error', ...h.starts[0], category, message: detail }); });
    expect(h.live.captureState).toMatchObject({ kind: 'error', category, message });
    expect(h.live.phase).toBe('error');
    expect(h.live.message).toBe(message);
    expect(h.toast.mock.calls).toEqual([[message]]);
    expect(screen.getByText(message)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/synthetic-private|input-v1|Check permission/);
    // A repeated terminal must not announce again after ownership retired.
    await act(async () => { event({ kind: 'capture-error', ...h.starts[0], category, message: detail }); });
    expect(h.toast.mock.calls).toEqual([[message]]);
  });

  it('keeps the worker failure when the successful start reply arrives late in the same batch', async () => {
    const h = await startWithNativeWorker(true);
    await act(async () => {
      event({ kind: 'capture-error', ...h.starts[0], category: 'capture-unavailable',
        message: 'capture-unavailable: microphone synthetic-private-label is disconnected' });
      h.reply(h.starts[0]);
      await h.first;
    });
    expect(h.live.captureState).toMatchObject({ kind: 'error', message: disconnected });
    expect(h.live.phase).toBe('error');
    expect(h.live.message).toBe(disconnected);
    expect(h.toast.mock.calls).toEqual([[disconnected]]);
    expect(screen.getByText(disconnected)).toBeVisible();
  });

  it('ignores retired request and wrong-generation worker errors without changing the current view or toasting', async () => {
    const h = await startWithNativeWorker();
    await act(async () => { event({ kind: 'capture-error', ...h.starts[0], category: 'capture-unavailable',
      message: 'capture-unavailable: microphone is disconnected' }); });
    await act(async () => { await h.live.start('gesture'); });
    expect(h.starts).toHaveLength(2);
    expect(h.live.phase).toBe('recording');
    const currentMessage = h.live.message;
    h.toast.mockClear();
    await act(async () => {
      event({ kind: 'capture-error', ...h.starts[0], category: 'permission-denied', message: 'synthetic-private stale request' });
      event({ kind: 'capture-error', ...h.starts[1], generation: h.starts[1].generation + 1,
        category: 'busy', message: 'synthetic-private stale generation' });
    });
    expect(h.live.captureState).toMatchObject({ kind: 'active', request_id: h.starts[1].request_id, generation: h.starts[1].generation });
    expect(h.live.phase).toBe('recording');
    expect(h.live.message).toBe(currentMessage);
    expect(h.toast).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toMatch(/synthetic-private|Reselect/);
  });
});

describe('selected microphone guidance through capture, dictation and Home', () => {
  it.each([
    ['input-7', 'capture-unavailable: microphone is disconnected'],
    ['input-v1:synthetic:disconnected-private-id', new Error('capture-unavailable: microphone synthetic-private-label is disconnected')],
  ])('gives an ID-free disconnect message for %s', async (deviceId, detail) => {
    const h = await startWithFailure(detail, deviceId);
    expect(h.live.captureState).toMatchObject({ kind: 'error', category: 'capture-unavailable', message: disconnected });
    expect(h.live.phase).toBe('error');
    expect(h.live.message).toBe(disconnected);
    expect(h.toast.mock.calls).toEqual([[disconnected]]);
    expect(screen.getByText(disconnected)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/synthetic-private|input-v1|input-7|Check permission/);
  });

  it.each([
    ['permission-denied: synthetic-private permission detail', 'permission-denied', 'Microphone permission denied.'],
    ['busy: synthetic-private capture detail', 'busy', 'A capture session is already active.'],
    ['input-limit-exceeded: synthetic-private capture detail', 'input-limit-exceeded', 'Capture limit reached.'],
    ['capture-unavailable: synthetic-private driver failure', 'capture-unavailable', 'Microphone capture is not available.'],
    ['capture-unavailable: unknown microphone id; synthetic-private-log', 'capture-unavailable', 'Microphone capture is not available.'],
    ['synthetic-private unexpected failure', 'capture-unavailable', 'Microphone capture is not available.'],
  ])('keeps %s distinct without echoing native detail', async (detail, category, message) => {
    const h = await startWithFailure(detail, 'input-v1:synthetic:selected-private-id');
    expect(h.live.captureState).toMatchObject({ kind: 'error', category, message });
    expect(h.live.message).toBe(message);
    expect(h.toast.mock.calls).toEqual([[message]]);
    expect(screen.getByText(message)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/synthetic-private|selected-private-id|Reselect/);
  });
});
