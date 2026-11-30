import { useEffect, useSyncExternalStore } from 'react';
import type { CleanupModelStore } from '../../services/cleanup/contracts';
import { CleanupDownloadError, isAuthoritativeCleanupProgress, type CleanupDownloadProgress } from '../../services/cleanup/modelDownload';
import type { CleanupModelStatus } from '../../services/cleanup/types';
import {
  CLEANUP_DOWNLOAD_CANCELLED, CLEANUP_DOWNLOAD_CHECKSUM, cleanupDownloadFailedNote,
} from './cleanupCopy';
import type { CleanupModel } from './useCleanupModel';
import { cleanupModelCache } from './cleanupModelCache';

interface DownloadSnapshot {
  /** The model of the running or last download (one at a time natively). */
  modelId: string | null;
  downloading: boolean;
  /** Last progress ratio, 0..1. */
  ratio: number;
  /** Outcome line after a failed or cancelled download; null otherwise. */
  note: string | null;
}

export interface CleanupDownload extends DownloadSnapshot {
  /** The store can download (the native one can; test fakes may not). */
  supported: boolean;
  /**
   * Starts a download of modelId. onVerified runs once with the verified
   * status, even if the caller has unmounted by then (Home's "Turn on local
   * cleanup" uses it); a failed, cancelled or superseded download drops it.
   */
  start: (modelId: string, onVerified?: (status: CleanupModelStatus) => void) => Promise<void>;
  /** Stops the running download, whichever model it is. */
  cancel: () => void;
}

export function downloadNote(reason: unknown): string {
  if (reason instanceof CleanupDownloadError) {
    if (reason.kind === 'cancelled') return CLEANUP_DOWNLOAD_CANCELLED;
    if (reason.kind === 'checksum') return CLEANUP_DOWNLOAD_CHECKSUM;
  }
  return cleanupDownloadFailedNote(reason instanceof Error ? reason.message : String(reason));
}

// Window-level, like cleanupModelCache: switching Settings tabs unmounts the
// row, but the native download keeps running, so its state must outlive it.
const IDLE: DownloadSnapshot = { downloading: false, modelId: null, note: null, ratio: 0 };
let snapshot = IDLE;
const listeners = new Set<() => void>();
let revision = -1;
interface LocalDownload {
  modelId: string;
  nativeId: number | null;
  baseline: number;
  retired: boolean;
}
let pending: LocalDownload | null = null;

function publish(next: Partial<DownloadSnapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) listener();
}

function adopt(progress: CleanupDownloadProgress | null | undefined, statusRevision?: number) {
  if (progress === undefined) return; // Legacy test stores have local state only.
  if (progress !== null && !isAuthoritativeCleanupProgress(progress)) return;
  const nextRevision = statusRevision ?? progress?.revision;
  if (!Number.isSafeInteger(nextRevision) || nextRevision! < 0 || nextRevision! < revision) return;
  cleanupModelCache.observeDownloadRevision(nextRevision!);
  revision = nextRevision!;
  if (progress === null) {
    // A pre-admission status read must not retire the local start that is
    // still waiting to reach native. A later revision can settle it.
    if (pending && pending.nativeId === null && nextRevision! <= pending.baseline) return;
    if (snapshot.downloading) publish({ downloading: false });
    return;
  }
  if (pending) {
    // A local retry can precede its recovery status. Events from an operation
    // already observed before Start must not acquire or retire the new owner.
    if (progress.downloadId! <= pending.baseline) return;
    if (pending.nativeId === null && pending.modelId === progress.modelId) pending.nativeId = progress.downloadId ?? null;
    else if (pending.nativeId !== progress.downloadId) pending.retired = true;
  }
  publish({ downloading: true, modelId: progress.modelId, note: null, ratio: progress.ratio });
}

/** Idle reconciliation after a failed listener: 30 s of 500 ms polls, then stop. */
const FAILED_LISTENER_IDLE_POLLS = 60;
let observers = 0;
let stopObserving: (() => void) | undefined;

