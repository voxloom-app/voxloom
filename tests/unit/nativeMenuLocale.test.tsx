import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { initialSettings } from '../../src/domain/fixtures';
import { getLanguageChoice, getLocale, LOCALE_HINT_KEY, setLanguage, supportedLocales } from '../../src/i18n/locale';
import { createDictionaryStore, createMemoryDictionaryIo } from '../../src/services/dictionary';
import { createHistoryStore, createMemoryHistoryIo } from '../../src/services/history';
import { createMemorySettingsIo, createSettingsStore } from '../../src/services/settings';
import { serializeSettingsFile, type SettingsFile } from '../../src/services/settings/format';

const bridge = vi.hoisted(() => ({
  invoke: vi.fn().mockResolvedValue('applied'),
  emit: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke, isTauri: () => true }));
vi.mock('@tauri-apps/api/event', () => ({ emit: bridge.emit, listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ getCurrentWebviewWindow: () => ({ label: 'main' }) }));

function Probe() {
  const { state } = useApp();
  return <output data-testid="preference">{state.settings.uiLanguage}</output>;
}

afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

describe('native menu locale presentation boundary', () => {
  it.each([
    ['en-GB', 'en'], ['fr-CA', 'fr'], ['es-MX', 'es'], ['de-DE', 'de'],
    ['it-CH', 'it'], ['pt-PT', 'pt-BR'], ['JA-jp', 'ja'], ['KO-kr', 'ko'],
    ['zh-Hans-TW-u-nu-latn', 'zh-Hans'], ['zh-Hant-CN', 'zh-Hant'],
    ['zh-TW', 'zh-Hant'], ['zh-Latn-TW', 'en'], ['ZH-latn-tw-u-nu-latn', 'en'], ['system', 'ko'],
  ])('sends only the resolved canonical locale for saved %s', async (choice, locale) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ko-KR', 'ja-JP']);
    setLanguage(choice);
    bridge.invoke.mockClear();
    bridge.emit.mockClear();
    render(<AppProvider
      dictionaryPersistence={{ enabled: false, store: createDictionaryStore(createMemoryDictionaryIo()) }}
      historyPersistence={{ enabled: false, store: createHistoryStore(createMemoryHistoryIo()) }}
      settingsPersistence={{ enabled: false, store: createSettingsStore(createMemorySettingsIo()) }}
    ><Probe /></AppProvider>);
    await waitFor(() => expect(bridge.invoke).toHaveBeenCalledWith('app_menu_set_locale', { locale }));
    await waitFor(() => expect(bridge.emit).toHaveBeenCalledWith('ui:locale', { locale }));
    expect(screen.getByTestId('preference')).toHaveTextContent(choice);
    expect(getLanguageChoice()).toBe(choice);
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(choice);
    expect(getLocale()).toBe(locale);
    expect(document.documentElement.lang).toBe(locale);
    for (const [command, payload] of bridge.invoke.mock.calls) {
      expect(command).toBe('app_menu_set_locale');
      expect(supportedLocales).toContain(payload.locale);
      expect(payload).toEqual({ locale });
    }
    await act(async () => {});
  });

  it('keeps a durable unknown explicit script exact while native presentation stays English', async () => {
    const choice = 'ZH-latn-tw-u-nu-latn';
    const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ko-KR']);
    const file: SettingsFile = { version: 2, onboardingComplete: true, settings: { ...initialSettings, uiLanguage: choice } };
    const io = createMemorySettingsIo(serializeSettingsFile(file.settings, file.onboardingComplete, { futureFlag: { keep: true } }));
    const store = createSettingsStore(io);
    const loaded = await store.load();
    expect(loaded.file).toEqual(file);
    await store.save({ ...loaded.file.settings, textSize: 'large' }, loaded.file.onboardingComplete);
    const reloaded = await createSettingsStore(io).load();
    expect(reloaded.file.settings.uiLanguage).toBe(choice);
    expect(JSON.parse((await io.read())!).settings.futureFlag).toEqual({ keep: true });
    // A stale first-paint hint must yield to the durable exact preference.
    setLanguage('nl-NL');
    bridge.invoke.mockClear();
    bridge.emit.mockClear();
    render(<AppProvider
      dictionaryPersistence={{ enabled: false, store: createDictionaryStore(createMemoryDictionaryIo()) }}
      historyPersistence={{ enabled: false, store: createHistoryStore(createMemoryHistoryIo()) }}
      settingsPersistence={{ enabled: true, store }}
    ><Probe /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('preference')).toHaveTextContent(choice));
    expect(getLocale()).toBe('en');
    await waitFor(() => expect(bridge.invoke).toHaveBeenLastCalledWith('app_menu_set_locale', { locale: 'en' }));
    await waitFor(() => expect(bridge.emit).toHaveBeenLastCalledWith('ui:locale', { locale: 'en' }));
    const writeHint = vi.spyOn(Storage.prototype, 'setItem');
    const save = vi.spyOn(store, 'save');
    const savedBytes = await io.read();
    bridge.invoke.mockClear();
    bridge.emit.mockClear();
    languages.mockReturnValue(['zh-HK', 'ja-JP']);
    await act(async () => window.dispatchEvent(new Event('languagechange')));
    expect(getLocale()).toBe('en');
    expect(getLanguageChoice()).toBe(choice);
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(choice);
    expect(screen.getByTestId('preference')).toHaveTextContent(choice);
    expect(writeHint).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(bridge.invoke).not.toHaveBeenCalled();
    expect(bridge.emit).not.toHaveBeenCalled();
    expect(await io.read()).toBe(savedBytes);
  });
});
