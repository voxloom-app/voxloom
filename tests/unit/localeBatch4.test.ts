import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formattingLocale, getLanguageChoice, getLocale, languageNames, LOCALE_HINT_KEY,
  resolveLocale, setLanguage, setResolvedLocale, supportedLocales,
} from '../../src/i18n/locale';

const additions = [
  ['pl', 'Polski', 'Latn', 'Cyrl', 'PL'],
  ['nl', 'Nederlands', 'Latn', 'Cyrl', 'BE'],
  ['uk', 'Українська', 'Cyrl', 'Latn', 'UA'],
  ['ru', 'Русский', 'Cyrl', 'Latn', 'KZ'],
] as const;

afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

describe('four-language registry and tolerant preference boundary (catalog-independent)', () => {
  it('retains the original choices in order alongside later additions', () => {
    expect(supportedLocales).toEqual(['en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab']);
    for (const [locale, name] of additions) expect(languageNames[locale as keyof typeof languageNames]).toBe(name);
  });

  it.each(additions)('resolves %s regional and supported-script preferences without rewriting them', (locale, _name, script, _unsupported, region) => {
    for (const preference of [locale.toUpperCase(), `${locale.toUpperCase()}-${region.toLowerCase()}`, `${locale}-${script}-${region}`, `${locale}-${script}-${region}-u-nu-latn`]) {
      expect(resolveLocale(preference, ['fr-CA'])).toBe(locale);
      setLanguage(preference);
      expect(getLocale()).toBe(locale);
      expect(getLanguageChoice()).toBe(preference);
      expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(preference);
      expect(document.documentElement.lang).toBe(locale);
      expect(document.documentElement.dir).toBe('ltr');
    }
  });

  it.each(additions)('refuses unsupported %s scripts explicitly and skips them in ordered System mode', (locale, _name, _script, unsupported, region) => {
    for (const script of [unsupported, 'Arab', 'Zzzz']) {
      const preference = `${locale}-${script}-${region}`;
      expect(resolveLocale(preference, [`${locale}-${region}`, 'fr-CA'])).toBe('en');
      setLanguage(preference);
      expect(getLanguageChoice()).toBe(preference);
      expect(getLocale()).toBe('en');
      expect(resolveLocale('system', [preference, 'not a tag', 'es-MX', locale])).toBe('es');
    }
    expect(resolveLocale('system', ['sv-SE', `${locale}-${region}`, 'fr-CA'])).toBe(locale);
  });

  it.each(additions)('accepts only exact resolved %s HUD metadata without changing preference authority', (locale, _name, script, _unsupported, region) => {
    setLanguage('system');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    setResolvedLocale(locale);
    expect(getLocale()).toBe(locale);
    expect(getLanguageChoice()).toBe('system');
    expect(write).not.toHaveBeenCalled();
    for (const invalid of [locale.toUpperCase(), `${locale}-${region}`, `${locale}-${script}`, `${locale}-u-nu-latn`, `${locale}_XX`, `${locale}\0`, { [locale]: null }, { locale }, [locale], '', 'sv', null, true, 17]) {
      setResolvedLocale(invalid);
      expect(getLocale()).toBe(locale);
      expect(getLanguageChoice()).toBe('system');
      expect(write).not.toHaveBeenCalled();
    }
  });

  it.each(additions)('formats %s using a matching system region/script, never an unsupported script', (locale, _name, script, unsupported, region) => {
    const matching = `${locale}-${script}-${region}-u-nu-latn`;
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([`${locale}-${unsupported}-${region}`, 'en-GB', matching]);
    setLanguage(locale);
    expect(formattingLocale()).toBe(matching);
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([`${locale}-${unsupported}-${region}`, 'en-GB']);
    expect(formattingLocale()).toBe(locale);
  });
});
