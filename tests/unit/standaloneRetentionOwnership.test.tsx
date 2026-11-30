import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { initialSettings } from '../../src/domain/fixtures';
import { Settings } from '../../src/features/settings/Settings';
import { createDictionaryStore, createMemoryDictionaryIo } from '../../src/services/dictionary';
import { createHistoryStore, createMemoryHistoryIo, serializeHistoryFile } from '../../src/services/history';
import { createMemorySettingsIo, createSettingsStore, serializeSettingsFile } from '../../src/services/settings';
import { SettingsWindowApp } from '../../src/settings/SettingsWindowApp';

const clock = () => 1_800_000_000_000;
const row = {
  id: 'synthetic-active-row', createdAt: clock(), durationSeconds: 1,
  model: null, recoveryExpiresAt: null, status: 'copied' as const, style: 'formal' as const,
  text: 'Synthetic retained history',
};

function stores() {
  const historyIo = createMemoryHistoryIo(serializeHistoryFile([row]));
  const settingsIo = createMemorySettingsIo(serializeSettingsFile({
    ...initialSettings, transcriptRetention: 'forever',
  }, true));
  return { historyIo, settingsIo };
}

describe('standalone Settings retention ownership', () => {
  it('disables retention with an accessible explanation after the main History owner closes', async () => {
    const { historyIo, settingsIo } = stores();
    let app!: ReturnType<typeof useApp>;
    function Probe() { app = useApp(); return null; }
    const main = render(
      <AppProvider clock={clock}
        historyPersistence={{ enabled: true, store: createHistoryStore(historyIo) }}
        settingsPersistence={{ enabled: true, store: createSettingsStore(settingsIo) }}
      ><Probe /></AppProvider>,
    );
    await waitFor(() => expect(app.bootReady).toBe(true));
    await act(async () => {});
    main.unmount();
    const beforeHistory = historyIo.snapshot();
    const beforeSettings = settingsIo.snapshot();

    // Same ownership as settings/main.tsx; no history IPC or backup authority.
    const memoryHistory = createHistoryStore(createMemoryHistoryIo());
    const historyLoad = vi.spyOn(memoryHistory, 'load');
    const historySave = vi.spyOn(memoryHistory, 'save');
    const settingsSave = vi.fn(settingsIo.write);
    render(
      <AppProvider clock={clock}
        dictionaryPersistence={{ enabled: false, store: createDictionaryStore(createMemoryDictionaryIo()) }}
        historyPersistence={{ enabled: false, store: memoryHistory }}
        settingsPersistence={{ enabled: true, store: createSettingsStore({ read: settingsIo.read, write: settingsSave }) }}
      ><SettingsWindowApp /></AppProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: /^Transcripts/ }));
    // Read-only: the current value as plain text, no greyed or focusable control.
    expect(screen.queryByRole('radiogroup', { name: 'Transcript retention' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Off' })).toBeNull();
    const value = document.getElementById('transcript-retention-value')!;
    expect(value).toHaveTextContent('Until deleted');
    expect(screen.getByText('Change this in the main Voxloom window. This window can\'t apply it to your saved transcripts.')).toBeVisible();
    await user.click(value);
    await user.keyboard('{End}{ArrowLeft}');
    expect(settingsSave).not.toHaveBeenCalled();
    expect(settingsIo.snapshot()).toBe(beforeSettings);
    expect(historyIo.snapshot()).toBe(beforeHistory);
    expect(historyLoad).not.toHaveBeenCalled();
    expect(historySave).not.toHaveBeenCalled();

    // Other standalone preferences remain writable; retention alone is deferred.
    await user.click(screen.getByRole('tab', { name: /^Appearance/ }));
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    await waitFor(() => expect(JSON.parse(settingsIo.snapshot()!).settings.appearance).toBe('dark'));
    expect(JSON.parse(settingsIo.snapshot()!).settings.transcriptRetention).toBe('forever');
    expect(historyIo.snapshot()).toBe(beforeHistory);
  });

  it('keeps main-window retention editable and clears active history when Off is saved', async () => {
    const { historyIo, settingsIo } = stores();
    let app!: ReturnType<typeof useApp>;
    function Probe() { app = useApp(); return null; }
    render(
      <AppProvider clock={clock}
        historyPersistence={{ enabled: true, store: createHistoryStore(historyIo) }}
        settingsPersistence={{ enabled: true, store: createSettingsStore(settingsIo) }}
      ><Probe /><Settings initialTab="transcripts" onSetup={() => {}} /></AppProvider>,
    );
    await waitFor(() => expect(app.bootReady).toBe(true));
    const user = userEvent.setup();
    const off = screen.getByRole('radio', { name: 'Off' });
    expect(off).toBeEnabled();
    await user.click(off);
    await waitFor(() => expect(JSON.parse(settingsIo.snapshot()!).settings.transcriptRetention).toBe('off'));
    await waitFor(() => expect(JSON.parse(historyIo.snapshot()!).records).toEqual([]));
    // Existing policy: loaded rows stay in memory; neither keys nor archives are touched.
    expect(app.state.records.map(({ id }) => id)).toEqual([row.id]);
    expect(historyIo.backups()).toEqual([]);
  });
});
