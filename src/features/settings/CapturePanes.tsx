import { t, useT } from '../../i18n';
import { useApp } from '../../app/AppContext';
import { initialSettings } from '../../domain/fixtures';
import { SegmentedControl } from '../../components/SegmentedControl';
import { Switch } from '../../components/Switch';
import type { WritingStyle } from '../../domain/types';
import { isTauriEnv } from '../../services/capture/captureService';
import type { CleanupModelStore } from '../../services/cleanup/contracts';
import { isCleanupActive } from '../../domain/cleanup';
import { CleanupSettings } from './CleanupSettings';
import { STYLE_HELP_OFF, STYLE_HELP_ON } from './cleanupCopy';
import { cleanupShown, useCleanupModel } from './useCleanupModel';
import { MicrophoneRows } from './MicrophoneRows';
import { ModelsTab } from './ModelsTab';
import { ShortcutRecorder } from './ShortcutRecorder';
import { HELP as SHORTCUT_HELP } from './shortcutCopy';

/*
 * The panes for the stops a dictation passes (ui-iter-13), split from the old
 * Capture tabs (S1–S11). Browser-only rows stay gated per CHECKLIST
 * § Hidden in the native app.
 */

const styles: { value: WritingStyle; label: string }[] = [
  { value: 'formal', label: 'Formal' },
  { value: 'casual', label: 'Casual' },
  { value: 'very-casual', label: 'Very Casual' },
];

/** Shortcut: the recorder, guided setup, and whether Voxloom is there at login. */
export function ShortcutPane({ onSetup }: { onSetup: (opener: HTMLElement) => void }) {
  useT();
  const { settings, state } = useApp();
  const isNative = isTauriEnv();
  const update = settings.update;
  return (
    <div className="settings-rows">
      <div className="shortcut-station" data-path-stop="shortcut">
        <span className="sr-only" id="settings-shortcut-label">{t('Shortcut')}</span>
        <ShortcutRecorder
          defaultValue={initialSettings.shortcut}
          labelId="settings-shortcut-label"
          onChange={(value) => update({ key: 'shortcut', value })}
          value={state.settings.shortcut}
        />
        <button aria-label={t('Set up shortcuts')} className="btn" onClick={(event) => onSetup(event.currentTarget)} type="button">{t('Set up shortcuts…')}</button>
        <small className="shortcut-station__help" id="settings-shortcut-help">{t(SHORTCUT_HELP)}</small>
      </div>
      <div className="frow">
        <span className="frow__label">
          <span>{isNative ? t('Start at login') : t('Start at login · simulated')}</span>
          {isNative && <span className="tag">{t('Unavailable in desktop')}</span>}
        </span>
        <Switch
          checked={isNative ? false : state.settings.startAtLogin}
          disabled={isNative}
          hideLabel
          label={isNative ? t('Start at login · unavailable in desktop') : t('Start at login · simulated')}
          onChange={(value) => update({ key: 'startAtLogin', value })}
        />
      </div>
    </div>
  );
}

/** Microphone: the input device and a test recording. */
export function MicrophonePane() {
  useT();
  return <div className="settings-rows"><MicrophoneRows /></div>;
}

/** Speech: the local model cards, then the language that model hears. */
export function SpeechPane() {
  useT();
  const { settings, state } = useApp();
  const isNative = isTauriEnv();
  const multilingual = state.settings.transcriptionModel === 'parakeet-tdt-0.6b-v3';
  const nativeLanguage = multilingual ? 'Automatic (Multilingual)' : 'English (US)';
  return (
    <>
      <ModelsTab />
      <div className="settings-rows settings-rows--after-fieldset">
        <div className="frow">
          <span className="frow__label">
            <label htmlFor="settings-language">{t('Language')}</label>
            {isNative && <span className="tag">{multilingual ? t('Multilingual') : t('English-first')}</span>}
          </span>
          <select
            disabled={isNative}
            id="settings-language"
            onChange={(event) => settings.update({ key: 'language', value: event.target.value })}
            value={isNative ? nativeLanguage : state.settings.language}
          >
            {isNative && multilingual ? <option value="Automatic (Multilingual)">{t('Automatic (Multilingual)')}</option> : <option value="English (US)">{t('English (US)')}</option>}
            {!isNative && <option value="English (UK)">{t('English (UK)')}</option>}
          </select>
        </div>
      </div>
    </>
  );
}

/** Cleanup: the writing style it follows, the local cleanup itself, and its model. */
export function CleanupPane({ cleanupModelStore }: {
  /** Test seam: cleanup model status/download (defaults to native). */
  cleanupModelStore?: CleanupModelStore;
}) {
  useT();
  const { settings, state } = useApp();
  const isNative = isTauriEnv();
  const update = settings.update;
  const cleanupModel = useCleanupModel(isNative, cleanupModelStore);
  // Same gate as the Local cleanup block: no cleanup wording while it's hidden.
  const cleanupActive = isCleanupActive(state.settings);
  const mentionCleanup = isNative && cleanupShown(cleanupModel, cleanupActive);
  // BUS-229: the picker stays live here so the preference can be set ahead.
  const styleHelp = cleanupActive ? STYLE_HELP_ON : STYLE_HELP_OFF;
  return (
    <div className="settings-rows">
      <div className="frow" data-path-stop="style">
        <span className="frow__label">
          <span>{t('Writing style')}</span>
          {mentionCleanup && <small className="frow__help">{t(styleHelp)}</small>}
        </span>
        <SegmentedControl
          label={mentionCleanup ? (cleanupActive ? t('Style preference · used by local cleanup')
            : t('Style preference · applies only when local cleanup is on'))
            : isNative ? t('Style preference') : t('Current style')}
          onChange={(value) => update({ key: 'style', value })}
          options={styles.map(option => ({ ...option, label: t(option.label) }))}
          size="sm"
          value={state.settings.style}
        />
      </div>
      <CleanupSettings isNative={isNative} model={cleanupModel} />
      {!isNative && (
        <div className="frow">
          <span className="frow__label">
            <label htmlFor="settings-language-model">{t('Language-processing model')}</label>
          </span>
          <select
            id="settings-language-model"
            onChange={(event) => update({ key: 'languageModel', value: event.target.value })}
            value={state.settings.languageModel}
          >
            <option value="Alder Text Small · local">{t('Alder Text Small · local')}</option>
            <option value="Alder Text Medium · unavailable">{t('Alder Text Medium · unavailable')}</option>
          </select>
        </div>
      )}
    </div>
  );
}