function observe(model: Pick<CleanupModel, 'refresh' | 'store'>): () => void {
  const store = model.store();
  if (!store.subscribeDownload) return () => {};
  if (observers++ === 0) {
    let live = true;
    let listening = false;
    let listenFailed = false;
    let idlePollsLeft = FAILED_LISTENER_IDLE_POLLS;
    let unlisten: (() => void) | undefined;
    void store.subscribeDownload((progress) => { if (live) adopt(progress); }).then(async (stop) => {
      if (!live) { stop(); return; }
      unlisten = stop;
      listening = true;
      // Finish the shared initial read first: reusing it alone could miss a
      // peer start between its native snapshot and listener registration.
      if (cleanupModelCache.snapshot().view.kind === 'checking') await model.refresh(true);
      if (!live) return;
      // An idle native status may predate a peer's start during registration.
      // Reconcile that gap only. An active status already has polling; an
      // error belongs to explicit Check again, not an unsolicited retry.
      const known = cleanupModelCache.snapshot().view;
      if (known.kind === 'status' && known.status.download === null) void model.refresh(true);
    }).catch(() => {
      // The timer reconciles a successful status for a bounded window only;
      // reopening the pane subscribes again.
      listenFailed = true;
    });
    const timer = setInterval(() => {
      // Only native status settles the transfer, never a progress ratio.
      // A failed initial check is not permission for an unsolicited retry.
      const known = cleanupModelCache.snapshot().view;
      if (snapshot.downloading) void model.refresh(true);
      else if (!listening && known.kind === 'status' && (!listenFailed || idlePollsLeft-- > 0)) void model.refresh(true);
    }, 500);
    stopObserving = () => { live = false; clearInterval(timer); unlisten?.(); };
  }
  return () => { if (--observers === 0) { stopObserving?.(); stopObserving = undefined; } };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function start(
  store: CleanupModelStore,
  modelId: string,
  apply: CleanupModel['apply'],
  refresh: CleanupModel['refresh'],
  onVerified?: (status: CleanupModelStatus) => void,
) {
  if (snapshot.downloading || !store.download) return;
  const owner: LocalDownload = { modelId, nativeId: null, baseline: revision, retired: false };
  pending = owner;
  publish({ downloading: true, modelId, note: null, ratio: 0 });
  try {
    // The verified status comes back with the download: no second hash.
    const status = await store.download(modelId, (progress) => {
      if (pending !== owner || owner.retired || progress.modelId !== modelId) return;
      if (progress.revision !== undefined) adopt(progress);
      else publish({ ratio: progress.ratio });
    });
    if (pending !== owner || owner.retired || (status.downloadRevision ?? revision) < revision) return;
    // Keep the cache's native shape/integrity boundary for every reply,
    // including a reply that already describes a successor operation.
    if (apply(status) === false) {
      // A later store mutation can reach the cache before this owner renders
      // it. A rejected reply must not run its obsolete opt-in action either.
      owner.retired = true;
      pending = null;
      return;
    }
    if (status.download) {
      // The native write ended, but a successor may have started before its
      // status reply was built. Adopt it; do not run the old completion action.
      adopt(status.download, status.downloadRevision);
      return;
    }
    // Same tick as the status and the end of the download, so React renders
    // the result once.
    adopt(status.download, status.downloadRevision);
    onVerified?.(status);
    pending = null;
    publish({ downloading: false });
  } catch (reason: unknown) {
    if (pending !== owner || owner.retired) return;
    pending = null;
    publish({ downloading: false, note: downloadNote(reason) });
    // A failure after the rename (permissions, directory sync) can leave a
    // verified model installed: re-read the status so it matches the disk.
    void refresh(true);
  }
}

/** Tests only: forget any download state. */
export function resetCleanupDownloadForTests() {
  stopObserving?.();
  stopObserving = undefined;
  observers = 0;
  snapshot = IDLE;
  pending = null;
  revision = -1;
  listeners.clear();
}

if (import.meta.env.MODE === 'test') {
  (globalThis as { __voxloomResetCleanupDownload?: () => void })
    .__voxloomResetCleanupDownload = resetCleanupDownloadForTests;
}

/**
 * BUS-181: one-click download state for the cleanup model rows (the default
 * and, since BUS-229, the optional 4B). A failure leaves nothing on disk
 * natively, so a retry starts clean.
 */
export function useCleanupDownload(model: Pick<CleanupModel, 'apply' | 'refresh' | 'store' | 'view'>): CleanupDownload {
  const { apply, refresh, store } = model;
  const current = useSyncExternalStore(subscribe, () => snapshot);
  const status = model.view.kind === 'status' ? model.view.status : undefined;
  useEffect(() => { if (status) adopt(status.download, status.downloadRevision); }, [status]);
  useEffect(() => observe({ refresh, store }), [refresh, store]);
  return {
    ...current,
    // Cancellation is only an acknowledgment; status discovers settlement
    // even in a renderer that has no initiating download promise.
    cancel: () => {
      if (current.modelId) void store().cancelDownload?.(current.modelId)
        .then(() => refresh(true)).catch(() => {});
    },
    start: (modelId, onVerified) => start(store(), modelId, apply, refresh, onVerified),
    supported: typeof store().download === 'function',
  };
}
