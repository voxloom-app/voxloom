import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { AppearanceTab } from '../../src/features/settings/AppearanceTab';
import { formatTime } from '../../src/features/history/HistoryRow';
import { t, uiError } from '../../src/i18n';
import { dateTime, number } from '../../src/i18n/format';
import { getLanguageChoice, getLocale, setLanguage } from '../../src/i18n/locale';
import { OverlayApp } from '../../src/overlay/OverlayApp';
import { createTauriOverlayApi } from '../../src/services/shortcut/overlayWindowApi';
import { createDictionaryStore, createMemoryDictionaryIo } from '../../src/services/dictionary';
import { createHistoryStore, createMemoryHistoryIo } from '../../src/services/history';
import { createMemorySettingsIo, createSettingsStore } from '../../src/services/settings';

const transport = vi.hoisted(() => ({
  emit: vi.fn().mockResolvedValue(undefined),
  invoke: vi.fn().mockResolvedValue('applied'),
  listeners: new Map<string, (event: { payload: unknown }) => void>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: transport.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: transport.emit,
  listen: vi.fn(async (name: string, handler: (event: { payload: unknown }) => void) => {
    transport.listeners.set(name, handler);
    return () => { transport.listeners.delete(name); };
  }),
}));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ getCurrentWebviewWindow: () => ({ label: 'main' }) }));

const locales = [
  ['pl', 'Polski', 'Ustawienia…', 'pl-Latn-PL'],
  ['nl', 'Nederlands', 'Instellingen…', 'nl-Latn-BE'],
  ['uk', 'Українська', 'Налаштування…', 'uk-Cyrl-UA'],
  ['ru', 'Русский', 'Настройки…', 'ru-Cyrl-KZ'],
] as const;

afterEach(() => { transport.listeners.clear(); vi.restoreAllMocks(); setLanguage('en'); });

function SpeechIdentity() {
  const { state } = useApp();
  return <output data-testid="speech-identity">{JSON.stringify({ language: state.settings.language, model: state.settings.transcriptionModel, cleanup: state.settings.cleanupModelId, cleanupOptIn: state.settings.cleanupOptIn, shortcut: state.settings.shortcut })}</output>;
}

describe('four-language real catalog join', () => {
  it.each(locales)('dispatches %s through the actual translator without changing opaque values', (locale, _name, settings) => {
    setLanguage(locale);
    expect(t('Settings…')).toBe(settings);
    expect(t('App language')).not.toBe('App language');
    expect(t('Copy')).not.toBe('Copy');
    const word = 'Home — {constructor} {word} $& Whisper large-v3-turbo';
    const template = t('Already in your dictionary: {word}');
    expect(template).not.toBe('Already in your dictionary: {word}');
    expect(t('Already in your dictionary: {word}', { word })).toBe(template.replace('{word}', () => word));
    for (const inherited of ['constructor', 'toString', '__proto__']) expect(t(inherited)).toBe(inherited);
    expect(uiError(word)).toBe(t('Technical detail: {detail}', { detail: word }));
    setLanguage('en');
    expect(t('Already in your dictionary: {word}', { word })).toBe(`Already in your dictionary: ${word}`);
  });

  it.each(locales)('shows the exact %s choice and keeps speech/model/shortcut state unchanged', (locale, name) => {
    setLanguage('en');
    const { container } = render(<AppProvider
      dictionaryPersistence={{ enabled: false, store: createDictionaryStore(createMemoryDictionaryIo()) }}
      historyPersistence={{ enabled: false, store: createHistoryStore(createMemoryHistoryIo()) }}
      settingsPersistence={{ enabled: false, store: createSettingsStore(createMemorySettingsIo()) }}
    ><AppearanceTab /><SpeechIdentity /></AppProvider>);
    const before = screen.getByTestId('speech-identity').textContent;
    const picker = container.querySelector<HTMLSelectElement>('#settings-ui-language')!;
    expect(Array.from(picker.options).map(option => option.value)).toEqual(['system', 'en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab']);
    expect(screen.getByRole('option', { name })).toHaveValue(locale);
    expect(screen.getByRole('option', { name })).toHaveAttribute('lang', locale);
    picker.focus();
    fireEvent.change(picker, { target: { value: locale } });
    expect(getLocale()).toBe(locale);
    expect(picker).toHaveFocus();
    expect(picker).toHaveValue(locale);
    expect(screen.getByTestId('speech-identity').textContent).toBe(before);
    expect(screen.getByRole('combobox', { name: t('App language') })).toBe(picker);
  });

  it.each(locales)('retains %s region/extensions through actual time/date/number formatting', (locale, _name, _settings, tag) => {
    const extended = `${tag}-u-hc-h23-nu-latn`;
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([extended]);
    setLanguage(locale);
    const at = new Date(2026, 11, 3, 13, 5).getTime();
    expect(formatTime(at)).toBe(new Intl.DateTimeFormat(extended, { hour: 'numeric', minute: '2-digit' }).format(at));
    expect(dateTime(at, { dateStyle: 'short' })).toBe(new Intl.DateTimeFormat(extended, { dateStyle: 'short' }).format(at));
    expect(number(1234.5)).toBe(new Intl.NumberFormat(extended).format(1234.5));
  });

  it.each(locales)('replays the real %s overlay producer into the providerless consumer', async (locale, _name, _settings, tag) => {
    setLanguage(tag);
    transport.emit.mockClear();
    await createTauriOverlayApi().setWaveform('result-unverified', 'maybe-copied');
    const message = transport.emit.mock.calls.find(call => call[0] === 'overlay:waveform');
    expect(message).toEqual(['overlay:waveform', { locale, result: 'maybe-copied', waveform: 'result-unverified' }]);
    const payload = JSON.parse(JSON.stringify(message![1]));
    setLanguage('system');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const { container } = render(<OverlayApp />);
    await waitFor(() => expect(transport.listeners.has('capture:event')).toBe(true));
    act(() => transport.listeners.get('overlay:waveform')!({ payload }));
    expect(getLocale()).toBe(locale);
    expect(getLanguageChoice()).toBe('system');
    expect(container.querySelector('.hud-label')).toHaveTextContent(t('Maybe inserted · copied'));
    expect(container.querySelector('.hud-capsule')).toHaveAttribute('data-waveform', 'result-unverified');
    for (const invalid of ['sv', 'pl_PL', `${locale}-XX`, `${tag}-u-nu-latn`, { [locale]: null }, [locale], null, false, 17]) {
      act(() => transport.listeners.get('ui:locale')!({ payload: { locale: invalid } }));
      expect(getLocale()).toBe(locale);
      expect(container.querySelector('.hud-capsule')).toHaveAttribute('data-waveform', 'result-unverified');
    }
    expect(write).not.toHaveBeenCalled();
  });
});
