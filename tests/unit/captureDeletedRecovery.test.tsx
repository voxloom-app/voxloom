/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { createMemoryHistoryIo, createHistoryStore, serializeHistoryFile } from '../../src/services/history';
import { createMemorySettingsIo, createSettingsStore, defaultSettingsFile, serializeSettingsFile } from '../../src/services/settings';
import type { CaptureState } from '../../src/services/capture/types';

const fixture = vi.hoisted(() => ({
  state: { kind: 'idle' } as CaptureState,
  start: vi.fn(async () => 'started'), stop: vi.fn(async () => {}), cancel: vi.fn(),
  text: 'Synthetic words shared by distinct dictations.',
}));
vi.mock('../../src/services/capture/useCaptureState', () => ({
  useCaptureState: () => ({ captureState: fixture.state, captureReady: true,
    startFullCaptureSession: fixture.start, stopFullCapture: fixture.stop, cancelActiveCapture: fixture.cancel }),
}));
vi.mock('../../src/services/stt/factory', () => ({
  createSttModelStore: () => ({ status: async (id: string) => ({ id, status: 'available' }), list: async () => [], download: vi.fn(), cancel: vi.fn() }),
  createSttEngine: (modelId: string) => ({ modelId, transcribe: async () => ({ text: fixture.text }) }),
}));
vi.mock('../../src/services/shortcut/cancelScope', () => ({
  beginCancelScope: async () => ({ dispose: async () => {}, finish: async () => true }),
}));
vi.mock('../../src/services/capture/captureService', () => ({ isTauriEnv: () => true }));
beforeEach(() => { fixture.state = { kind: 'idle' }; });

async function setup(retentionOff = false, failedDelivery = false) {
  const settings = { ...defaultSettingsFile().settings, transcriptRetention: retentionOff ? 'off' as const : 'forever' as const };
  const settingsPersistence = { enabled: true, store: createSettingsStore(createMemorySettingsIo(serializeSettingsFile(settings, true))) };
  const historyIo = createMemoryHistoryIo(serializeHistoryFile([]));
  const historyPersistence = { enabled: true, store: createHistoryStore(historyIo) };
  let app!: ReturnType<typeof useApp>;
  function Probe() { app = useApp(); return null; }
  const ui = () => <AppProvider settingsPersistence={settingsPersistence} historyPersistence={historyPersistence}><App /><Probe /></AppProvider>;
  const view = render(ui());
  await waitFor(() => expect(app.bootReady).toBe(true));
  await waitFor(() => expect(screen.queryByRole('main', { name: 'Set up Voxloom' })).toBeNull());
  // No Copy can land, so delivery ends Failed (insert is unavailable off-Mac).
  if (failedDelivery) act(() => app.dispatch({ type: 'set-clipboard-failure', value: true }));
  async function dictate(id: string) {
    fixture.state = { kind: 'idle' };
    view.rerender(ui());
    fireEvent.click(screen.getByRole('button', { name: 'Start dictating' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Stop' }).length).toBeGreaterThan(0));
    fixture.state = { kind: 'stopped', audio: { id, duration_ms: 1200, sample_rate_hz: 16000 } };
    view.rerender(ui());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start dictating' })).toBeEnabled());
  }
  return { get app() { return app; }, dictate, historyIo };
}

describe('explicit History deletion joins live Home recovery by record identity', () => {
  it('withdraws the current transcript from Home and Copy after its explicit deletion', async () => {
    const h = await setup();
    await h.dictate('current');
    await waitFor(() => expect(h.app.state.records).toHaveLength(1));
    await waitFor(() => expect(h.historyIo.snapshot()).toContain(fixture.text));
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete transcript' }));
    await waitFor(() => expect(h.app.state.records).toHaveLength(0));
    await waitFor(() => expect(h.historyIo.snapshot()).not.toContain(fixture.text));
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.queryByRole('region', { name: 'Last transcript' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy last transcript' })).toBeNull();
    expect(screen.queryByText(fixture.text)).toBeNull();
  });

  it('does not clear a distinct current transcript when identical older words are deleted', async () => {
    const h = await setup(false, true);
    await h.dictate('older');
    await h.dictate('current');
    await waitFor(() => expect(h.app.state.records).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    const older = document.querySelector<HTMLElement>('[data-record="dogfood-older"]')!;
    fireEvent.click(within(older).getByRole('button', { name: 'Delete transcript' }));
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.getByRole('region', { name: 'Last transcript' })).toHaveTextContent(fixture.text);
    expect(screen.getByRole('button', { name: 'Copy last transcript' })).toBeEnabled();
    expect(h.app.state.records.map((record) => record.id)).toEqual(['dogfood-current']);
  });

  it('keeps undeleted unretained speech after a non-deletion history refresh', async () => {
    const h = await setup(true);
    await h.dictate('unretained');
    await waitFor(() => expect(h.historyIo.snapshot()).not.toContain(fixture.text));
    // Model an empty refreshed History, not an explicit row deletion. The
    // run's independent recovery must not depend on record membership.
    act(() => h.app.dispatch({ records: [], type: 'hydrate-records' }));
    expect(h.app.state.records).toHaveLength(0);
    expect(screen.getByRole('region', { name: 'Last transcript' })).toHaveTextContent(fixture.text);
    expect(screen.getByRole('button', { name: 'Copy last transcript' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.getByRole('region', { name: 'Last transcript' })).toHaveTextContent(fixture.text);
  });
});
