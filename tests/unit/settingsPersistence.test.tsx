import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { AppProvider } from '../../src/app/AppContext';
import { initialSettings } from '../../src/domain/fixtures';
import {
  createMemorySettingsIo,
  createSettingsStore,
  serializeSettingsFile,
} from '../../src/services/settings';
import {
  createHistoryStore,
  createMemoryHistoryIo,
} from '../../src/services/history';

const saveError = 'Failed to save settings: disk full';
const settingsToast = () => document.querySelector('.toast[aria-live="polite"]')!;

async function openAppWithFailingSettingsSave() {
  const store = createSettingsStore(createMemorySettingsIo(serializeSettingsFile(initialSettings, true)));
  vi.spyOn(store, 'save').mockRejectedValueOnce(new Error('disk full'));
  const user = userEvent.setup();
  render(<AppProvider settingsPersistence={{ enabled: true, store }}><App /></AppProvider>);
  await waitFor(() => {
    expect(screen.queryByRole('main', { name: 'Set up Voxloom' })).not.toBeInTheDocument();
  });
  return user;
}

describe('durable settings persistence', () => {
  it('hydrates retention from settings.json on boot', async () => {
    const settingsIo = createMemorySettingsIo(
      serializeSettingsFile(
        { ...initialSettings, transcriptRetention: 'forever' },
        true,
      ),
    );
    const user = userEvent.setup();
    render(
      <AppProvider
        clock={() => 1_800_000_000_000}
        historyPersistence={{
          enabled: true,
          store: createHistoryStore(createMemoryHistoryIo(null)),
        }}
        settingsPersistence={{
          enabled: true,
          store: createSettingsStore(settingsIo),
        }}
      >
        <App />
      </AppProvider>,
    );

    // onboardingComplete=true → setup should close without Skip.
    await waitFor(() => {
      expect(screen.queryByRole('main', { name: 'Set up Voxloom' })).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(await screen.findByRole('tab', { name: /^Transcripts/ }));
    const retention = await screen.findByRole('radiogroup', { name: 'Transcript retention' });
    expect(within(retention).getByRole('radio', { name: 'Until deleted' })).toHaveAttribute('aria-checked', 'true');
  });

  it('persists retention changes and rolls back on save failure', async () => {
    const settingsIo = createMemorySettingsIo(
      serializeSettingsFile(initialSettings, true),
    );
    const store = createSettingsStore(settingsIo);
    const user = userEvent.setup();
    render(
      <AppProvider
        clock={() => 1_800_000_000_000}
        settingsPersistence={{ enabled: true, store }}
      >
        <App />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByRole('main', { name: 'Set up Voxloom' })).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Settings' }));

    await user.click(await screen.findByRole('tab', { name: /^Transcripts/ }));

    const retention = await screen.findByRole('radiogroup', { name: 'Transcript retention' });
    await user.click(within(retention).getByRole('radio', { name: 'Off' }));
    await waitFor(() => {
      expect(settingsIo.snapshot()).toContain('"transcriptRetention": "off"');
    });

    const saveSpy = vi.spyOn(store, 'save').mockRejectedValueOnce(
      new Error('disk full'),
    );
    await user.click(within(retention).getByRole('radio', { name: 'Until deleted' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Failed to save settings/i);
    });
    await waitFor(() => {
      expect(within(retention).getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
    });
    saveSpy.mockRestore();
  });

  it('shows a Settings save failure only in the banner, without a toast on leaving', async () => {
    const user = await openAppWithFailingSettingsSave();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(await screen.findByRole('tab', { name: /Appearance/ }));
    const textSize = screen.getByRole('radiogroup', { name: 'Text size' });
    await user.click(within(textSize).getByRole('radio', { name: 'Large' }));
    expect(await within(screen.getByRole('main')).findByRole('alert')).toHaveTextContent(saveError);
    expect(settingsToast()).not.toHaveTextContent(saveError);

    await user.click(screen.getByRole('button', { name: 'Home' }));
    expect(settingsToast()).not.toHaveTextContent(saveError);
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(within(screen.getByRole('main')).getByRole('alert')).toHaveTextContent(saveError);
  });

  it('still toasts a settings save failure on Home', async () => {
    const user = await openAppWithFailingSettingsSave();
    const style = screen.getByRole('radiogroup', { name: 'Current writing style' });
    await user.click(within(style).getByRole('radio', { name: 'Casual' }));
    await waitFor(() => expect(settingsToast()).toHaveTextContent(saveError));
  });

  it('keeps the unsupported preferences error visible in Settings after the toast expires', async () => {
    vi.useFakeTimers();
    try {
      const io = createMemorySettingsIo(JSON.stringify({ settings: {}, version: 99 }));
      await act(async () => {
        render(<AppProvider settingsPersistence={{ enabled: true, store: createSettingsStore(io) }}><App /></AppProvider>);
      });
      fireEvent.click(screen.getByRole('button', { name: 'Set up later' }));
      const message = /Unsupported settings file version: 99/;
      const toast = screen.getByText(message);
      act(() => vi.advanceTimersByTime(4_001));
      expect(toast).not.toHaveTextContent(message);
      fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      expect(within(screen.getByRole('main')).getByRole('alert')).toHaveTextContent(message);
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses defaults + toast on corrupt settings without wiping history IO', async () => {
    const historyIo = createMemoryHistoryIo(
      JSON.stringify({
        records: [{
          createdAt: 1_800_000_000_000,
          durationSeconds: 1,
          id: 'keep-me',
          model: null,
          recoveryExpiresAt: null,
          status: 'copied',
          style: 'formal',
          text: 'must survive',
        }],
        version: 1,
      }),
    );
    const settingsIo = createMemorySettingsIo('{corrupt');
    const user = userEvent.setup();
    render(
      <AppProvider
        clock={() => 1_800_000_000_000}
        historyPersistence={{
          enabled: true,
          store: createHistoryStore(historyIo),
        }}
        settingsPersistence={{
          enabled: true,
          store: createSettingsStore(settingsIo),
        }}
      >
        <App />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/couldn't be read and were reset to defaults\. Your original file is saved at memory-backup-1/i))
        .toBeInTheDocument();
    });
    // BUS-42: corrupt bytes are backed up, then replaced with v1 defaults.
    expect(settingsIo.backups()).toEqual(['{corrupt']);
    expect(JSON.parse(settingsIo.snapshot()!)).toMatchObject({ version: 2 });
    // History file still holds its original payload.
    expect(historyIo.snapshot()).toContain('keep-me');

    await user.click(screen.getByRole('button', { name: 'Set up later' }));
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(await screen.findByRole('tab', { name: /^Transcripts/ }));
    const retention = await screen.findByRole('radiogroup', { name: 'Transcript retention' });
    expect(within(retention).getByRole('radio', { name: '30 days' })).toHaveAttribute('aria-checked', 'true');
  });
});
