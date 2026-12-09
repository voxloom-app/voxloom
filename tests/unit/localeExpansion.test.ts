import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formattingLocale, getLanguageChoice, getLocale, languageNames, LOCALE_HINT_KEY,
  resolveLocale, setLanguage, setResolvedLocale, supportedLocales, validLanguage,
} from '../../src/i18n/locale';

afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

describe('expanded interface locale boundary', () => {
  it('exposes the fixed eighteen choices with native names', () => {
    expect(supportedLocales).toEqual(['en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab']);
    expect(languageNames).toEqual({ en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', it: 'Italiano', 'pt-BR': 'Português (Brasil)', ja: '日本語', ko: '한국어', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文', pl: 'Polski', nl: 'Nederlands', uk: 'Українська', ru: 'Русский', id: 'Bahasa Indonesia', hi: 'हिन्दी', bn: 'বাংলা', 'pa-Guru': 'ਪੰਜਾਬੀ (ਗੁਰਮੁਖੀ)', ar: 'العربية', ur: 'اردو', 'pa-Arab': 'پنجابی (شاہ مکھی)' });
  });

  it.each([
    ['DE', 'de'], ['de-DE', 'de'], ['de-AT', 'de'], ['de-CH', 'de'],
    ['IT', 'it'], ['it-IT', 'it'], ['it-CH', 'it'],
    ['pt-BR', 'pt-BR'], ['PT-br', 'pt-BR'], ['pt', 'pt-BR'], ['pt-PT', 'pt-BR'],
    ['en-GB', 'en'], ['FR-ca', 'fr'], ['es-MX', 'es'],
  ])('resolves %s to the canonical catalog %s', (choice, expected) => {
    expect(resolveLocale(choice, ['en-US'])).toBe(expected);
  });

  it('respects ordered System candidates and explicit preferences', () => {
    expect(resolveLocale('system', ['sv-SE', 'PT-br', 'de-AT'])).toBe('pt-BR');
    expect(resolveLocale('system', ['de-AT', 'it-CH'])).toBe('de');
    expect(resolveLocale('system', ['it-CH', 'fr-CA'])).toBe('it');
    expect(resolveLocale('it', ['de-DE'])).toBe('it');
    expect(resolveLocale('sv-SE', ['it-IT'])).toBe('en');
    expect(resolveLocale('system', ['not a tag', 'es-MX'])).toBe('es');
  });

  it.each(['pt', 'pt-PT', 'PT-br', 'de-AT', 'nl-NL', 'ja-JP', 'ko-KR', 'zh-TW', 'zh-Latn'])('retains the original %s preference instead of persisting the fallback', (preference) => {
    setLanguage(preference);
    expect(validLanguage(preference)).toBe(preference);
    expect(getLanguageChoice()).toBe(preference);
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(preference);
  });

  it.each(['de', 'it', 'pt-BR'])('accepts canonical %s HUD metadata without granting preference writes', (locale) => {
    setLanguage('system');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    setResolvedLocale(locale);
    expect(getLocale()).toBe(locale);
    expect(document.documentElement.lang).toBe(locale);
    expect(document.documentElement.dir).toBe('ltr');
    expect(getLanguageChoice()).toBe('system');
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe('system');
    expect(write).not.toHaveBeenCalled();
    for (const invalid of ['PT-br', 'pt-PT', 'system', { locale }, [locale], null]) {
      setResolvedLocale(invalid);
      expect(getLocale()).toBe(locale);
    }
  });
});

describe('formatting regions', () => {
  it.each([
    ['en', ['en-GB', 'en-US'], 'en-GB'],
    ['fr', ['fr-CA', 'fr-FR'], 'fr-CA'],
    ['es', ['es-MX', 'es-ES'], 'es-MX'],
    ['de', ['de-CH', 'de-DE'], 'de-CH'],
    ['it', ['it-CH', 'it-IT'], 'it-CH'],
    ['ja', ['ja-JP'], 'ja-JP'],
    ['ko', ['ko-KR'], 'ko-KR'],
    ['pt-BR', ['pt-PT', 'en-US'], 'pt-BR'],
    ['pt-BR', ['pt-PT', 'PT-br'], 'pt-BR'],
    ['pt-PT', ['pt-PT'], 'pt-BR'],
    ['pt', ['pt-PT'], 'pt-BR'],
  ])('formats %s with %s as %s', (choice, languages, expected) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
    setLanguage(choice);
    expect(formattingLocale()).toBe(expected);
  });
});
