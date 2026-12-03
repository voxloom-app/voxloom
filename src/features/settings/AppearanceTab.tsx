import { useApp } from '../../app/AppContext';
import { useT } from '../../i18n';
import { languageNames, resolveLocale, supportedLocales } from '../../i18n/locale';
import { SegmentedControl } from '../../components/SegmentedControl';
import { HudPreview } from '../../components/HudPreview';
import type { Appearance, TextSize } from '../../domain/types';

const appearances: { label: string; value: Appearance }[] = [
  { label: 'Follow system', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

const textSizeOptions: { label: string; value: TextSize }[] = [
  { label: 'Small', value: 'small' },
  { label: 'Default', value: 'default' },
  { label: 'Large', value: 'large' },
];

/** Appearance pane (A1): theme swatch cards, Text size (BUS-41) and the recording indicator. */
export function AppearanceTab() {
  const { settings, state } = useApp();
  const t = useT();
  return (
    <>
    <fieldset className="appearance-options">
      <legend>{t('Theme')}</legend>
      {appearances.map(({ label, value }) => (
        <label className="appearance-option" key={value}>
          <input
            checked={state.settings.appearance === value}
            name="appearance"
            onChange={() => settings.update({ key: 'appearance', value })}
            type="radio"
            value={value}
          />
          <span>{t(label)}</span>
          <span aria-hidden="true" className="appearance-swatch" data-preview={value}><i /><i /></span>
        </label>
      ))}
    </fieldset>
    <div className="settings-rows settings-rows--after-fieldset">
      <div className="frow">
        <span className="frow__label">
          <label htmlFor="settings-ui-language">{t('App language')}</label>
          <small className="frow__help" id="settings-ui-language-help">{t('Changes Voxloom’s text. Dictation language is set under Speech.')}</small>
        </span>
        <select id="settings-ui-language" aria-describedby="settings-ui-language-help"
          value={state.settings.uiLanguage}
          onChange={event => settings.update({ key: 'uiLanguage', value: event.target.value })}>
          <option value="system">{t('System ({language})', { language: languageNames[resolveLocale('system')] })}</option>
          {supportedLocales.map(locale => <option key={locale} value={locale} lang={locale}>{languageNames[locale]}</option>)}
          {state.settings.uiLanguage !== 'system' && !supportedLocales.includes(state.settings.uiLanguage as typeof supportedLocales[number]) &&
            <option value={state.settings.uiLanguage}>{state.settings.uiLanguage}</option>}
        </select>
      </div>
      <div className="frow">
        <span className="frow__label">
          <label id="settings-text-size-label">{t('Text size')}</label>
          <small className="frow__help" id="settings-text-size-help">{t('Doesn\'t change the recording indicator.')}</small>
        </span>
        <SegmentedControl
          describedBy="settings-text-size-help"
          label={t('Text size')}
          labelledBy="settings-text-size-label"
          onChange={(value) => settings.update({ key: 'textSize', value })}
          options={textSizeOptions.map(option => ({ ...option, label: t(option.label) }))}
          size="sm"
          value={state.settings.textSize}
        />
      </div>
      <div className="frow">
        <span className="frow__label">
          <span>{t('Recording indicator')}</span>
          <small className="frow__help">{t('Fixed bottom-center while listening or transcribing.')}</small>
        </span>
        <HudPreview />
      </div>
    </div>
    </>
  );
}
