import { isTauri } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import type { DogfoodPhase } from './dogfoodPhase';

type Mark = 'Start' | 'Stop' | 'Cancel' | 'Captured' | 'Binding' | 'Stt' | 'TextReady'
  | 'Cleaned' | 'Timeout' | 'Fallback' | 'Skipped' | 'Guard' | 'Target' | 'Delivery'
  | 'DeliveryReturned' | 'CopyWrite' | 'CopyRead' | 'Settling' | 'Result' | 'RecordReady'
  | 'Error' | 'Dispose' | 'Done' | 'Pulse' | DogfoodPhase;

// Share the limits across phases and restarts, even if the bridge never replies.
let outstanding = 0;
let pingPending = false;

async function send(mark: Mark) {
  if (mark === 'Pulse') {
    if (pingPending) return;
    pingPending = true;
  } else {
    if (outstanding >= 32) return;
    outstanding++;
  }
  try { await emit('stall:mark', mark); } catch { /* best effort */ }
  finally {
    if (mark === 'Pulse') pingPending = false;
    else outstanding--;
  }
}

// Diagnostic branch only. A normal packaged Mac build needs no shell flags.
function enabled() {
  const flag = import.meta.env.VITE_STALL_TRACE;
  if (flag !== undefined) return flag === '1';
  return import.meta.env.PROD && isTauri() && /Mac/.test(navigator.platform || navigator.userAgent);
}

// Never await diagnostics on the dictation path. Native accepts only fixed marks.
export function trace(mark: Mark): void {
  if (!enabled()) return;
  void send(mark);
}

// One ping at a time: a blocked event bridge must not accumulate callbacks.
export function tracePhase(phase: DogfoodPhase) {
  if (!enabled()) return;
  trace(phase);
  if (!['starting', 'recording', 'transcribing', 'cleaning'].includes(phase)) return;
  const timer = setInterval(() => trace('Pulse'), 2000);
  return () => clearInterval(timer);
}
