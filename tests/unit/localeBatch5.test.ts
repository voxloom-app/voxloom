import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formattingLocale, getLanguageChoice, getLocale, languageNames, LOCALE_HINT_KEY,
  resolveLocale, setLanguage, setResolvedLocale, supportedLocales,
} from '../../src/i18n/locale';

const additions = [
  ['id', 'Bahasa Indonesia', 'Latn', 'ID'],
  ['hi', 'हिन्दी', 'Deva', 'IN'],
  ['bn', 'বাংলা', 'Beng', 'BD'],
  ['pa-Guru', 'ਪੰਜਾਬੀ (ਗੁਰਮੁਖੀ)', 'Guru', 'IN'],
] as const;

afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

describe('batch 5 catalog-independent locale boundary', () => {
  it('preserves the fourteen existing choices and appends exactly four native names', () => {
    expect(supportedLocales).toEqual(['en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab']);
    for (const [locale, name] of additions) expect(languageNames[locale as keyof typeof languageNames]).toBe(name);
  });

  it.each(additions)('resolves %s while preserving the exact saved preference and LTR document', (locale, _name, script, region) => {
    const base = locale.split('-')[0];
    for (const preference of [locale.toUpperCase(), `${base.toUpperCase()}-${region.toLowerCase()}`, `${base}-${script}-${region}`, `${base}-${script}-${region}-u-nu-latn`]) {
      expect(resolveLocale(preference, ['fr-CA'])).toBe(locale);
      setLanguage(preference);
      expect(getLocale()).toBe(locale);
      expect(getLanguageChoice()).toBe(preference);
      expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(preference);
      expect(document.documentElement.lang).toBe(locale);
      expect(document.documentElement.dir).toBe('ltr');
    }
  });

  it.each([
    ['pa', 'pa-Guru'], ['pa-IN', 'pa-Guru'], ['pa-PK', 'pa-Arab'],
    ['pa-Guru-PK', 'pa-Guru'], ['pa-Arab-IN', 'pa-Arab'], ['PA-gUrU-pk-U-nU-laTn', 'pa-Guru'],
    ['pa-PK-u-nu-latn', 'pa-Arab'], ['pa-Guru-PK-u-nu-latn', 'pa-Guru'],
    ['pa-Latn-IN', 'en'], ['pa-Zzzz-IN', 'en'], ['pa-Arab-IN-u-nu-latn', 'pa-Arab'],
  ])('routes Punjabi %s by explicit or inferred script, not region alone', (preference, expected) => {
    expect(resolveLocale(preference, ['pa-IN', 'hi-IN'])).toBe(expected);
    setLanguage(preference);
    expect(getLocale()).toBe(expected);
    expect(getLanguageChoice()).toBe(preference);
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(preference);
  });

  it.each(additions)('skips unsupported %s scripts only in ordered System mode', (locale, _name, supportedScript, region) => {
    const base = locale.split('-')[0];
    for (const script of ['Zzzz', ...(locale === 'pa-Guru' ? ['Latn'] : ['Arab', ...(supportedScript === 'Latn' ? ['Deva'] : ['Latn'])])]) {
      const preference = `${base}-${script}-${region}`;
      expect(resolveLocale(preference, [locale, 'fr'])).toBe('en');
      setLanguage(preference);
      expect(getLanguageChoice()).toBe(preference);
      expect(getLocale()).toBe('en');
      expect(resolveLocale('system', [preference, 'not a tag', 'es-MX', locale])).toBe('es');
    }
    expect(resolveLocale('system', ['sv-SE', `${base}-${supportedScript}-${region}`, 'fr-CA'])).toBe(locale);
  });

  it('honors System order across Pakistani Punjabi and explicitly supported Gurmukhi', () => {
    expect(resolveLocale('system', ['pa-PK', 'pa-Arab-IN', 'hi-IN', 'pa-Guru-PK'])).toBe('pa-Arab');
    expect(resolveLocale('system', ['pa-PK', 'pa-Guru-PK', 'hi-IN'])).toBe('pa-Arab');
    expect(resolveLocale('system', ['pa-Arab-IN', 'pa-PK'])).toBe('pa-Arab');
  });

  it('rejects explicit Punjabi Zzzz under a modeled alternate ICU that drops that script during maximize', () => {
    // Modeled robustness input, NOT an observed JavaScriptCore/WebKit failure.
    // The host ICU currently retains Zzzz; emulate an alternate likely-subtags
    // implementation that treats unknown script as absent and infers Guru.
    const maximize = Intl.Locale.prototype.maximize;
    vi.spyOn(Intl.Locale.prototype, 'maximize').mockImplementation(function (this: Intl.Locale) {
      return this.language === 'pa' && this.script === 'Zzzz'
        ? new Intl.Locale(`pa-Guru-${this.region ?? 'IN'}`) : maximize.call(this);
    });
    const preference = 'PA-zZzZ-in-U-nU-laTn';
    expect(new Intl.Locale(preference).maximize().script).toBe('Guru');
    expect(resolveLocale(preference, ['pa-IN', 'hi-IN'])).toBe('en');
    setLanguage(preference);
    expect(getLanguageChoice()).toBe(preference);
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(preference);
    expect(getLocale()).toBe('en');
    expect(resolveLocale('system', [preference, 'pa-PK', 'hi-IN', 'pa-Guru-PK'])).toBe('pa-Arab');
    expect(resolveLocale('system', [preference, 'pa-Guru-PK', 'hi-IN'])).toBe('pa-Guru');
    expect(resolveLocale('system', [preference, 'pa-IN', 'hi-IN'])).toBe('pa-Guru');
  });

  it.each(additions)('accepts only exact resolved %s HUD metadata without preference/storage authority', (locale, _name, script, region) => {
    setLanguage('system');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    setResolvedLocale(locale);
    expect(getLocale()).toBe(locale);
    expect(getLanguageChoice()).toBe('system');
    const base = locale.split('-')[0];
    for (const invalid of [locale.toUpperCase(), `${base}-${region}`, `${base}-${script}-${region}`, `${locale}-u-nu-latn`, `${base}_XX`, `${locale}\0`, { [locale]: null }, { locale }, [locale], '', 'pa', 'pa-PK', 'pa-Latn', null, true, 17]) {
      setResolvedLocale(invalid);
      expect(getLocale()).toBe(locale);
      expect(getLanguageChoice()).toBe('system');
    }
    expect(write).not.toHaveBeenCalled();
  });

  it.each(additions)('formats %s with matching script/region/extensions without borrowing unsupported scripts', (locale, _name, script, region) => {
    const base = locale.split('-')[0];
    const matching = `${base}-${script}-${region}-u-hc-h23-nu-latn`;
    const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue([`${base}-Arab-${region}`, 'en-GB', matching]);
    setLanguage(locale);
    expect(formattingLocale()).toBe(matching);
    languages.mockReturnValue([`${base}-Arab-${region}`, 'en-GB']);
    expect(formattingLocale()).toBe(locale);
  });

  it.each([
    ['pa-PK', 'pa-Guru'], ['pa-Arab-IN', 'pa-Guru'], ['pa-IN-u-nu-guru', 'pa-IN-u-nu-guru'],
    ['PA-guru-pk-U-nu-latn', 'pa-Guru-PK-u-nu-latn'], ['pa-Guru-PK-u-hc-h23-nu-guru', 'pa-Guru-PK-u-hc-h23-nu-guru'],
  ])('preserves only matching Punjabi formatting candidate %s', (candidate, expected) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([candidate]);
    setLanguage('pa-Guru');
    expect(formattingLocale()).toBe(expected);
  });
});
