/**
 * Outcomes shared by the insert and paste routes: a failure, a Copy fallback,
 * and "may have been inserted" (a write that could not be proven complete).
 */

import {
  copiedMessage,
  deliveryMessage,
  MANUAL_RECOVERY_HINT,
} from './messages';
import type { DeliverOptions, DeliveryOutcome, InsertReport } from './types';
import { ClipboardWriteSkippedError } from '../clipboard';
import { SECURE_FIELD_DETAIL } from './policy';

export function failOutcome(
  text: string,
  detail: string,
  extras?: Partial<DeliveryOutcome>,
): DeliveryOutcome {
  return {
    clipboardRestored: false,
    detail,
    message: deliveryMessage('failed', `${detail}. ${MANUAL_RECOVERY_HINT}`),
    restoreSkippedReason: extras?.restoreSkippedReason ?? null,
    status: 'failed',
    text,
    ...extras,
  };
}

export function secureFieldOutcome(text: string): DeliveryOutcome {
  return failOutcome(text, SECURE_FIELD_DETAIL, {
    message: `Failed — ${SECURE_FIELD_DETAIL}. Use Copy below.`,
  });
}

/**
 * Possible native mutation, never proven complete: the text may already be
 * (partly) in the destination. Never claim Inserted or dispatch Copy/retry,
 * regardless of the current session lease.
 */
export function mayHaveInserted(
  text: string,
  report: InsertReport,
): DeliveryOutcome {
  const detail = `unverified insert: ${report.detail ?? 'read-back failed'}`;
  return {
    clipboardRestored: false,
    detail,
    mayHaveInserted: true,
    message: `May have been inserted — input not verified. Inspect before retrying. ${MANUAL_RECOVERY_HINT}`,
    restoreSkippedReason: null,
    status: 'unverified',
    text,
  };
}

/**
 * Copy fallback: leave transcript on clipboard (intentional — not a temp paste).
 * No restore of prior clipboard on the Copy-as-delivery path (ADR: user needs
 * the transcript). Restore applies only to temporary paste-during-insert,
 * which lives inside the platform insertText implementation when needed.
 */
export async function copyFallback(
  platform: DeliverOptions['platform'],
  text: string,
  reason: string,
  terminal = false,
  isCurrent?: () => boolean,
): Promise<DeliveryOutcome> {
  try {
    if (isCurrent && !isCurrent()) throw new ClipboardWriteSkippedError();
    if (isCurrent && platform.clipboardWriteIfCurrent) await platform.clipboardWriteIfCurrent(text, isCurrent);
    else await platform.clipboardWrite(text);
  } catch (error: unknown) {
    if (error instanceof ClipboardWriteSkippedError) return failOutcome(text, error.message);
    const detail = error instanceof Error ? error.message : String(error);
    return failOutcome(
      text,
      `clipboard unavailable: ${detail}`,
    );
  }

  // Conflict check: confirm our text landed; if not, be honest.
  let conflict = false;
  try {
    const snap = await platform.clipboardRead();
    if (snap.ok && snap.text !== null && snap.text !== text) {
      conflict = true;
    }
  } catch {
    // Read failure: cannot prove conflict; treat write as Copied.
  }

  if (conflict) {
    return {
      clipboardRestored: false,
      detail: reason,
      message: deliveryMessage(
        'failed',
        `clipboard changed after write — ${MANUAL_RECOVERY_HINT}`,
      ),
      restoreSkippedReason: 'clipboard changed after our write',
      status: 'failed',
      text,
    };
  }

  return {
    clipboardRestored: false,
    detail: reason,
    message: copiedMessage(reason, terminal),
    restoreSkippedReason: null,
    status: 'copied',
    text,
  };
}
