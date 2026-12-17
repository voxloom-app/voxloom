/// Dogfood capture session lifecycle: start, stop, cancel, supersession, and
/// the Escape cancel scope. start() must not activate Voxloom; gesture
/// callers rely on the other app still being frontmost.

import { useCallback, useEffect, useRef } from 'react';
import { SYSTEM_DEFAULT_DEVICE_ID } from '../capture/types';
import type { UseCaptureStateResult } from '../capture/useCaptureState';
import type { PasteBinding } from '../delivery';
import { beginCancelScope } from '../shortcut/cancelScope';
import { errorText } from './dogfoodModel';
import { prepareSttSession } from './prepareSession';
import { trace, tracePhase } from './stallTrace';
import type { DogfoodOrigin, DogfoodPhase, DogfoodViewActions } from './dogfoodPhase';
import type { Cancellation, DogfoodLiveSession } from './dogfoodSessionState';
import type { OwnFieldDeliveryGuard } from './dogfoodPath';

export interface DogfoodSessionInput {
  deliveryGuard?: () => OwnFieldDeliveryGuard | undefined;
  actions: DogfoodViewActions;
  capture: UseCaptureStateResult;
  /** Disposes the native cleanup engine on unmount. */
  disposeNativeEngine: () => void;
  /** Resolves the selected model id or throws `model-missing`. */
  ensureModel: (modelId?: string) => Promise<string>;
  selectedModelId: () => string;
  /** Looks up the paste terminal in front right now (never rejects). */
  lookupPasteBinding: () => Promise<PasteBinding | null>;
  live: DogfoodLiveSession;
  phase: DogfoodPhase;
  preferredDeviceId?: string;
}

export interface DogfoodSessionControls {
  cancel: () => void;
  start: (origin?: DogfoodOrigin) => Promise<void>;
  stop: () => Promise<void>;
}

