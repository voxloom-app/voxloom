import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { mergeForeignSave } from '../../src/app/useSettingsSync';
import { AppearanceTab } from '../../src/features/settings/AppearanceTab';
import { initialSettings } from '../../src/domain/fixtures';
import { t } from '../../src/i18n';
import { createMemorySettingsIo, createSettingsStore, defaultSettingsFile, serializeSettingsFile } from '../../src/services/settings';
import { getLanguageChoice, getLocale, LOCALE_HINT_KEY, setLanguage, setResolvedLocale } from '../../src/i18n/locale';

function HydratedAppearance() {
  const { bootReady, state } = useApp();
  return bootReady ? <><AppearanceTab /><output data-testid="speech-language">{state.settings.language}</output></> : <output data-testid="loading">{getLocale()}</output>;
}
afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });
describe('durable interface preference', () => {
  it.each(['system', 'en'])('does not let a secondary root with stale %s choice rewrite the authoritative hint on languagechange', (stale) => {
    const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US']);
    setLanguage(stale, false);
    // Model a durable owner updating the shared hint while this secondary
    // renderer misses its storage event. HUD metadata updates only resolution.
    localStorage.setItem(LOCALE_HINT_KEY, 'fr');
    setResolvedLocale('fr');
    expect(getLanguageChoice()).toBe(stale);
    expect(getLocale()).toBe('fr');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    languages.mockReturnValue(['es-MX']);
    act(() => window.dispatchEvent(new Event('languagechange')));
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe('fr');
    expect(write).not.toHaveBeenCalled();
    expect(getLanguageChoice()).toBe(stale);
    expect(getLocale()).toBe(stale === 'system' ? 'es' : 'en');
    expect(document.documentElement.lang).toBe(getLocale());
  });

  it.each(['fr', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab'])('round-trips %s through the real provider/store and relaunch without touching dictation settings', async (locale) => {
    const io = createMemorySettingsIo(serializeSettingsFile(initialSettings, true));
    const first = render(<AppProvider settingsPersistence={{ enabled: true, store: createSettingsStore(io) }}><HydratedAppearance /></AppProvider>);
    const picker = await screen.findByRole('combobox', { name: 'App language' });
    fireEvent.change(picker, { target: { value: locale } });
    await waitFor(async () => expect(JSON.parse((await io.read())!).settings.uiLanguage).toBe(locale));
    expect((await createSettingsStore(io).load()).file.settings).toEqual({ ...initialSettings, uiLanguage: locale });
    expect(screen.getByTestId('speech-language')).toHaveTextContent('English (US)');
    first.unmount();
    render(<AppProvider settingsPersistence={{ enabled: true, store: createSettingsStore(io) }}><HydratedAppearance /></AppProvider>);
    expect(await screen.findByRole('combobox', { name: locale === 'fr' ? 'Langue de l’application' : t('App language') })).toHaveValue(locale);
  });
  it('keeps a cached first-paint locale until a delayed authoritative settings read completes', async () => {
    setLanguage('fr');
    let finish!: (raw: string) => void;
    const io = { read: () => new Promise<string>(resolve => { finish = resolve; }), write: async () => {} };
    render(<AppProvider settingsPersistence={{ enabled: true, store: createSettingsStore(io) }}><HydratedAppearance /></AppProvider>);
    expect(screen.getByTestId('loading')).toHaveTextContent('fr');
    await act(async () => finish(serializeSettingsFile({ ...initialSettings, uiLanguage: 'es' }, true)));
    expect(await screen.findByRole('combobox', { name: 'Idioma de la aplicación' })).toHaveValue('es');
    expect(document.documentElement.lang).toBe('es');
  });
  it('merges a foreign interface-language save without reverting an unrelated pending edit', () => {
    const base = defaultSettingsFile();
    const incoming = { ...base, settings: { ...base.settings, uiLanguage: 'es' } };
    const current = { ...base, settings: { ...base.settings, style: 'casual' as const } };
    expect(mergeForeignSave(incoming, base, current).settings).toMatchObject({ uiLanguage: 'es', style: 'casual', language: 'English (US)' });
  });
});
