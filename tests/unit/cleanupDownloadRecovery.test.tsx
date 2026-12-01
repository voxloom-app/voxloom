import * as React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CleanupModelStore } from '../../src/services/cleanup/contracts';
import { CleanupDownloadError, type CleanupDownloadProgress } from '../../src/services/cleanup/modelDownload';
import { CLEANUP_MODEL_ID as M, QUALITY_CLEANUP_MODEL_ID as Q, type CleanupModelStatus } from '../../src/services/cleanup/types';
import { cleanupStatus } from './cleanupStatusFixture';

function active(modelId: string, downloadId: number, revision: number, ratio = 0.4): CleanupModelStatus {
  return { ...cleanupStatus({ available: false, quality: false }), downloadRevision: revision,
    download: { modelId, downloadId, revision, ratio, bytesReceived: ratio * 100, bytesTotal: 100 } };
}
function idle(revision: number): CleanupModelStatus {
  return { ...cleanupStatus({ available: false, quality: false }), downloadRevision: revision, download: null };
}
function backend(initial = idle(0)) {
  let status = initial;
  const listeners = new Set<(p: CleanupDownloadProgress) => void>();
  const pending: { resolve: (s: CleanupModelStatus) => void; reject: (e: unknown) => void;
    progress: (p: CleanupDownloadProgress) => void }[] = [];
  const store = {
    status: vi.fn(async () => status),
    download: vi.fn((_id: string, progress?: (p: CleanupDownloadProgress) => void) =>
      new Promise<CleanupModelStatus>((resolve, reject) => {
        pending.push({ resolve, reject, progress: (p) => progress?.(p) });
      })),
    cancelDownload: vi.fn(async () => true),
    subscribeDownload: vi.fn(async (handler: (p: CleanupDownloadProgress) => void) => {
      listeners.add(handler);
      return () => { listeners.delete(handler); };
    }),
  } satisfies CleanupModelStore;
  return { store, pending, set: (next: CleanupModelStatus) => { status = next; },
    emit: (next: CleanupModelStatus) => {
      status = next;
      if (next.download) for (const listener of listeners) listener(next.download);
    } };
}

// Each import owns genuinely separate module/cache state, like two WebViews;
// share React only so both hooks can run in the same test renderer.
async function renderer(store: CleanupModelStore) {
  vi.resetModules();
  vi.doMock('react', () => React);
  const { useCleanupModel } = await import('../../src/features/settings/useCleanupModel');
  const { useCleanupDownload } = await import('../../src/features/settings/useCleanupDownload');
  const rendered = renderHook(() => {
    const model = useCleanupModel(true, store);
    return { model, download: useCleanupDownload(model) };
  });
  await waitFor(() => expect(rendered.result.current.model.view.kind).toBe('status'));
  return rendered;
}

