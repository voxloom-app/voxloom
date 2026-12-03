import { t, useT } from '../../i18n';
import { useEffect, useRef } from 'react';
import { useApp } from '../../app/AppContext';
import { isTauriEnv } from '../../services/capture/captureService';
import { SYSTEM_DEFAULT_DEVICE_ID } from '../../services/capture/types';
import { useCaptureState } from '../../services/capture/useCaptureState';

/** Microphone select + Refresh (S3/S4) and Microphone test (S5). Logic unchanged from the old Settings. */
export function MicrophoneRows() {
  useT();
  const { settings, state } = useApp();
  const selectedLabelRef = useRef<{ id: string; label: string } | null>(null);
  const {
    captureReady, captureState, deviceListError, devices, devicesListed = true, devicesLoading,
    permissionStatus, prepareDeviceChange, refreshDevices, requestMicPermission, runMicTest, stopMicTest,
  } = useCaptureState({ adoptActive: false }); // Leaving this pane must never cancel a product dictation.

  const isNative = isTauriEnv();
  const micAuthorized = permissionStatus === 'authorized';
  const micTesting = captureState.kind === 'test-running';
  const micSwitching = captureState.kind === 'switching-device';
  const micError = captureState.kind === 'error' ? captureState.message : null;
  const selectedDevice = state.settings.microphone;
  const selectedDescriptor = devices.find((device) => device.id === selectedDevice);
  useEffect(() => {
    if (selectedDescriptor) {
      selectedLabelRef.current = { id: selectedDescriptor.id, label: selectedDescriptor.label };
    }
  }, [selectedDescriptor]);
  const missingDeviceLabel = selectedLabelRef.current?.id === selectedDevice
    ? selectedLabelRef.current.label
    : t('Previously selected microphone');
  const selectionUnavailable = selectedDevice !== SYSTEM_DEFAULT_DEVICE_ID
    && (!selectedDescriptor || !selectedDescriptor.available);
  // Don't judge a saved mic until a list has loaded, and don't claim it's
  // missing when the list failed. Missing or unplugged: dictation quietly
  // uses System default. The saved choice is kept so it is used once back.
  const listReady = devicesListed && !deviceListError;
  const awaitingList = !devicesListed && !deviceListError;

  async function handleDeviceChange(deviceId: string) {
    if (deviceId === selectedDevice) return;
    if (await prepareDeviceChange()) settings.update({ key: 'microphone', value: deviceId });
  }

  function handleTestMic() {
    if (micTesting) stopMicTest();
    else void runMicTest(selectedDevice !== SYSTEM_DEFAULT_DEVICE_ID ? selectedDevice : undefined);
  }

  const testStatus = !isNative ? 'Native microphone capture is unavailable here'
    : !micAuthorized
      ? permissionStatus === 'denied' ? 'Permission denied — enable in System Settings' : 'Permission required'
      : micSwitching ? 'Waiting for microphone to stop…'
        : awaitingList ? 'Checking microphones…'
          : listReady && selectionUnavailable ? 'Using System default'
            : captureState.kind === 'test-complete'
              ? captureState.metadata.detected_activity ? 'Audio activity detected' : 'No audio activity detected'
              : micTesting ? 'Listening\u2026 (10 s auto-stop)' : 'Ready';

  return (
    <>
      <div className="frow" data-path-stop="microphone">
        <span className="frow__label">
          <label htmlFor="settings-microphone">{t('Microphone')}</label>
          {listReady && selectionUnavailable && (
            <small className="frow__help" id="settings-microphone-help">{t('Not connected. Dictation uses System default until it’s back.')}</small>
          )}
        </span>
        <span className="frow__control">
          <select
            aria-describedby={listReady && selectionUnavailable ? 'settings-microphone-help' : undefined}
            disabled={!isNative || !captureReady || micSwitching}
            id="settings-microphone"
            onChange={(event) => { void handleDeviceChange(event.target.value); }}
            onFocus={() => { void refreshDevices(); }}
            value={state.settings.microphone}
          >
            <option value={SYSTEM_DEFAULT_DEVICE_ID}>{t('System default')}</option>
            {selectionUnavailable && !selectedDescriptor && (
              <option disabled value={selectedDevice}>{missingDeviceLabel}{t(' (unavailable)')}</option>
            )}
            {devices.map((device) => (
              <option disabled={!device.available} key={device.id} value={device.id}>
                {device.label}{device.available ? '' : t(' (unavailable)')}
              </option>
            ))}
          </select>
          <button
            className="btn"
            disabled={!isNative || !captureReady || devicesLoading || micSwitching}
            onClick={() => { void refreshDevices(); }}
            type="button"
          >
            {devicesLoading ? t('Refreshing…') : t('Refresh microphones')}
          </button>
        </span>
      </div>
      {deviceListError && <div className="banner banner--error" role="alert">{t(deviceListError)}</div>}
      <div className="frow">
        <span className="frow__label">
          <span>{t('Microphone test')}</span>
          <small className="frow__help">{t('Stops automatically after 10 seconds.')}</small>
        </span>
        <span className="frow__control">
          <span className="fine" role="status">{t(testStatus)}</span>
          {!isNative ? (
            <button className="btn" disabled type="button">{t('Unavailable')}</button>
          ) : !micAuthorized ? (
            <button className="btn" onClick={requestMicPermission} type="button">{t('Enable Microphone')}</button>
          ) : (
            <button
              className="btn"
              disabled={!captureReady || micSwitching || selectionUnavailable}
              onClick={handleTestMic}
              type="button"
            >
              {micTesting ? t('Stop test') : t('Test Microphone')}
            </button>
          )}
        </span>
      </div>
      {micError && <p className="form-error" role="alert">{t(micError)}</p>}
    </>
  );
}
