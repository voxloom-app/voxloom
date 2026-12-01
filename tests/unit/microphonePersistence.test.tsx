import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../../src/app/AppContext';
import { initialSettings } from '../../src/domain/fixtures';
import { MicrophoneRows } from '../../src/features/settings/MicrophoneRows';
import { createMemorySettingsIo, createSettingsStore, serializeSettingsFile } from '../../src/services/settings';

const stableId = 'input-v1:coreaudio:opaque:"uid":雪';
const capture = vi.hoisted(() => ({
  deviceListError: null as string | null,
  devices: [] as { available: boolean; id: string; label: string }[],
  devicesListed: true,
  devicesLoading: false,
  prepareDeviceChange: vi.fn<() => Promise<boolean>>(),
  refreshDevices: vi.fn(),
  runMicTest: vi.fn(),
}));
vi.mock('../../src/services/capture/captureService', () => ({ isTauriEnv: () => true }));
vi.mock('../../src/services/capture/useCaptureState', () => ({
  useCaptureState: () => ({
    captureReady: true,
    captureState: { kind: 'idle' },
    deviceListError: capture.deviceListError,
    devices: capture.devices,
    devicesListed: capture.devicesListed,
    devicesLoading: capture.devicesLoading,
    permissionStatus: 'authorized',
    prepareDeviceChange: capture.prepareDeviceChange,
    refreshDevices: capture.refreshDevices,
    requestMicPermission: vi.fn(),
    runMicTest: capture.runMicTest,
    stopMicTest: vi.fn(),
  }),
}));

function mountSaved(microphone: string) {
  const io = createMemorySettingsIo(serializeSettingsFile(
    { ...initialSettings, microphone }, true, { futureSetting: { keep: 'unchanged' } },
  ));
  const persistence = { enabled: true, store: createSettingsStore(io) };
  const view = render(<AppProvider settingsPersistence={persistence}><MicrophoneRows /></AppProvider>);
  return { ...view, io };
}

afterEach(cleanup);
beforeEach(() => {
  capture.deviceListError = null;
  capture.devices = [{ available: true, id: stableId, label: 'USB Desk Microphone' }];
  capture.devicesListed = true;
  capture.devicesLoading = false;
  capture.prepareDeviceChange.mockReset().mockResolvedValue(true);
  capture.refreshDevices.mockReset();
  capture.runMicTest.mockReset();
});

