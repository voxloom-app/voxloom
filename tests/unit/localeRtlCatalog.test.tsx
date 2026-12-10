import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { AppearanceTab } from '../../src/features/settings/AppearanceTab';
import { t, uiError } from '../../src/i18n';
import { getLanguageChoice, getLocale, setLanguage, supportedLocales } from '../../src/i18n/locale';
import { ar } from '../../src/i18n/locales/ar';
import { paArab } from '../../src/i18n/locales/pa-Arab';
import { ur } from '../../src/i18n/locales/ur';
import { comboKeys } from '../../src/components/KeyCombo';
import { createDictionaryStore, createMemoryDictionaryIo } from '../../src/services/dictionary';
import { createHistoryStore, createMemoryHistoryIo } from '../../src/services/history';
import { createMemorySettingsIo, createSettingsStore } from '../../src/services/settings';

const locales = ['ar', 'ur', 'pa-Arab'] as const;
const catalogs = { ar, ur, 'pa-Arab': paArab };
afterEach(() => setLanguage('en'));
it.each(locales)('%s forward cues point in the RTL reading direction', locale => {
  const entries = Object.entries(catalogs[locale]);
  expect.soft(entries.filter(([, value]) => value.includes('→')), `${locale}: no backward forward cues`).toEqual([]);
  const forwardEntries = entries.filter(([key]) => key.includes('→'));
  expect(forwardEntries.length).toBeGreaterThan(0);
  expect.soft(forwardEntries.filter(([, value]) => !value.includes('←')), `${locale}: source forward arrows must translate leftward`).toEqual([]);
  setLanguage(locale);
  for (const [key, value] of forwardEntries) expect(t(key)).toBe(value);
});
function Identity() {
  const { state } = useApp();
  const { uiLanguage: _language, ...opaque } = state.settings;
  void _language;
  return <output data-testid="opaque-settings">{JSON.stringify(opaque)}</output>;
}
it.each(locales)('%s dispatches its actual catalog and isolates own values without interpreting opaque braces', locale => {
  setLanguage(locale);
  for (const key of ['Settings', 'App language', 'Transcribing', 'Set up Voxloom']) expect(t(key)).not.toBe(key);
  const opaque = 'Home — {constructor} {word} $& Whisper large-v3-turbo';
  const frame = t('Already in your dictionary: {word}');
  expect(t('Already in your dictionary: {word}', { word: opaque })).toBe(frame.replace('{word}', () => `\u2068${opaque}\u2069`));
  expect(uiError(opaque)).toBe(t('Technical detail: {detail}', { detail: opaque }));
  for (const key of ['constructor', 'toString', '__proto__']) {
    expect(t(key)).toBe(key);
    expect(t(`{${key}}`, Object.create({ [key]: 'inherited' }))).toBe(`{${key}}`);
    expect(t(`{${key}}`, { [key]: opaque })).toBe(`\u2068${opaque}\u2069`);
  }
});
it.each(locales)('%s changes only interface presentation through the actual focused picker', locale => {
  setLanguage('en');
  const { container } = render(<AppProvider
    dictionaryPersistence={{ enabled: false, store: createDictionaryStore(createMemoryDictionaryIo()) }}
    historyPersistence={{ enabled: false, store: createHistoryStore(createMemoryHistoryIo()) }}
    settingsPersistence={{ enabled: false, store: createSettingsStore(createMemorySettingsIo()) }}
  ><AppearanceTab /><Identity /></AppProvider>);
  const before = screen.getByTestId('opaque-settings').textContent;
  const tokens = comboKeys('Ctrl + Shift + Space');
  const picker = container.querySelector<HTMLSelectElement>('#settings-ui-language')!;
  expect(Array.from(picker.options).map(option => option.value)).toEqual(['system', ...supportedLocales]);
  picker.focus();
  fireEvent.change(picker, { target: { value: locale } });
  expect(picker).toHaveFocus();
  expect(picker).toHaveValue(locale);
  expect(getLanguageChoice()).toBe(locale);
  expect(getLocale()).toBe(locale);
  expect(document.documentElement.dir).toBe('rtl');
  expect(screen.getByTestId('opaque-settings').textContent).toBe(before);
  expect(comboKeys('Ctrl + Shift + Space')).toEqual(tokens);
  act(() => setLanguage('en'));
  expect(document.documentElement.dir).toBe('ltr');
});
