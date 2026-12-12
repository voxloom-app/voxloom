/// Post-stop processing for dogfood capture: STT → optional local cleanup
/// (BUS-16) → delivery → History record. Runs on every clean stop (user stop
/// or the 120s/capacity bound) with the same completion-time target policy
/// (ADR §4). A cancel during cleanup delivers nothing.

import { useCallback, useEffect, useRef } from 'react';
import { createDogfoodRecord } from '../../domain/records';
import type { CaptureState } from '../capture/types';
import type { ClipboardAdapter } from '../clipboard';
import type { CleanupEngine } from '../cleanup/contracts';
import {
  createStubDeliveryAdapter,
  createTauriDeliveryAdapter,
  type DeliveryPlatformAdapter,
  type PasteBinding,
} from '../delivery';
import { prepareDogfoodCleanup } from './dogfoodCleanup';
import { errorText } from './dogfoodModel';
import { dogfoodTranscribeAndCopy, type CaptureAudioMeta } from './dogfoodPath';
import { hudResultFor, type DogfoodViewActions } from './dogfoodPhase';
import { releaseStoppedPcm } from './prepareSession';
import type { DogfoodCaptureSession, DogfoodLiveSession } from './dogfoodSessionState';
import { trace } from './stallTrace';
import type { UseDogfoodCaptureOptions } from './useDogfoodCapture';

function resolvePlatform(
  clipboard: ClipboardAdapter,
  injected?: DeliveryPlatformAdapter,
): DeliveryPlatformAdapter {
  if (injected) return injected;
  try {
    return createTauriDeliveryAdapter(clipboard);
  } catch {
    return createStubDeliveryAdapter({ clipboard });
  }
}

export interface DogfoodProcessingInput {
  actions: DogfoodViewActions;
  captureState: CaptureState;
  cleanupEngine: () => CleanupEngine;
  /** Resolves the selected model id or throws `model-missing`. */
  ensureModel: () => Promise<string>;
  live: DogfoodLiveSession;
  options: UseDogfoodCaptureOptions;
}

