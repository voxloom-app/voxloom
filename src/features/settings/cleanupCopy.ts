/** BUS-16 PR 2c: Settings copy for local cleanup (pending UI/UX review). */
import type { CleanupModelStatus } from '../../services/cleanup/types';
import { t } from '../../i18n';
import { percent as formatPercent } from '../../i18n/format';

export const CLEANUP_LABEL = 'Local cleanup';
export const CLEANUP_TAG = 'Experimental';
export const CLEANUP_HELP =
  'Fixes capitalization and punctuation on this Mac. Formal drops filler words; Casual and Very Casual can keep them. If cleanup fails or changes your words, Voxloom types what you said.';
export const CLEANUP_SWITCH = 'Clean up transcripts locally';
export const CLEANUP_MODEL_LABEL = 'Cleanup model';
export const CLEANUP_REFRESH = 'Check again';
/** BUS-181: one-click download; the size is the pinned file's (396,705,472 B). */
export const CLEANUP_DOWNLOAD = 'Download (397 MB)';
export const CLEANUP_DOWNLOAD_CANCEL = 'Cancel';
/** BUS-229: the Capture writing-style hint, by whether cleanup is on. */
export const STYLE_HELP_ON = 'Used by local cleanup';
export const STYLE_HELP_OFF = 'Styles apply only when local cleanup is on.';
export const CLEANUP_DOWNLOAD_CANCELLED = 'Download cancelled.';
export const CLEANUP_DOWNLOAD_CHECKSUM =
  'The downloaded file didn\'t match the expected checksum and was deleted. Try again.';

/** Button text while downloading; ratio 0..1, shown as a whole percent below 100. */
export function cleanupDownloadingLabel(ratio: number): string {
  const percent = Math.min(99, Math.max(0, Math.floor(ratio * 100)));
  return t('Downloading… {progress}', { progress: formatPercent(percent / 100) });
}

export function cleanupDownloadFailedNote(reason: string): string {
  return `Couldn't download the model: ${endSentence(reason)} Check your connection and try again.`;
}

/** Ends a reason with a period unless it already ends in . ! or ? (no ".."). */
export function endSentence(reason: string): string {
  const trimmed = reason.trimEnd();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

export type CleanupModelView =
  | { kind: 'browser' }
  | { kind: 'checking' }
  | { kind: 'error'; message: string }
  | { kind: 'status'; status: CleanupModelStatus };

export function cleanupModelNote(view: CleanupModelView): string {
  if (view.kind === 'browser') return 'Available in the desktop app.';
  if (view.kind === 'checking') return 'Checking the cleanup model…';
  if (view.kind === 'error') return `Couldn't check the cleanup model: ${endSentence(view.message)}`;
  const { status } = view;
  if (!status.available) return 'Not installed. Download it to use local cleanup.';
  if (!status.runtimeAvailable) {
    // Only reachable in dev builds: production hides the block without a worker.
    return 'Model installed. This build doesn\'t include the cleanup worker yet.';
  }
  return 'Qwen3 0.6B is installed.';
}

/** Cleanup can be turned on only with a verified model and a worker. */
export function cleanupReady(view: CleanupModelView): view is { kind: 'status'; status: CleanupModelStatus } {
  return view.kind === 'status' && view.status.available && view.status.runtimeAvailable;
}
