// Run after native download_recovery_wire with the same owned fixture path.
// Only Tauri invoke/event are replaced; producer JSON, adapter, cache, hooks
// and the Settings rows are real.
import { readFileSync } from 'node:fs';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
const { invoke, handlers } = vi.hoisted(() => ({
  invoke: vi.fn(), handlers: new Set<(event: { payload: unknown }) => void>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => false, Channel: class {} }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (_event: string, handler: (event: { payload: unknown }) => void) => {
    handlers.add(handler);
    return () => { handlers.delete(handler); };
  }),
}));
import { CleanupSettings } from '../../src/features/settings/CleanupSettings';
import { useCleanupModel } from '../../src/features/settings/useCleanupModel';
import { useCleanupDownload } from '../../src/features/settings/useCleanupDownload';
import { QUALITY_CLEANUP_MODEL_ID as Q, type CleanupModelStatus } from '../../src/services/cleanup/types';
import { createTauriCleanupModelStore } from '../../src/services/cleanup/tauriAdapter';
import { renderWithApp } from './testUtils';

const path = process.env.VOXLOOM_CLEANUP_DOWNLOAD_WIRE;
const wire = path ? JSON.parse(readFileSync(path, 'utf8')) : [];

const deletionPath = process.env.VOXLOOM_DELETION_WIRE;

describe.skipIf(!deletionPath)('native deletion wire → delayed download completion', () => {
  it.each(['removal reply', 'peer status'] as const)('preserves deletion observed through %s and drops the old opt-in action', async (observation) => {
    const { installed, deleted } = JSON.parse(readFileSync(deletionPath!, 'utf8'));
    let status: CleanupModelStatus = { ...deleted, downloadRevision: 0 };
    let finish!: (value: CleanupModelStatus) => void;
    invoke.mockImplementation((command: string) => {
      if (command === 'cleanup_model_status') return Promise.resolve(status);
      if (command === 'cleanup_download_model') return new Promise<CleanupModelStatus>((resolve) => { finish = resolve; });
      if (command === 'cleanup_delete_model') { status = deleted; return Promise.resolve(deleted); }
      throw new Error(`unexpected command: ${command}`);
    });
    const store = createTauriCleanupModelStore();
    const { result } = renderHook(() => {
      const model = useCleanupModel(true, store);
      return { model, download: useCleanupDownload(model) };
    });
    await waitFor(() => expect(result.current.model.view.kind).toBe('status'));
    const verified = vi.fn();
    act(() => { void result.current.download.start(Q, verified); });
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    status = installed;
    await act(async () => { await result.current.model.refresh(true); });
    expect(result.current.download.downloading).toBe(false);
    // Same operation as CleanupQualityModel.remove; the peer case instead
    // observes the native deletion through ordinary status reconciliation.
    await act(async () => {
      if (observation === 'removal reply') result.current.model.apply(await store.delete!(Q));
      else { status = deleted; await result.current.model.refresh(true); }
      finish(installed);
    });
    expect(result.current.model.view).toMatchObject({ kind: 'status', status: deleted });
    expect(verified).not.toHaveBeenCalled();
    // The cache itself must reject an obsolete status, not only this owner.
    act(() => { result.current.model.apply(installed); });
    expect(result.current.model.view).toMatchObject({ kind: 'status', status: deleted });
  });
});

describe.skipIf(!path)('native cleanup download wire → fresh Settings renderer', () => {
  for (const [index, label] of ['default', 'quality'].entries()) {
    it(`recovers ${label} progress and a usable per-model Cancel`, async () => {
      const { active, progress, settled } = wire[index];
      let status = active;
      invoke.mockImplementation(async (command: string) => {
        if (command === 'cleanup_model_status') return status;
        if (command === 'cleanup_cancel_download') { status = settled; return true; }
        throw new Error(`unexpected command: ${command}`);
      });
      const store = createTauriCleanupModelStore();
      function FreshSettings() {
        return <CleanupSettings isNative model={useCleanupModel(true, store)} />;
      }
      renderWithApp(<FreshSettings />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument());
      expect(screen.getByRole('button', { name: 'Downloading… 0%' })).toBeInTheDocument();
      // Ratio=1 is not completion: only settled native status can end ownership.
      act(() => { for (const handler of handlers) handler({ payload: progress }); });
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Cancel' }));
      expect(invoke).toHaveBeenCalledWith('cleanup_cancel_download', { modelId: active.download.modelId });
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument());
      expect(invoke.mock.calls.some(([command]) => command === 'cleanup_download_model')).toBe(false);
    });
  }
});