export function useDogfoodSession({
  actions, capture, disposeNativeEngine, ensureModel, live, lookupPasteBinding, phase, preferredDeviceId, selectedModelId, deliveryGuard,
}: DogfoodSessionInput): DogfoodSessionControls {
  const captureRef = useRef(capture);
  useEffect(() => tracePhase(phase), [phase]);
  captureRef.current = capture;
  const {
    announce, setHudReady, setHudResult, setIntendedTarget, setMessage,
    setOrigin, setPhase, setScopeReady, setTranscript,
  } = actions;

  const startingRef = useRef<number | null>(null);
  const startSession = useCallback(async (source: DogfoodOrigin = 'home', captureEnd?: Promise<void>) => {
    // A superseded run is never delivered; stop its cleanup so the worker is
    // free. It falls back to raw text and still reaches History.
    live.processing?.abort();
    const session = ++live.session;
    // First thing, before any await: the app in front at hold start is the
    // only terminal a paste may later go to.
    live.pasteBinding = lookupPasteBinding();
    trace('Start');
    const previous = live.cancellation;
    // Superseded STT still owns its request and must finish for History.
    if (!previous.transcribing && !captureEnd) void previous.preparation?.release().catch(() => {});
    if (captureEnd) void captureEnd.then(() => {
      // A terminal without PCM will not run post-stop processing's finally.
      if (!previous.transcribing) return previous.preparation?.release();
    }).catch(() => {});
    if (captureEnd && !previous.settle) {
      // Save the Escape decision before replacing its native scope, even
      // though this clean stop has not reached post-stop processing yet.
      let settlement: Promise<void> | undefined;
      previous.settle = () => settlement ??= (async () => {
        if (previous.cancelled || !previous.scope) return;
        try { if (!await previous.scope.finish()) previous.cancelled = true; }
        catch { previous.cancelled = true; }
      })();
    }
    const retire = previous.settle?.() ?? previous.scope?.dispose().catch(() => {});
    const retirement = retire || live.retirement || captureEnd
      ? Promise.all([live.retirement, retire, captureEnd]).then(() => {})
      : undefined;
    live.retirement = retirement;
    const cancellation: Cancellation = { cancelled: false, modelId: selectedModelId(), deliveryGuard: deliveryGuard?.() };
    live.cancellation = cancellation;
    live.active = true;
    setScopeReady(false);
    setHudReady(false);
    setPhase('starting');
    setOrigin(source);
    const superseded = () => session !== live.session;
    setTranscript(null);
    setHudResult(null);
    setMessage(null);
    live.handledAudioId = null;
    live.stopRequested = false;
    setIntendedTarget(null);

    try {
      if (retirement) await retirement;
      if (superseded()) return;
      try {
        cancellation.scope = await beginCancelScope(() => {
          cancellation.cancelled = true;
          if (session === live.session) live.cancelAction();
        }, () => !superseded() && !cancellation.cancelled);
      } catch (error: unknown) {
        if (cancellation.deliveryGuard) throw new Error('Escape cancellation could not connect. Check that Voxloom is allowed in Accessibility, then try again.', { cause: error });
        // Escape-cancel is optional: a tap failure must never block dictation.
        console.warn('Escape cancellation unavailable; dictating without it.', error);
      }
      if (superseded()) {
        await cancellation.scope?.dispose();
        return;
      }
      if (cancellation.scope) setScopeReady(true);
      // Show the HUD (waveform) even when Escape-cancel could not arm.
      setHudReady(true);
      const modelId = await ensureModel(cancellation.modelId);
      if (superseded()) return;
      cancellation.preparation = prepareSttSession(modelId);
      // Admission only: native model loading must not hold up microphone capture.
      await cancellation.preparation?.admission;
    } catch (error: unknown) {
      if (superseded()) return;
      setPhase('error');
      announce(errorText(error));
      return;
    }
    if (superseded()) return;

    // Hold release may have already requested stop during model validation.
    if (cancellation.stopRequested) {
      setPhase('cancelled');
      setMessage('Capture cancelled — nothing transcribed.');
      return;
    }

    const deviceId = preferredDeviceId
      && preferredDeviceId !== SYSTEM_DEFAULT_DEVICE_ID
      ? preferredDeviceId
      : undefined;

    try {
      const pasteBinding = live.pasteBinding;
      let captureRequestId: string | undefined;
      let captureError: string | undefined;
      const started = await capture.startFullCaptureSession(deviceId, (requestId, ended) => {
        captureRequestId = requestId;
        cancellation.captureEnd = ended;
        live.captures.set(requestId, { session, cancellation, pasteBinding });
      }, (message) => { captureError = message; });
      // A released startup may have been replaced while capture_start was
      // pending. Its early stop could have preceded native admission, so it
      // must still stop its own request before the successor can acquire it.
      if (superseded() && started === 'started' && cancellation.stopRequested) {
        await capture.stopFullCapture(captureRequestId);
      }
      if (superseded() || started === 'ended') return;
      if (started !== 'started') {
        setPhase('error');
        announce(started === 'busy'
          ? 'A capture session is already active. Wait for it to finish.'
          : captureError ?? 'Microphone capture could not start. Check permission and retry.');
        return;
      }
      setPhase('recording');
      announce('Listening…');
      if (cancellation.stopRequested) await capture.stopFullCapture(captureRequestId);
    } catch (error: unknown) {
      if (superseded()) return;
      setPhase('error');
      announce(errorText(error));
    }
  }, [actions, capture, ensureModel, live, lookupPasteBinding, preferredDeviceId, selectedModelId, deliveryGuard]);

  const start = useCallback(async (source: DogfoodOrigin = 'home') => {
    // Synchronous latch: repeated clicks/gestures before React renders must
    // not replace a pending start. Cancel advances session, permitting restart
    // without waiting for an obsolete model/admission promise to settle.
    if (startingRef.current === live.session && !live.stopRequested) return;
    const captureEnd = startingRef.current === live.session ? live.cancellation.captureEnd : undefined;
    const session = live.session + 1;
    startingRef.current = session;
    try {
      await startSession(source, captureEnd);
    } finally {
      if (startingRef.current === session) startingRef.current = null;
    }
  }, [live, startSession]);

  const stop = useCallback(async () => {
    trace('Stop');
    const session = live.session;
    live.stopRequested = true;
    live.cancellation.stopRequested = true;
    try {
      await capture.stopFullCapture();
    } catch (error: unknown) {
      if (session !== live.session) return;
      setPhase('error');
      announce(errorText(error));
    }
  }, [actions, capture, live]);

  const cancel = useCallback(() => {
    trace('Cancel');
    live.active = false;
    setScopeReady(false);
    setHudReady(false);
    live.cancellation.cancelled = true;
    void live.cancellation.preparation?.cancel().catch(() => {});
    // After `cancelled` is set, so the cleanup stage reports a user cancel.
    live.processing?.abort();
    void live.cancellation.scope?.dispose().catch(() => {});
    live.session += 1;
    live.pasteBinding = null;
    live.stopRequested = true;
    live.handledAudioId = null;
    setIntendedTarget(null);
    try {
      capture.cancelActiveCapture();
    } finally {
      setPhase('cancelled');
      setMessage('Capture cancelled — nothing transcribed.');
    }
  }, [actions, capture, live]);

  live.cancelAction = cancel;

  useEffect(() => () => {
    live.active = false;
    live.cancellation.cancelled = true;
    void live.cancellation.preparation?.cancel().catch(() => {});
    live.processing?.abort();
    disposeNativeEngine();
    live.session += 1;
    void live.cancellation.scope?.dispose().catch(() => {});
    captureRef.current.cancelActiveCapture();
  }, [disposeNativeEngine, live]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !live.active) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancel();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [cancel, live]);

  useEffect(() => {
    if (phase === 'success' || phase === 'error' || phase === 'cancelled') {
      live.active = false;
      if (!live.cancellation.transcribing) void live.cancellation.preparation?.release().catch(() => {});
      void live.cancellation.scope?.dispose().catch(() => {});
    }
  }, [live, phase]);

  return { cancel, start, stop };
}
