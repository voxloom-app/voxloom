import { invoke, isTauri } from '@tauri-apps/api/core';
import { mapNativeError } from './whisperAdapter';

export interface PreparedSttSession {
  readonly requestId: string;
  /** Fast admission only, never model readiness. */
  readonly admission: Promise<void>;
  cancel(): Promise<void>;
  /** Final stopped-PCM disposal, independent of admission or prior retirement. */
  release(bufferId?: string): Promise<void>;
}

/** Dispose stopped audio even when the selected engine has no preparation.
 * The buffer-only token is disjoint from admitted stt-* request identities,
 * so releasing unowned PCM cannot cancel a successor's worker.
 */
export async function releaseStoppedPcm(bufferId: string, preparation?: PreparedSttSession): Promise<void> {
  const discard = () => invoke<void>('stt_release', { requestId: `pcm-${bufferId}`, bufferId });
  if (!preparation && !isTauri()) return;
  // Processing has already finished. A missing IPC reply can trigger one
  // retry of disposal, never authorise restart or expire a native worker.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const release = preparation ? preparation.release(bufferId) : discard();
    const missingReply = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Missing disposal reply')), 5_000);
    });
    await Promise.race([release, missingReply]);
  } catch {
    return discard();
  } finally {
    clearTimeout(timer);
  }
}

export function prepareSttSession(modelId: string): PreparedSttSession | undefined {
  if (!['parakeet-tdt-0.6b-v2', 'parakeet-tdt-0.6b-v3', 'whisper-large-v3-turbo'].includes(modelId) || !isTauri()) return undefined;
  const requestId = `stt-${crypto.randomUUID()}`;
  const admission = invoke<void>('stt_prepare', { modelId, requestId }).catch((error: unknown) => {
    throw mapNativeError(error);
  });
  let retirement: Promise<void> | undefined;
  const retire = (command: string) => retirement ??= admission.then(async () => {
    await invoke(command, { requestId });
  });
  return {
    requestId,
    admission,
    cancel: () => retire('stt_cancel'),
    release: (bufferId) => bufferId === undefined
      ? retire('stt_release')
      // Native disposal is idempotent, including after transcribe consumed PCM.
      // Do not join admission or memoized cancel: either may have already failed.
      : invoke<void>('stt_release', { requestId, bufferId }),
  };
}
