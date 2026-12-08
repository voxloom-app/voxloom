import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { KeyCombo, comboKeys, comboLabel } from '../../src/components/KeyCombo';
import { initialSettings } from '../../src/domain/fixtures';
import { AppearanceTab } from '../../src/features/settings/AppearanceTab';
import { PracticeStep } from '../../src/features/onboarding/PracticeStep';
import { formatTime } from '../../src/features/history/HistoryRow';
import { t, uiError } from '../../src/i18n';
import { bytes, dateTime, duration, number, percent, secondsLabel } from '../../src/i18n/format';
import { getLanguageChoice, getLocale, setLanguage, supportedLocales } from '../../src/i18n/locale';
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
  ['id', 'Bahasa Indonesia', 'Pengaturan…', 'id-Latn-ID-u-hc-h23-nu-latn'],
  ['hi', 'हिन्दी', 'सेटिंग्स…', 'hi-Deva-IN-u-hc-h23-nu-deva'],
  ['bn', 'বাংলা', 'সেটিংস…', 'bn-Beng-BD-u-hc-h23-nu-beng'],
  ['pa-Guru', 'ਪੰਜਾਬੀ (ਗੁਰਮੁਖੀ)', 'ਸੈਟਿੰਗਾਂ…', 'pa-Guru-PK-u-hc-h23-nu-guru'],
] as const;

afterEach(() => { transport.listeners.clear(); vi.restoreAllMocks(); setLanguage('en'); });

const opaqueSettings = (settings: typeof initialSettings) => Object.fromEntries(Object.entries(settings).filter(([key]) => key !== 'uiLanguage'));
function SettingsIdentity() {
  const { state } = useApp();
  return <output data-testid="settings-identity">{JSON.stringify(opaqueSettings(state.settings))}</output>;
}

