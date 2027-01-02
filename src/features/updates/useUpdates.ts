import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useSyncExternalStore } from 'react';
import { currentWindowLabel, subscribe } from '../../services/settingsWindow';

export interface UpdateView {
  revision: number;
  automatic: boolean;
  phase: 'idle' | 'checking' | 'current' | 'checkFailed' | 'available' | 'downloading'
    | 'downloadFailed' | 'ready' | 'later' | 'installing' | 'installFailed';
  version: string | null;
  notes: string | null;
  progress: number | null;
  busy: boolean;
  manual: boolean;
}

type Action = 'check' | 'enable' | 'disable' | 'download' | 'dismiss' | 'restart' | 'later';
type Snapshot = { view: UpdateView | null; pending: boolean; failed: Action | null };

// One subscription and one action lock per renderer, including when the main
// window shows the rail and Privacy together. Native owns all durable state.
const empty: Snapshot = { view: null, pending: false, failed: null };
let snapshot = empty;
const listeners = new Set<() => void>();
let disconnect: () => void;
let generation = 0;
let requested = 0;
let applied = 0;

function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach(notify => notify());
}

function accept(view: UpdateView | null, session: number, request: number) {
  if (session !== generation) return;
  const previous = snapshot.view;
  // Native revisions outrank call order. For ties and disabled (no revision),
  // never let an older read/command displace a newer result.
  if (previous && view && previous.revision !== view.revision) {
    if (view.revision < previous.revision) return;
  } else if (request < applied) return;
  applied = Math.max(request, applied);
  if (!view) return publish(empty);
  publish({ ...snapshot, view, failed: previous?.revision === view.revision ? snapshot.failed : null });
}

async function refresh(session: number) {
  if (session !== generation) return;
  const request = ++requested;
  try {
    accept(await invoke<UpdateView | null>('update_status'), session, request);
  } catch {
    // No fallback state or unsolicited error. The next invalidation re-reads.
  }
}

function watch(notify: () => void) {
  const label = currentWindowLabel();
  if (label !== 'main' && label !== 'settings') return () => {};
  listeners.add(notify);
  if (listeners.size === 1) {
    const session = generation;
    const invalidate = () => { void refresh(session); };
    // Listen before reading to close the startup gap. Never use event data.
    disconnect = subscribe(async () => {
      try { return await listen('voxloom-update-changed', invalidate); }
      finally { invalidate(); }
    });
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) {
      generation++;
      disconnect();
      snapshot = empty;
    }
  };
}

async function send(shown: UpdateView, action: Action) {
  if (snapshot.pending || shown !== snapshot.view || (action === 'restart' && shown.busy)) return;
  const targeted = action !== 'check' && action !== 'enable' && action !== 'disable';
  if (targeted && !shown.version) return;
  const session = generation;
  const request = ++requested;
  publish({ ...snapshot, pending: true, failed: null });
  try {
    const version = targeted ? shown.version : null;
    accept(await invoke<UpdateView>('update_action', { action, version }), session, request);
  } catch {
    // A rejected or lost reply is not proof the native state stayed put.
    await refresh(session);
    if (session === generation && snapshot.view?.revision === shown.revision) {
      publish({ ...snapshot, failed: action });
    }
  } finally {
    if (session === generation) publish({ ...snapshot, pending: false });
  }
}

export function useUpdates() {
  const { view, pending, failed } = useSyncExternalStore(watch, () => snapshot);
  if (!view) return null;
  return { view, pending, failed, act: (action: Action) => { void send(view, action); } };
}