describe('saved microphone selection', () => {
  it('says an unlisted legacy selection uses System default without changing Settings automatically', async () => {
    const { io } = mountSaved('input-1');
    await waitFor(() => expect(screen.getByLabelText('Microphone')).toHaveValue('input-1'));
    expect(screen.getByRole('option', { name: 'Previously selected microphone (unavailable)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Test Microphone' })).toBeDisabled();
    expect(screen.getByLabelText('Microphone'))
      .toHaveAccessibleDescription('Not connected. Dictation uses System default until it’s back.');
    expect(screen.getByRole('status')).toHaveTextContent('Using System default');
    expect(screen.queryByText(/Selected microphone is unavailable/)).toBeNull();
    expect(capture.runMicTest).not.toHaveBeenCalled();
    expect(JSON.parse(io.snapshot()!).settings.microphone).toBe('input-1');
  });

  it('requires teardown before explicitly persisting a new stable choice and keeps unknown Settings keys', async () => {
    const user = userEvent.setup();
    let finishTeardown!: (allowed: boolean) => void;
    capture.prepareDeviceChange.mockReturnValueOnce(new Promise((resolve) => { finishTeardown = resolve; }));
    const { io } = mountSaved('input-1');
    await waitFor(() => expect(screen.getByLabelText('Microphone')).toHaveValue('input-1'));

    await user.selectOptions(screen.getByLabelText('Microphone'), stableId);
    expect(capture.prepareDeviceChange).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Microphone')).toHaveValue('input-1');
    expect(JSON.parse(io.snapshot()!).settings.microphone).toBe('input-1');
    finishTeardown(true);

    await waitFor(() => expect(JSON.parse(io.snapshot()!).settings.microphone).toBe(stableId));
    expect(JSON.parse(io.snapshot()!).settings.futureSetting).toEqual({ keep: 'unchanged' });
    expect(JSON.parse(io.snapshot()!).version).toBe(2);
    const reloaded = await createSettingsStore(io).load();
    expect(reloaded.ok && reloaded.file.settings.microphone).toBe(stableId);
    expect(screen.getByLabelText('Microphone')).not.toHaveAttribute('aria-describedby');
    await user.click(screen.getByRole('button', { name: 'Test Microphone' }));
    expect(capture.runMicTest).toHaveBeenCalledWith(stableId);
  });

  it('does not persist a replacement when teardown refuses', async () => {
    capture.prepareDeviceChange.mockResolvedValueOnce(false);
    const { io } = mountSaved('input-1');
    await waitFor(() => expect(screen.getByLabelText('Microphone')).toHaveValue('input-1'));
    await userEvent.selectOptions(screen.getByLabelText('Microphone'), stableId);
    expect(screen.getByLabelText('Microphone')).toHaveValue('input-1');
    expect(JSON.parse(io.snapshot()!).settings.microphone).toBe('input-1');
  });

  it.each([
    ['input-v1:coreaudio:uid:with:"quotes":雪', 'Desk microphone'],
    ['input-v1:wasapi:{0.0.1.00000000}.{synthetic-endpoint}', 'Windows microphone'],
  ])('renders a saved stable identity as a readable label, not its token (%s)', async (id, label) => {
    capture.devices = [{ available: true, id, label }];
    const { container } = mountSaved(id);
    await waitFor(() => expect(screen.getByLabelText('Microphone')).toHaveValue(id));
    expect(screen.getByRole('option', { name: label })).toBeEnabled();
    expect(container.textContent).not.toContain(id);
    expect(screen.getByRole('button', { name: 'Test Microphone' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Test Microphone' }));
    expect(capture.runMicTest).toHaveBeenCalledWith(id);
  });

  it('keeps a disconnected same-process tombstone readable and uses System default', async () => {
    capture.devices = [{ available: false, id: stableId, label: 'Travel microphone' }];
    const { container, io } = mountSaved(stableId);
    await waitFor(() => expect(screen.getByLabelText('Microphone')).toHaveValue(stableId));
    expect(screen.getByRole('option', { name: 'Travel microphone (unavailable)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Test Microphone' })).toBeDisabled();
    expect(screen.getByLabelText('Microphone'))
      .toHaveAccessibleDescription('Not connected. Dictation uses System default until it’s back.');
    expect(screen.getByRole('status')).toHaveTextContent('Using System default');
    expect(screen.queryByText(/Selected microphone is unavailable|Reselect a microphone/)).toBeNull();
    expect(container.textContent).not.toContain(stableId);
    expect(JSON.parse(io.snapshot()!).settings.microphone).toBe(stableId);
    expect(capture.runMicTest).not.toHaveBeenCalled();
  });

  it('does not say a saved microphone is missing before the device list loads', async () => {
    capture.devices = [];
    capture.devicesListed = false;
    capture.devicesLoading = true;
    mountSaved(stableId);
    await waitFor(() => expect(screen.getByLabelText('Microphone')).toHaveValue(stableId));
    expect(screen.getByRole('status')).toHaveTextContent('Checking microphones…');
    expect(screen.queryByText(/Not connected|Using System default/)).toBeNull();
    expect(screen.getByLabelText('Microphone')).not.toHaveAttribute('aria-describedby');
  });

  it('does not say a saved microphone is missing when the device list fails to load', async () => {
    capture.devices = [];
    capture.devicesListed = false;
    capture.deviceListError = 'Microphone capture is not available.';
    mountSaved(stableId);
    await waitFor(() => expect(screen.getByLabelText('Microphone')).toHaveValue(stableId));
    expect(screen.getByRole('alert')).toHaveTextContent('Microphone capture is not available.');
    expect(screen.queryByText(/Not connected|Using System default|Checking microphones/)).toBeNull();
    expect(screen.getByLabelText('Microphone')).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('status')).toHaveTextContent('Ready');
  });

  it('allows an explicit System default recovery without substituting a listed microphone', async () => {
    capture.devices = [];
    const { io } = mountSaved('input-v1:coreaudio:missing-private-uid');
    await waitFor(() => expect(screen.getByLabelText('Microphone')).toHaveValue('input-v1:coreaudio:missing-private-uid'));
    expect(screen.getByRole('button', { name: 'Test Microphone' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('Microphone'), 'system-default');
    await waitFor(() => expect(JSON.parse(io.snapshot()!).settings.microphone).toBe('system-default'));
    expect(screen.getByRole('button', { name: 'Test Microphone' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Test Microphone' }));
    expect(capture.runMicTest).toHaveBeenCalledWith(undefined);
  });

  it.each([1, 2])('loads a version %s saved Settings document without changing its microphone or unknown keys', async (version) => {
    const io = createMemorySettingsIo(JSON.stringify({
      onboardingComplete: true,
      settings: { ...initialSettings, futureSetting: { keep: 'unchanged' }, microphone: 'input-1' },
      version,
    }));
    const store = createSettingsStore(io);
    const loaded = await store.load();
    expect(loaded.ok).toBe(true);
    expect(loaded.file.settings.microphone).toBe('input-1');
    await store.save({ ...loaded.file.settings, style: 'casual' }, true);
    expect(JSON.parse(io.snapshot()!).settings.microphone).toBe('input-1');
    expect(JSON.parse(io.snapshot()!).settings.futureSetting).toEqual({ keep: 'unchanged' });
    expect(io.backups()).toHaveLength(version === 1 ? 1 : 0);
  });
});
