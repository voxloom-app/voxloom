import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CleanupModelStore } from '../../src/services/cleanup/contracts';
import type { CleanupModelStatus } from '../../src/services/cleanup/types';
import { useCleanupDownload } from '../../src/features/settings/useCleanupDownload';
import { useCleanupModel } from '../../src/features/settings/useCleanupModel';
import { cleanupStatus } from './cleanupStatusFixture';

const idle: CleanupModelStatus = { ...cleanupStatus({ available: false, quality: false }), downloadRevision: 0, download: null };

afterEach(() => { vi.useRealTimers(); });

describe('cleanup download observer when the progress listener fails', () => {
  it('stops idle status polling a bounded time after the listener fails', async () => {
    const store = {
      status: vi.fn(async () => idle),
      subscribeDownload: vi.fn(async () => { throw new Error('listen failed'); }),
    } satisfies CleanupModelStore;
    // Fake only the poll interval; promises and waitFor keep real time.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { unmount } = renderHook(() => {
      const model = useCleanupModel(true, store);
      return useCleanupDownload(model);
    });
    await waitFor(() => expect(store.subscribeDownload).toHaveBeenCalled());
    await waitFor(() => expect(store.status.mock.calls.length).toBeGreaterThanOrEqual(1));
    // A peer transfer can still be discovered for a short window...
    await vi.advanceTimersByTimeAsync(30_000);
    const settled = store.status.mock.calls.length;
    expect(settled).toBeLessThanOrEqual(62);
    // ...but the poll does not run forever.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(store.status.mock.calls.length).toBe(settled);
    unmount();
  });
});