describe('authoritative cleanup download ownership', () => {
  it('an independent renderer adopts another renderer\'s transfer and can cancel the correct model', async () => {
    const b = backend();
    const a = await renderer(b.store);
    act(() => { void a.result.current.download.start(Q); });
    act(() => { b.emit(active(Q, 1, 2)); });
    const fresh = await renderer(b.store);
    expect(fresh.result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.4 });
    expect(b.store.download).toHaveBeenCalledOnce();
    act(() => { fresh.result.current.download.cancel(); });
    await waitFor(() => expect(b.store.cancelDownload).toHaveBeenCalledWith(Q));
    expect(fresh.result.current.download.downloading).toBe(true); // cancel acknowledgment is not settlement
    b.set(idle(3));
    await act(async () => { await fresh.result.current.model.refresh(true); });
    expect(fresh.result.current.download.downloading).toBe(false);
  });

  it.each(['resolve', 'reject'] as const)('late %s of a retired transfer cannot overwrite a successor or enable cleanup', async (settle) => {
    const b = backend();
    const { result } = await renderer(b.store);
    const verified = vi.fn();
    act(() => { void result.current.download.start(M, verified); });
    act(() => { b.emit(active(M, 1, 1)); });
    b.set(idle(3));
    await act(async () => { await result.current.model.refresh(true); });
    act(() => { void result.current.download.start(Q); });
    act(() => { b.emit(active(Q, 4, 5, 0.6)); });
    await act(async () => { await result.current.model.refresh(true); });
    await act(async () => {
      if (settle === 'resolve') b.pending[0].resolve({ ...cleanupStatus(), download: null, downloadRevision: 3 });
      else b.pending[0].reject(new CleanupDownloadError('cancelled', 'old transfer cancelled'));
      // The initiating subscription may also have buffered an old progress event.
      b.pending[0].progress(active(M, 1, 2, 0.9).download!);
    });
    expect(result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.6, note: null });
    expect(result.current.model.view).toMatchObject({ kind: 'status', status: { downloadRevision: 5 } });
    expect(verified).not.toHaveBeenCalled();
  });

  it('ignores delayed same-model progress from the failed prior transfer before the new owner has a native ID', async () => {
    const b = backend();
    const { result } = await renderer(b.store);
    let first!: Promise<void>;
    act(() => { first = result.current.download.start(M); });
    act(() => { b.emit(active(M, 1, 1)); });
    // Failure settles locally before its recovery status arrives. Native has
    // finished revision 3, but an earlier revision-2 event is still queued.
    let recovery!: (status: CleanupModelStatus) => void;
    b.store.status.mockImplementationOnce(() => new Promise<CleanupModelStatus>((resolve) => { recovery = resolve; }));
    await act(async () => { b.pending[0].reject(new CleanupDownloadError('failed', 'synthetic transfer failure')); await first; });
    const verified = vi.fn();
    let second!: Promise<void>;
    act(() => { second = result.current.download.start(M, verified); });
    act(() => { b.emit(active(M, 1, 2, 0.9)); });
    act(() => { b.emit(active(M, 4, 5, 0.2)); });
    const status = { ...cleanupStatus(), download: null, downloadRevision: 6 };
    await act(async () => { b.pending[1].resolve(status); await second; recovery(idle(3)); });
    expect(verified).toHaveBeenCalledExactlyOnceWith(status);
    expect(result.current.download).toMatchObject({ downloading: false, modelId: M, note: null });
    expect(result.current.model.view).toMatchObject({ kind: 'status', status: { downloadRevision: 6 } });
  });

  it.each([M, Q])('a genuinely newer peer transfer for %s still retires the local completion action', async (peerModel) => {
    const b = backend();
    const { result } = await renderer(b.store);
    const verified = vi.fn();
    let local!: Promise<void>;
    act(() => { local = result.current.download.start(M, verified); });
    act(() => { b.emit(active(M, 1, 2, 0.2)); });
    act(() => { b.emit(active(peerModel, 4, 5, 0.7)); });
    // A status built after both operations settle is newer than their events,
    // but cannot restore the old owner's opt-in action.
    await act(async () => { b.pending[0].resolve({ ...cleanupStatus(), download: null, downloadRevision: 6 }); await local; });
    expect(verified).not.toHaveBeenCalled();
    expect(result.current.download).toMatchObject({ downloading: true, modelId: peerModel, ratio: 0.7 });
    act(() => { result.current.download.cancel(); });
    await waitFor(() => expect(b.store.cancelDownload).toHaveBeenCalledWith(peerModel));
  });

  it('the cache fences an old completion action before its newer deletion reaches the owner render', async () => {
    const b = backend();
    const view = await renderer(b.store);
    // The asynchronous start closure can still hold the preceding render's
    // view. The cache's synchronous acceptance decision must remain final.
    const model = view.result.current.model;
    view.unmount();
    const { cleanupModelCache } = await import('../../src/features/settings/cleanupModelCache');
    const { useCleanupDownload } = await import('../../src/features/settings/useCleanupDownload');
    const owner = renderHook(() => useCleanupDownload(model));
    await act(async () => {});
    const verified = vi.fn();
    act(() => { void owner.result.current.start(Q, verified); });
    // No active event is needed: native can finish before events are delivered.
    await act(async () => {
      model.apply(idle(4)); // deletion after settlement revision 3
      b.pending[0].resolve({ ...cleanupStatus({ quality: true }), download: null, downloadRevision: 3 });
    });
    expect(cleanupModelCache.snapshot().view).toMatchObject({ kind: 'status', status: { downloadRevision: 4 } });
    expect(verified).not.toHaveBeenCalled();
  });

  it('a completion reply already naming a successor adopts it without the old completion action', async () => {
    const b = backend();
    const { result } = await renderer(b.store);
    const verified = vi.fn();
    act(() => { void result.current.download.start(M, verified); });
    await act(async () => { b.pending[0].resolve(active(Q, 4, 5, 0.7)); });
    expect(result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.7 });
    expect(result.current.model.view).toMatchObject({ kind: 'status', status: { downloadRevision: 5 } });
    expect(verified).not.toHaveBeenCalled();
  });

  it('still rejects a malformed download result before adopting it or running onVerified', async () => {
    const b = backend();
    const { result } = await renderer(b.store);
    const verified = vi.fn();
    act(() => { void result.current.download.start(M, verified); });
    await act(async () => { b.pending[0].resolve(active('unknown-model', 1, 2)); });
    expect(result.current.download.downloading).toBe(false);
    expect(result.current.download.note).toContain('unexpected download status');
    expect(verified).not.toHaveBeenCalled();
  });

  it('a delayed status read cannot replace newer native progress with stale availability', async () => {
    const b = backend(active(Q, 1, 2));
    const { result } = await renderer(b.store);
    let resolve!: (s: CleanupModelStatus) => void;
    b.store.status.mockImplementationOnce(() => new Promise<CleanupModelStatus>((r) => { resolve = r; }));
    let reading!: Promise<void>;
    act(() => { reading = result.current.model.refresh(true); });
    act(() => { b.emit(active(Q, 4, 5, 0.7)); });
    await act(async () => { resolve({ ...cleanupStatus(), downloadRevision: 3, download: null }); await reading; });
    expect(result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.7 });
    expect(result.current.model.view).toMatchObject({ kind: 'status', status: { available: false } });
    await act(async () => { await result.current.model.refresh(true); });
    expect(result.current.model.view).toMatchObject({ kind: 'status', status: { downloadRevision: 5 } });
  });

  it('ignores malformed or unknown-model global progress instead of losing the per-model Cancel', async () => {
    const b = backend(active(Q, 1, 2));
    const { result } = await renderer(b.store);
    for (const bad of [active('unknown-model', 4, 5), active(Q, 4, 5, Number.NaN),
      { ...active(Q, 4, 5), download: { ...active(Q, 4, 5).download!, bytesReceived: 101 } }]) {
      act(() => { b.emit(bad); });
      expect(result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.4 });
    }
  });

  it('a fresh active renderer uses its initial status without a redundant registration refresh', async () => {
    const b = backend(active(Q, 1, 2));
    const { result } = await renderer(b.store);
    expect(result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.4 });
    expect(b.store.status).toHaveBeenCalledOnce();
  });

  it('reconciles an idle status when a peer starts during listener registration', async () => {
    const b = backend();
    let ready!: (stop: () => void) => void;
    b.store.subscribeDownload.mockImplementationOnce(() => new Promise<() => void>((resolve) => { ready = resolve; }));
    const { result } = await renderer(b.store);
    b.set(active(Q, 1, 2)); // no event: listener has not registered yet
    await act(async () => { ready(() => {}); });
    expect(result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.4 });
  });

  it('reconciles a peer start missed while both listener registration and the initial status are pending', async () => {
    const b = backend();
    let answer!: (status: CleanupModelStatus) => void;
    let ready!: (stop: () => void) => void;
    b.store.status.mockImplementationOnce(() => new Promise<CleanupModelStatus>((resolve) => { answer = resolve; }));
    b.store.subscribeDownload.mockImplementationOnce(() => new Promise<() => void>((resolve) => { ready = resolve; }));
    vi.resetModules();
    vi.doMock('react', () => React);
    const { useCleanupModel } = await import('../../src/features/settings/useCleanupModel');
    const { useCleanupDownload } = await import('../../src/features/settings/useCleanupDownload');
    const { result } = renderHook(() => {
      const model = useCleanupModel(true, b.store);
      return { model, download: useCleanupDownload(model) };
    });
    b.set(active(Q, 1, 2)); // start missed before registration completed
    await act(async () => { ready(() => {}); });
    await act(async () => { answer(idle(0)); }); // old native snapshot arrives last
    expect(result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.4 });
    expect(b.store.status).toHaveBeenCalledTimes(2);
    act(() => { result.current.download.cancel(); });
    await waitFor(() => expect(b.store.cancelDownload).toHaveBeenCalledWith(Q));
  });

  it.each(['ready', 'failed'] as const)('a %s observer preserves the first status error until explicit Check again', async (subscription) => {
    const b = backend();
    b.store.status.mockRejectedValueOnce(new Error('first status failed'));
    if (subscription === 'failed') b.store.subscribeDownload.mockRejectedValueOnce(new Error('listener failed'));
    vi.resetModules();
    vi.doMock('react', () => React);
    const { useCleanupModel } = await import('../../src/features/settings/useCleanupModel');
    const { useCleanupDownload } = await import('../../src/features/settings/useCleanupDownload');
    const model = renderHook(() => useCleanupModel(true, b.store));
    await waitFor(() => expect(model.result.current.view).toEqual({ kind: 'error', message: 'first status failed' }));
    vi.useFakeTimers();
    try {
      // Opening Cleanup mounts the observer after the initial check failed.
      const observer = renderHook(() => useCleanupDownload(model.result.current));
      await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
      expect(b.store.status).toHaveBeenCalledOnce();
      expect(model.result.current.view).toEqual({ kind: 'error', message: 'first status failed' });
      await act(async () => { await model.result.current.refresh(); });
      expect(b.store.status).toHaveBeenCalledTimes(2);
      expect(model.result.current.view.kind).toBe('status');
      observer.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a failed progress subscription still recovers a peer transfer through native status', async () => {
    const b = backend();
    b.store.subscribeDownload.mockRejectedValueOnce(new Error('listener registration failed'));
    const { result } = await renderer(b.store);
    act(() => { b.emit(active(Q, 1, 2)); });
    await waitFor(() => expect(result.current.download).toMatchObject({ downloading: true, modelId: Q, ratio: 0.4 }), { timeout: 1500 });
    act(() => { result.current.download.cancel(); });
    await waitFor(() => expect(b.store.cancelDownload).toHaveBeenCalledWith(Q));
  });

  it('a listener acquired after unmount is disposed without starting an obsolete status read', async () => {
    const b = backend();
    let finish!: (stop: () => void) => void;
    b.store.subscribeDownload.mockImplementationOnce(() => new Promise<() => void>((r) => { finish = r; }));
    const view = await renderer(b.store);
    view.unmount();
    const reads = b.store.status.mock.calls.length;
    const stop = vi.fn();
    await act(async () => { finish(stop); });
    expect(stop).toHaveBeenCalledOnce();
    expect(b.store.status).toHaveBeenCalledTimes(reads);
  });

  it('background status failures leave Cancel available and the next poll recovers settlement', async () => {
    const b = backend(active(Q, 1, 2));
    const { result } = await renderer(b.store);
    b.store.status.mockRejectedValueOnce(new Error('temporary IPC failure'));
    await act(async () => { await result.current.model.refresh(true); });
    expect(result.current.model.view.kind).toBe('status');
    expect(result.current.download.downloading).toBe(true);
    b.set(idle(3));
    await waitFor(() => expect(result.current.download.downloading).toBe(false), { timeout: 1500 });
  });

  it('delayed progress cannot resurrect a settled download or roll progress backwards', async () => {
    const b = backend(active(Q, 1, 2, 0.6));
    const { result } = await renderer(b.store);
    act(() => { b.emit(active(Q, 1, 1, 0.1)); });
    expect(result.current.download.ratio).toBe(0.6);
    b.set(idle(3));
    await act(async () => { await result.current.model.refresh(true); });
    act(() => { b.emit(active(Q, 1, 2, 1)); });
    expect(result.current.download.downloading).toBe(false);
  });
});