describe('batch 5 actual translator and renderer join (run only after catalogs stabilize)', () => {
  it.each(locales)('dispatches %s without translating or recursively interpreting opaque data', (locale, _name, settings) => {
    setLanguage(locale);
    expect(t('Settings…')).toBe(settings);
    for (const key of ['App language', 'Copy', 'Transcribing', 'Set up Voxloom']) expect(t(key)).not.toBe(key);
    const word = 'Home — {constructor} {word} $& Whisper large-v3-turbo';
    const template = t('Already in your dictionary: {word}');
    expect(template).not.toBe('Already in your dictionary: {word}');
    expect(t('Already in your dictionary: {word}', { word })).toBe(template.replace('{word}', () => word));
    expect(uiError(word)).toBe(t('Technical detail: {detail}', { detail: word }));
    for (const key of ['constructor', 'toString', '__proto__']) {
      expect(t(key)).toBe(key);
      expect(t(`{${key}}`)).toBe(`{${key}}`);
      expect(t(`{${key}}`, Object.create({ [key]: 'inherited' }))).toBe(`{${key}}`);
      expect(t(`{${key}}`, { [key]: word })).toBe(word);
    }
    setLanguage('en');
    expect(t('Already in your dictionary: {word}', { word })).toBe(`Already in your dictionary: ${word}`);
  });

  it.each(locales)('switches %s through the actual picker without touching any other setting', (locale, name) => {
    setLanguage('en');
    const { container } = render(<AppProvider
      dictionaryPersistence={{ enabled: false, store: createDictionaryStore(createMemoryDictionaryIo()) }}
      historyPersistence={{ enabled: false, store: createHistoryStore(createMemoryHistoryIo()) }}
      settingsPersistence={{ enabled: false, store: createSettingsStore(createMemorySettingsIo()) }}
    ><AppearanceTab /><SettingsIdentity /></AppProvider>);
    const identity = JSON.stringify(opaqueSettings(initialSettings));
    expect(screen.getByTestId('settings-identity').textContent).toBe(identity);
    const picker = container.querySelector<HTMLSelectElement>('#settings-ui-language')!;
    expect(Array.from(picker.options).map(option => option.value)).toEqual(['system', ...supportedLocales]);
    expect(screen.getByRole('option', { name })).toHaveValue(locale);
    expect(screen.getByRole('option', { name })).toHaveAttribute('lang', locale);
    picker.focus();
    fireEvent.change(picker, { target: { value: locale } });
    expect(getLocale()).toBe(locale);
    expect(picker).toHaveFocus();
    expect(picker).toHaveValue(locale);
    expect(screen.getByTestId('settings-identity').textContent).toBe(identity);
    expect(screen.getByRole('combobox', { name: t('App language') })).toBe(picker);
  });

  it.each(locales)('retains matching %s numeric/date/unit extensions through actual formatters', (locale, _name, _settings, tag) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([tag]);
    setLanguage(locale);
    const at = new Date(2026, 11, 8, 13, 5).getTime();
    expect(formatTime(at)).toBe(new Intl.DateTimeFormat(tag, { hour: 'numeric', minute: '2-digit' }).format(at));
    expect(dateTime(at, { dateStyle: 'short' })).toBe(new Intl.DateTimeFormat(tag, { dateStyle: 'short' }).format(at));
    expect(number(1234567.5)).toBe(new Intl.NumberFormat(tag).format(1234567.5));
    expect(percent(0.42)).toBe(new Intl.NumberFormat(tag, { style: 'percent', maximumFractionDigits: 0 }).format(0.42));
    expect(bytes(1234567890)).toBe(`${new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(1.23456789)} GB`);
    expect(secondsLabel(2)).toBe(new Intl.NumberFormat(tag, { style: 'unit', unit: 'second', unitDisplay: 'short' }).format(2));
    const unit = (value: number, unit: string) => new Intl.NumberFormat(tag, { style: 'unit', unit, unitDisplay: 'short' }).format(value).replace(/[\u00a0\u202f]/g, ' ');
    expect(duration(62)).toBe(`${unit(1, 'minute')} ${unit(2, 'second')}`);
  });

  it('localizes key vocabulary while preserving canonical tokens and mounted caps', () => {
    const { container } = render(<><KeyCombo combo="AltRight" /><KeyCombo combo="Ctrl + Shift + Space" /></>);
    const caps = Array.from(container.querySelectorAll('kbd'));
    const tokens = comboKeys('Ctrl + Shift + Space');
    for (const [locale] of locales) {
      act(() => setLanguage(locale));
      expect(Array.from(container.querySelectorAll('kbd'))).toEqual(caps);
      expect(caps.map(cap => cap.textContent)).toEqual([`⌥ ${t('(right)')}`, '⌃', '⇧', t('Space')]);
      expect(t('(right)')).not.toBe('(right)');
      expect(t('Space')).not.toBe('Space');
      expect(comboKeys('Ctrl + Shift + Space')).toEqual(tokens);
      expect(comboLabel('Ctrl + Shift + Space')).toBe(tokens.join(''));
      const opaque = 'Right Option {word} $&';
      expect(t('Already in your dictionary: {word}', { word: opaque })).toContain(opaque);
    }
  });

  it.each(locales.flatMap(([locale]) => (['hold', 'tap'] as const).map(mode => [locale, mode] as const)))('keeps English-only speech practice examples intact under %s/%s UI translation', (locale, mode) => {
    setLanguage(locale);
    render(<PracticeStep heading={createRef<HTMLHeadingElement>()} field={createRef<HTMLTextAreaElement>()}
      mode={mode} holdDone={false} tapDone={false} ready look="idle" status="Ready" busy={false}
      attempted={false} shortcut="Ctrl + Shift + Space" onRetry={() => {}} onCheck={() => {}} />);
    const note = screen.getByRole('textbox', { name: t('Practice dictation field') });
    const example = mode === 'hold' ? 'My first words with Voxloom.' : 'Now I can speak hands-free.';
    expect(note).toHaveAttribute('placeholder', expect.stringContaining(example));
    expect(note).not.toHaveAttribute('placeholder', `Try: ${example}`);
  });

  it.each(locales)('replays %s producer metadata through the providerless HUD with zero native authority', async (locale, _name, _settings, tag) => {
    setLanguage(tag);
    transport.emit.mockClear();
    await createTauriOverlayApi().setWaveform('result-unverified', 'maybe-copied');
    const message = transport.emit.mock.calls.find(call => call[0] === 'overlay:waveform');
    expect(message).toEqual(['overlay:waveform', { locale, result: 'maybe-copied', waveform: 'result-unverified' }]);
    const payload = JSON.parse(JSON.stringify(message![1]));
    setLanguage('system');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    transport.invoke.mockClear();
    const { container } = render(<OverlayApp />);
    await waitFor(() => expect(transport.listeners.has('capture:event')).toBe(true));
    act(() => transport.listeners.get('overlay:waveform')!({ payload }));
    expect(getLocale()).toBe(locale);
    expect(getLanguageChoice()).toBe('system');
    expect(container.querySelector('.hud-label')).toHaveTextContent(t('Maybe inserted · copied'));
    expect(container.querySelector('.hud-capsule')).toHaveAttribute('data-waveform', 'result-unverified');
    for (const invalid of ['pa', 'pa-IN', 'pa-PK', 'pa-Arab-IN', `${tag}`, locale.toUpperCase(), { [locale]: null }, [locale], null, false, 17]) {
      act(() => transport.listeners.get('ui:locale')!({ payload: { locale: invalid } }));
      expect(getLocale()).toBe(locale);
      expect(container.querySelector('.hud-capsule')).toHaveAttribute('data-waveform', 'result-unverified');
    }
    // A valid live locale event changes only labels, never the result/phase.
    act(() => transport.listeners.get('ui:locale')!({ payload: { locale: 'hi' } }));
    expect(getLocale()).toBe('hi');
    expect(container.querySelector('.hud-label')).toHaveTextContent(t('Maybe inserted · copied'));
    expect(container.querySelector('.hud-capsule')).toHaveAttribute('data-waveform', 'result-unverified');
    expect(write).not.toHaveBeenCalled();
    expect(transport.invoke).not.toHaveBeenCalled();
  });
});
