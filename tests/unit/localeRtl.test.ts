import { afterEach, expect, it, vi } from 'vitest';
import { formattingLocale, getLanguageChoice, getLocale, languageNames, resolveLocale, setLanguage, setResolvedLocale, supportedLocales } from '../../src/i18n/locale';

afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

it('appends three distinct RTL choices without replacing the existing eighteen', () => {
  expect(supportedLocales).toEqual(['en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab']);
  expect(languageNames).toMatchObject({ ar: 'العربية', ur: 'اردو', 'pa-Arab': 'پنجابی (شاہ مکھی)' });
});

it.each([
  ['ar', 'ar'], ['AR-arab-eg-u-nu-latn', 'ar'], ['ur-PK', 'ur'], ['ur-Arab-IN', 'ur'],
  ['pa', 'pa-Guru'], ['pa-IN', 'pa-Guru'], ['pa-PK', 'pa-Arab'], ['pa-Arab-IN', 'pa-Arab'],
  ['PA-aRaB-in-U-nU-laTn', 'pa-Arab'], ['pa-Guru-PK', 'pa-Guru'],
  ['pa-Latn-PK', 'en'], ['pa-Zzzz-PK', 'en'], ['ar-Latn-EG', 'en'], ['ur-Deva-IN', 'en'],
])('resolves %s by script while preserving preference identity', (preference, expected) => {
  expect(resolveLocale(preference, ['fr-CA'])).toBe(expected);
  setLanguage(preference);
  expect(getLocale()).toBe(expected);
  expect(getLanguageChoice()).toBe(preference);
  expect(document.documentElement.lang).toBe(expected);
  expect(document.documentElement.dir).toBe(['ar', 'ur', 'pa-Arab'].includes(expected) ? 'rtl' : 'ltr');
});

it('skips unsupported System scripts but accepts inferred Shahmukhi in original order', () => {
  expect(resolveLocale('system', ['ar-Latn', 'ur-Deva', 'pa-Zzzz', 'pa-PK', 'fr'])).toBe('pa-Arab');
  expect(resolveLocale('system', ['ur-Latn', 'ar-EG', 'pa-IN'])).toBe('ar');
  expect(resolveLocale('system', ['pa-Guru-PK', 'pa-Arab-IN'])).toBe('pa-Guru');
});

it.each(['ar', 'ur', 'pa-Arab'])('accepts exact %s HUD metadata without write authority', locale => {
  setLanguage('system');
  const write = vi.spyOn(Storage.prototype, 'setItem');
  setResolvedLocale(locale);
  expect(getLocale()).toBe(locale);
  expect(document.documentElement.dir).toBe('rtl');
  for (const value of [locale.toUpperCase(), `${locale}-PK`, `${locale}-u-nu-latn`, { [locale]: null }, [locale], null]) {
    setResolvedLocale(value);
    expect(getLocale()).toBe(locale);
  }
  expect(getLanguageChoice()).toBe('system');
  expect(write).not.toHaveBeenCalled();
});

it('never borrows an unsupported explicit script for formatting even when a modeled ICU drops it', () => {
  const maximize = Intl.Locale.prototype.maximize;
  vi.spyOn(Intl.Locale.prototype, 'maximize').mockImplementation(function (this: Intl.Locale) {
    return this.language === 'pa' && this.script === 'Zzzz' ? new Intl.Locale('pa-Arab-PK') : maximize.call(this);
  });
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['pa-Zzzz-PK-u-nu-latn']);
  setLanguage('pa-Arab');
  expect(formattingLocale()).toBe('pa-Arab');
  expect(resolveLocale('pa-Zzzz-PK', ['pa-PK'])).toBe('en');
});

it.each([
  ['ar', ['ar-Latn-EG', 'ar-Arab-MA-u-nu-latn'], 'ar-Arab-MA-u-nu-latn'],
  ['ur', ['ur-Deva-IN', 'ur-Arab-IN-u-nu-arabext'], 'ur-Arab-IN-u-nu-arabext'],
  ['pa-Arab', ['pa-IN', 'pa-Guru-PK', 'pa-Arab-IN-u-nu-latn'], 'pa-Arab-IN-u-nu-latn'],
  ['pa-Arab', ['pa-PK-u-nu-arabext'], 'pa-PK-u-nu-arabext'],
  ['pa-Guru', ['pa-Arab-IN', 'pa-Guru-PK'], 'pa-Guru-PK'],
])('formats %s with matching script, region and extensions', (locale, languages, expected) => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  setLanguage(locale);
  expect(formattingLocale()).toBe(expected);
  expect(new Intl.NumberFormat(formattingLocale()).format(1234.5)).toBe(new Intl.NumberFormat(expected).format(1234.5));
});
