import { isTauri } from '@tauri-apps/api/core';

export interface ClipboardAdapter {
  /** Explicit manual Copy is independent of automatic delivery's session. */
  copy(text: string): Promise<void>;
  /** Deferred backends must recheck this lease immediately before dispatch. */
  copyIfCurrent?(text: string, isCurrent: () => boolean): Promise<void>;
  /** Optional plain-text read for restore / conflict checks (BUS-14). */
  read?(): Promise<string | null>;
}

/** Injectable write; deferred alternate backends must recheck the supplied lease. */
export type ClipboardWriteFn = (text: string, isCurrent?: () => boolean) => Promise<void>;
/** Injectable read for tests / alternate backends. */
export type ClipboardReadFn = () => Promise<string | null>;

/** A pre-dispatch skip, not a failed or uncertain clipboard plugin invocation. */
export class ClipboardWriteSkippedError extends Error {
  constructor() {
    super('session cancelled or superseded; delivery skipped');
    this.name = 'ClipboardWriteSkippedError';
  }
}

function requireCurrent(isCurrent?: () => boolean): void {
  if (isCurrent && !isCurrent()) throw new ClipboardWriteSkippedError();
}

async function browserWriteText(text: string, isCurrent?: () => boolean): Promise<void> {
  if (!navigator.clipboard) throw new Error('Clipboard unavailable');
  requireCurrent(isCurrent);
  await navigator.clipboard.writeText(text);
}

async function browserReadText(): Promise<string | null> {
  if (!navigator.clipboard?.readText) return null;
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}

/**
 * Native clipboard write via Tauri plugin — no WebKit user-activation
 * requirement (fixes NotAllowedError after async STT on capture-stopped).
 */
async function tauriWriteText(text: string, isCurrent?: () => boolean): Promise<void> {
  const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
  // Loading can outlive the originating run. Check at actual plugin dispatch,
  // with no intervening await; a write already dispatched cannot be cancelled.
  requireCurrent(isCurrent);
  await writeText(text);
}

async function tauriReadText(): Promise<string | null> {
  try {
    const { readText } = await import('@tauri-apps/plugin-clipboard-manager');
    const text = await readText();
    return text ?? '';
  } catch {
    return null;
  }
}

/**
 * Prefer Tauri native clipboard in the desktop shell; fall back to
 * `navigator.clipboard` for browser / unit tests.
 */
export function resolveClipboardWrite(
  write?: ClipboardWriteFn,
): ClipboardWriteFn {
  if (write) return write;
  if (isTauri()) return tauriWriteText;
  return browserWriteText;
}

export function resolveClipboardRead(
  read?: ClipboardReadFn,
): ClipboardReadFn {
  if (read) return read;
  if (isTauri()) return tauriReadText;
  return browserReadText;
}

export function createClipboardAdapter(
  shouldFail: () => boolean = () => false,
  write?: ClipboardWriteFn,
  read?: ClipboardReadFn,
): ClipboardAdapter {
  const doWrite = resolveClipboardWrite(write);
  const doRead = resolveClipboardRead(read);
  const copy = async (text: string, isCurrent?: () => boolean) => {
    if (shouldFail()) throw new Error('Simulated clipboard failure');
    requireCurrent(isCurrent);
    if (isCurrent) await doWrite(text, isCurrent);
    else await doWrite(text);
  };
  return {
    copy: (text) => copy(text),
    copyIfCurrent: copy,
    async read() {
      if (shouldFail()) throw new Error('Simulated clipboard failure');
      return doRead();
    },
  };
}
