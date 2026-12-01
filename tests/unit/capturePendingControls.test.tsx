/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoomBar } from '../../src/features/home/LoomBar';
import { RailRun } from '../../src/app/shell/RailRun';
import { runState } from '../../src/features/home/captureRun';
import { useDogfoodCapture, type UseDogfoodCaptureResult } from '../../src/services/stt/useDogfoodCapture';
import type { UseCaptureStateResult } from '../../src/services/capture/useCaptureState';
import type { SttModelInfo } from '../../src/services/stt/types';

const { beginCancelScope } = vi.hoisted(() => ({ beginCancelScope: vi.fn() }));
vi.mock('../../src/services/shortcut/cancelScope', () => ({ beginCancelScope }));
const scope = { dispose: vi.fn(async () => {}), finish: async () => true };
beforeEach(() => { beginCancelScope.mockReset().mockResolvedValue(scope); });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
function setup(surface: 'home' | 'rail' = 'home') {
  const pending = deferred<SttModelInfo>();
  const status = vi.fn(() => pending.promise);
  const capture = {
    captureState: { kind: 'idle' }, startFullCaptureSession: vi.fn().mockResolvedValue('started'),
    stopFullCapture: vi.fn().mockResolvedValue(undefined), cancelActiveCapture: vi.fn(),
  } as unknown as UseCaptureStateResult;
  let live!: UseDogfoodCaptureResult;
  function Probe() {
    live = useDogfoodCapture({ modelId: 'whisper-base.en', captureApi: capture, clipboard: { copy: vi.fn() },
      createModelStore: () => ({ status, list: vi.fn(), download: vi.fn(), cancel: vi.fn() }) });
    return surface === 'home' ? <LoomBar capture={{ dogfood: live, isNative: true, onCopy: vi.fn() }} pick={null} /> : <RailRun dogfood={live} />;
  }
  const view = render(<Probe />);
  return { view, get live() { return live; }, capture, status, pending };
}
const available: SttModelInfo = { id: 'whisper-base.en', status: 'available', label: 'Base', sizeBytes: 1 };

describe('cancellable startup controls', () => {
  it.each(['home', 'rail'] as const)('shows pending startup with Cancel on %s and never offers Start', async (surface) => {
    const h = setup(surface);
    let starting!: Promise<void>;
    act(() => { starting = h.live.start(); });
    await waitFor(() => expect(h.status).toHaveBeenCalledOnce());
    const pendingState = runState(h.live);
    const starts = screen.queryAllByRole('button', { name: 'Start dictating' }).length;
    const cancellation = screen.queryByRole('button', { name: 'Cancel' });
    const pendingText = screen.queryByText('Starting…');
    if (cancellation) fireEvent.click(cancellation);
    else act(() => h.live.cancel());
    await act(async () => { h.pending.resolve(available); await starting; });
    expect(pendingState).toBe('starting');
    expect(starts).toBe(0);
    expect(pendingText).not.toBeNull();
    expect(cancellation).not.toBeNull();
    expect(h.capture.startFullCaptureSession).not.toHaveBeenCalled();
    expect(h.live.phase).toBe('cancelled');
  });

  it('does not reenter before the first render or while validation is pending', async () => {
    const h = setup();
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => { first = h.live.start(); second = h.live.start(); });
    await waitFor(() => expect(h.status).toHaveBeenCalled());
    await act(async () => { h.pending.resolve(available); await Promise.all([first, second]); });
    expect(beginCancelScope).toHaveBeenCalledOnce();
    expect(h.status).toHaveBeenCalledOnce();
    expect(h.capture.startFullCaptureSession).toHaveBeenCalledOnce();
    expect(h.live.phase).toBe('recording');
  });

  it('honors a new hold after release during validation while coalescing repeated Start', async () => {
    const h = setup();
    let first!: Promise<void>;
    act(() => { first = h.live.start('gesture'); });
    await waitFor(() => expect(h.status).toHaveBeenCalledOnce());
    let second!: Promise<void>;
    let repeated!: Promise<void>;
    act(() => {
      void h.live.stop();
      second = h.live.start('gesture');
      repeated = h.live.start('gesture');
    });
    await act(async () => { h.pending.resolve(available); await Promise.all([first, second, repeated]); });
    expect(h.status).toHaveBeenCalledTimes(2);
    expect(h.capture.startFullCaptureSession).toHaveBeenCalledOnce();
    expect(h.live.phase).toBe('recording');
  });

  it('allows cancel/restart while the predecessor validation is still pending', async () => {
    const h = setup();
    let old!: Promise<void>;
    act(() => { old = h.live.start(); });
    await waitFor(() => expect(h.status).toHaveBeenCalledOnce());
    act(() => h.live.cancel());
    h.status.mockResolvedValue(available);
    await act(async () => { await h.live.start(); });
    await act(async () => { h.pending.resolve(available); await old; });
    expect(h.capture.startFullCaptureSession).toHaveBeenCalledOnce();
    expect(h.live.phase).toBe('recording');
  });

  it('keeps startup honest while native microphone admission is pending', async () => {
    const h = setup();
    const admission = deferred<'started'>();
    vi.mocked(h.capture.startFullCaptureSession).mockReturnValue(admission.promise);
    let starting!: Promise<void>;
    act(() => { starting = h.live.start(); });
    await act(async () => { h.pending.resolve(available); });
    h.capture.captureState = { kind: 'active', device: 'Starting…', generation: 0, request_id: 'pending-native' };
    // A state snapshot from the real hook must take precedence over optimistic
    // capture activity, which is not proof microphone admission has completed.
    const pendingState = runState({ ...h.live, captureState: h.capture.captureState });
    await act(async () => { admission.resolve('started'); await starting; });
    expect(pendingState).toBe('starting');
  });
});