export function useDogfoodProcessing({
  actions, captureState, cleanupEngine, ensureModel, live, options,
}: DogfoodProcessingInput): () => Promise<PasteBinding | null> {
  // Latest render's options, read when each step of a run needs them.
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const platformRef = useRef<DeliveryPlatformAdapter>(
    resolvePlatform(options.clipboard, options.deliveryPlatform),
  );
  platformRef.current = resolvePlatform(
    options.clipboard,
    options.deliveryPlatform,
  );

  // Called by start(): the paste terminal in front right now. Any failure or
  // missing support reads as "none", so delivery behaves as before the paste route.
  const lookupPasteBinding = useCallback(async (): Promise<PasteBinding | null> => {
    try {
      return (await platformRef.current.pasteBinding?.()) ?? null;
    } catch {
      return null;
    }
  }, []);

  const runDogfood = useCallback(async (audio: CaptureAudioMeta, owner: DogfoodCaptureSession) => {
    const { announce, setHudResult, setIntendedTarget, setMessage, setPhase, setTranscript, toast } = actions;
    const { session, pasteBinding: startBinding, cancellation } = owner;
    const guard = cancellation.deliveryGuard;
    cancellation.transcribing = true;
    const current = () => session === live.session && !cancellation.cancelled;
    const platform = platformRef.current;
    let settlement = cancellation.settle?.();
    // Both STT success and failure must consult the native latch, whose
    // notification may still be queued. Share the barrier so it runs once.
    const settleCancellation = () => settlement ??= (async () => {
      if (cancellation.cancelled) return;
      const scope = cancellation.scope;
      if (scope) {
        let accepted = false;
        try { accepted = await scope.finish(); } catch { /* fail closed */ }
        if (!accepted) {
          cancellation.cancelled = true;
          if (session === live.session) live.cancelAction();
          return;
        }
      }
      if (current()) live.active = false;
    })();
    cancellation.settle = settleCancellation;
    const processing = new AbortController();
    live.processing = processing;
    let stopWaitingForBinding: (() => void) | undefined;
    // Snapshot at stop: a settings change mid-dictation applies to the next
    // one. The same style goes to cleanup and onto the History row.
    const latest = optionsRef.current;
    const style = latest.style ?? 'formal';
    const cleanup = prepareDogfoodCleanup({
      controller: processing,
      engine: cleanupEngine,
      onStart: () => {
        if (!current()) return;
        setPhase('cleaning');
        announce('Cleaning up…');
      },
      requestId: `cleanup-${audio.id}`,
      settings: {
        active: latest.cleanupActive === true,
        dictionary: latest.dictionary ?? [],
        modelId: latest.cleanupModelId ?? null,
        style,
      },
      userCancelled: () => cancellation.cancelled,
    });
    if (current()) {
      setPhase('transcribing');
      announce('Transcribing…');
    }
    try {
      const modelId = cancellation.modelId ?? await ensureModel();
      // A cancelled run stops here; `finally` releases the prepared request and
      // its stopped PCM (native discards the buffer).
      if (cancellation.cancelled) return;
      // Abort (cancel or supersede) stops waiting on a stalled start-binding
      // lookup, so a prepared request's stopped PCM is never held behind it.
      const binding = Promise.race([startBinding, new Promise<null>((resolve) => {
          stopWaitingForBinding = () => resolve(null);
          if (processing.signal.aborted) resolve(null);
          else processing.signal.addEventListener('abort', stopWaitingForBinding, { once: true });
        })]);
      trace('Binding');
      const pasteBinding = (await binding) ?? null;
      if (cancellation.cancelled) return;
      const dogfood = optionsRef.current.dogfood ?? dogfoodTranscribeAndCopy;
      const result = await dogfood({
        audio,
        cleanup: cleanup.stage,
        clipboard: optionsRef.current.clipboard,
        deliveryPlatform: platform,
        dictionary: latest.dictionary,
        isCurrent: () => current() && (!guard || guard.current()),
        onlyOwnField: Boolean(guard),
        insertOwnField: guard ? (text) => guard.insert(text) : undefined,
        pasteBinding,
        beforeDelivery: async () => {
          if (guard && !(await guard.validate())) throw new Error('Setup access or voice pack changed. Check again before retrying.');
          await settleCancellation();
        },
        snapshotTarget: async () => {
          const target = await platform.snapshotTarget();
          if (current()) setIntendedTarget(target);
          return target;
        },
        modelId,
        requestId: cancellation.preparation?.requestId,
      });
      // A stale successful path skips beforeDelivery, but still needs the
      // saved cancellation decision before publishing History or a toast.
      trace('Settling');
      await settleCancellation();
      if (cancellation.cancelled) return;
      const recordId = `dogfood-${audio.id}`;
      if (current()) {
        guard?.result(result);
        setTranscript({ ...result.transcript, recordId });
        setHudResult(hudResultFor(result.delivery));
        setPhase('success');
      }
      trace('Result');
      const provenance = await cleanup.provenance(result.cleanup);
      const record = createDogfoodRecord({
        cleanup: provenance,
        durationMs: audio.duration_ms,
        id: recordId,
        mayHaveInserted: result.delivery.mayHaveInserted,
        model: modelId,
        now: (optionsRef.current.now ?? Date.now)(),
        rawText: result.transcript.rawText,
        status: result.delivery.status,
        style,
        text: result.transcript.text,
      });
      if (record) {
        optionsRef.current.onHistoryRecord?.(record);
        trace('RecordReady');
      }
      // Stale session: evidence still surfaces as a toast, phase untouched.
      // An empty message is a clean terminal paste: silent, no status line, no
      // toast (History keeps the Pasted record). Clear the stale status.
      const said = result.delivery.message;
      if (!said) {
        if (current()) setMessage(null);
      } else if (current()) announce(said);
      else toast(said);
    } catch (error: unknown) {
      trace('Error');
      await settleCancellation();
      if (cancellation.cancelled) return;
      if (current()) {
        setHudResult('transcribe-failed');
        setPhase('error');
        announce(errorText(error));
      } else {
        toast(errorText(error));
      }
    } finally {
      trace('Dispose');
      if (stopWaitingForBinding) processing.signal.removeEventListener('abort', stopWaitingForBinding);
      await releaseStoppedPcm(audio.id, cancellation.preparation).catch(() => {});
      if (live.processing === processing) live.processing = null;
      await cancellation.scope?.dispose().catch(() => {});
      trace('Done');
    }
  }, [actions, cleanupEngine, ensureModel, live]);

  useEffect(() => {
    const { announce, setMessage, setPhase } = actions;
    if (captureState.kind === 'active') {
      // A product remount may adopt a native recording. Guided practice never
      // adopts, and an existing request always keeps its original lease.
      if (!live.captures.has(captureState.request_id) && !optionsRef.current.ownedCaptureOnly) {
        live.captures.set(captureState.request_id, {
          session: live.session, cancellation: live.cancellation, pasteBinding: live.pasteBinding,
        });
      }
      return;
    }
    if (captureState.kind !== 'stopped' && captureState.kind !== 'cancelled' && captureState.kind !== 'error') return;
    if (captureState.kind === 'cancelled' && captureState.pending) return;
    const requestId = captureState.request_id;
    // Local (pre-native) failures and injected capture APIs have no native ID.
    const owner = requestId ? live.captures.get(requestId) : {
      session: live.session, cancellation: live.cancellation, pasteBinding: live.pasteBinding,
    };
    if (requestId) live.captures.delete(requestId);
    const current = owner && owner.session === live.session && !owner.cancellation.cancelled;
    if (captureState.kind === 'cancelled') {
      if (!current) return;
      setPhase('cancelled');
      setMessage('Capture cancelled — nothing transcribed.');
      return;
    }
    if (captureState.kind === 'error') {
      if (!current) return;
      setPhase('error');
      // Native terminals carry a generation and have no rejecting start
      // continuation to announce them. Local command failures lack one and
      // are already announced by the awaiting session's onError path.
      if (captureState.generation !== undefined) announce(captureState.message);
      else setMessage(captureState.message);
      return;
    }
    if (captureState.kind !== 'stopped') return;
    trace('Captured');
    const audio = captureState.audio;
    if (!audio) {
      if (!current) return;
      setPhase('error');
      announce('Capture stopped without audio — nothing to transcribe.');
      return;
    }
    if (live.handledAudioId === audio.id) return;
    live.handledAudioId = audio.id;
    // Guided practice consumes only audio from its own guarded session.
    const unowned = optionsRef.current.ownedCaptureOnly === true
      && !owner?.cancellation.deliveryGuard;
    if (!owner || owner.cancellation.cancelled || unowned) {
      // A late stopped event must dispose PCM without restarting cancelled STT.
      void releaseStoppedPcm(audio.id, owner?.cancellation.preparation).catch(() => {});
      return;
    }
    void runDogfood(audio, owner);
  }, [actions, captureState, live, runDogfood]);

  return lookupPasteBinding;
}
