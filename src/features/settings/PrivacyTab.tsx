import { t, useT } from '../../i18n';
import { Icon } from '../../components/Icon';
import { useApp } from '../../app/AppContext';
import { SegmentedControl } from '../../components/SegmentedControl';
import { audioRetentions, parseChoice } from '../../domain/settings';
import type { Settings } from '../../domain/types';
import { isTauriEnv } from '../../services/capture/captureService';
import { ThirdPartyNotices } from './ThirdPartyNotices';
import { UpdateSettings } from '../updates/UpdateInterface';

const transcriptOptions: { value: Settings['transcriptRetention']; label: string }[] = [
  { value: '30-days', label: '30 days' },
  { value: 'forever', label: 'Until deleted' },
  { value: 'off', label: 'Off' },
];

/** Transcripts & privacy pane (R1–R3, E1): retention, recovery and licenses. */
export function PrivacyTab({ transcriptRetentionEditable = true }: { transcriptRetentionEditable?: boolean }) {
  useT();
  const { settings, state } = useApp();
  const isNative = isTauriEnv();
  const recovery: [string, string][] = [
    ['Microphone denied', 'Enable in System Settings › Privacy & Security › Microphone.'],
    ['Shortcut collision', 'Choose another combo; your prior binding is kept.'],
    ['Model unavailable', 'Download a speech-to-text model in Speech.'],
    ['No audio activity detected', 'No transcript is created.'],
    ['Insertion failed', 'The clipboard result is reported truthfully.'],
    ['Transcription failed', isNative
      ? 'No audio retry is available; copy any surviving transcript.'
      : 'Temporary recovery buffers expire.'],
  ];

  return (
    <>
      <div className="settings-rows">
        <div className="frow" data-path-stop="transcripts">
          <span className="frow__label">
            <span id="transcript-retention-label">{t('Transcript retention')}</span>
            <small className="frow__help" id="transcript-retention-help">
              {transcriptRetentionEditable
                ? t('Off keeps no transcripts. Home still shows the last one for manual recovery.')
                : t('Change this in the main Voxloom window. This window can\'t apply it to your saved transcripts.')}
            </small>
          </span>
          {transcriptRetentionEditable ? (
            <SegmentedControl
              describedBy="transcript-retention-help"
              label={t('Transcript retention')}
              labelledBy="transcript-retention-label"
              onChange={(value) => settings.update({ key: 'transcriptRetention', value })}
              options={transcriptOptions.map(option => ({ ...option, label: t(option.label) }))}
              size="sm"
              value={state.settings.transcriptRetention}
            />
          ) : (
            // Read-only here: the current value as plain text, not a greyed control.
            <span className="frow__value" id="transcript-retention-value">
              {t(transcriptOptions.find(({ value }) => value === state.settings.transcriptRetention)?.label ?? '')}
            </span>
          )}
        </div>
        <div className="frow">
          <span className="frow__label">
            <label htmlFor="audio-retention">{t('Audio retention')}</label>
            {isNative && <span className="tag">{t('No saved audio in desktop')}</span>}
          </span>
          <select
            disabled={isNative}
            id="audio-retention"
            onChange={(event) => settings.update({
              key: 'audioRetention',
              value: parseChoice(event.target.value, audioRetentions),
            })}
            value={isNative ? 'off' : state.settings.audioRetention}
          >
            <option value="off">{t('Off · recommended')}</option>
            <option value="24-hours">{t('24 hours')}</option>
            <option value="7-days">{t('7 days')}</option>
          </select>
        </div>
      </div>
      <UpdateSettings />
      <div className="callout">
        <Icon name="check" size={18} />
        <div>
        <b>{t('Stays on this Mac')}</b>
        <p>{t('Audio is captured locally and not stored. No audio or transcript is sent to a remote service. Models download only when you ask. The global shortcut registers, or reverts to the last working one if there’s a conflict (register-or-revert).')}</p>
        </div>
      </div>
      <h3 className="settings-subhead">{t('If something goes wrong')}</h3>
      <div className="recovery-grid">
        {recovery.map(([title, body]) => (
          <div className="recovery-item" key={title}>
            <Icon name="warn" size={16} />
            <p><b>{t(title)}</b><span>{t(body)}</span></p>
          </div>
        ))}
      </div>
      <h3 className="settings-subhead">{t('Licenses')}</h3>
      <ThirdPartyNotices />
    </>
  );
}
