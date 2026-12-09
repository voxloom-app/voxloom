import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatTime } from '../../src/features/history/HistoryRow';
import { dateTime, number } from '../../src/i18n/format';
import {
  formattingLocale, getLanguageChoice, getLocale, languageNames, LOCALE_HINT_KEY,
  resolveLocale, setLanguage, setResolvedLocale, supportedLocales, validLanguage,
} from '../../src/i18n/locale';

afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

describe('CJK interface locale resolution', () => {
  it('retains the four CJK identities in the exact expanded registry', () => {
    expect(supportedLocales).toEqual(['en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab']);
    expect(languageNames).toMatchObject({ ja: '日本語', ko: '한국어', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文' });
  });

  it.each([
    ['JA-jp', 'ja'], ['ja-JP-u-ca-japanese', 'ja'], ['KO-kr', 'ko'],
    ['ko-KR-u-nu-latn', 'ko'], ['zh', 'zh-Hans'], ['zh-CN', 'zh-Hans'],
    ['zh-SG', 'zh-Hans'], ['zh-MY', 'zh-Hans'], ['zh-TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'], ['zh-MO', 'zh-Hant'], ['ZH-hans', 'zh-Hans'],
    ['zh-Hans-TW', 'zh-Hans'], ['zh-Hant-CN', 'zh-Hant'],
    ['ZH-hant-cn-u-nu-hanidec', 'zh-Hant'], ['zh-Hans-TW-x-private', 'zh-Hans'],
  ])('resolves %s to %s without losing script precedence', (choice, expected) => {
    expect(resolveLocale(choice, ['en-US'])).toBe(expected);
  });

  it('skips unsupported Chinese scripts only in ordered System mode', () => {
    expect(resolveLocale('system', ['zh-Latn-TW', 'ko-KR', 'zh-TW'])).toBe('ko');
    expect(resolveLocale('zh-Latn-TW', ['not a tag', 'zh-Latn-CN', 'zh-HK', 'ja-JP'])).toBe('en');
    expect(resolveLocale('zh-Latn', ['nl-NL', 'ko-KR'])).toBe('en');
    expect(resolveLocale('zh-Latn', ['zh-Latn-CN', 'nl-NL'])).toBe('en');
  });

  it('preserves an explicit unsupported preference independently of system languages and presentation events', () => {
    const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ko-KR']);
    const saved = 'ZH-latn-tw-u-nu-latn';
    setLanguage(saved);
    expect(validLanguage(saved)).toBe(saved);
    expect(getLanguageChoice()).toBe(saved);
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(saved);
    expect(getLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    for (const system of [['zh-HK'], ['ja-JP'], ['fr-CA'], ['zh-Latn-CN']]) {
      languages.mockReturnValue(system);
      window.dispatchEvent(new Event('languagechange'));
      expect(getLocale()).toBe('en');
      expect(document.documentElement.lang).toBe('en');
      expect(getLanguageChoice()).toBe(saved);
      expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe(saved);
    }
    expect(write).not.toHaveBeenCalled();
  });

  it.each(['ja', 'ko', 'zh-Hans', 'zh-Hant'])('accepts only the canonical %s metadata, without changing System or the saved hint', (locale) => {
    setLanguage('system');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    setResolvedLocale(locale);
    expect(getLocale()).toBe(locale);
    expect(document.documentElement.lang).toBe(locale);
    expect(document.documentElement.dir).toBe('ltr');
    for (const invalid of ['ja-JP', 'ko-KR', 'zh', 'zh-TW', 'zh-Hans-CN', 'zh-Hant-HK', 'ZH-hant', 'zh-Hant-u-nu-latn', { locale }, [locale], null]) {
      setResolvedLocale(invalid);
      expect(getLocale()).toBe(locale);
      expect(document.documentElement.lang).toBe(locale);
    }
    expect(getLanguageChoice()).toBe('system');
    expect(localStorage.getItem(LOCALE_HINT_KEY)).toBe('system');
    expect(write).not.toHaveBeenCalled();
  });
});

describe('script-aware Chinese formatting regions', () => {
  it.each([
    ['zh-Hant', ['zh-TW', 'zh-HK'], 'zh-TW'],
    ['zh-Hant', ['zh-HK', 'zh-TW'], 'zh-HK'],
    ['zh-Hant', ['zh-MO'], 'zh-MO'],
    ['zh-Hans', ['zh-CN'], 'zh-CN'],
    ['zh-Hans', ['zh-SG'], 'zh-SG'],
    ['zh-Hans', ['zh-MY'], 'zh-MY'],
    ['zh-Hant', ['zh-CN', 'zh-Hant-HK'], 'zh-Hant-HK'],
    ['zh-Hans', ['zh-TW', 'zh-Hans-SG-u-nu-hanidec'], 'zh-Hans-SG-u-nu-hanidec'],
    ['zh-Hant', ['ZH-tw-u-nu-latn'], 'zh-TW-u-nu-latn'],
    ['zh-Hant-CN', ['zh-Hant-CN', 'zh-HK'], 'zh-Hant-CN'],
    ['zh-Hans-TW', ['zh-Hans-TW', 'zh-SG'], 'zh-Hans-TW'],
    ['zh-Hant', ['zh-Hant-CN', 'zh-Hans-TW', 'zh-Latn-TW'], 'zh-Hant-CN'],
    ['zh-Hans', ['zh-Hans-TW', 'zh-Hant-CN', 'zh-Latn-CN'], 'zh-Hans-TW'],
    ['zh-Hant', ['en-US', 'zh-CN'], 'zh-Hant'],
    ['zh-Hans', ['en-US', 'zh-TW'], 'zh-Hans'],
    ['ja', ['en-US', 'JA-jp-u-ca-japanese'], 'ja-JP-u-ca-japanese'],
    ['ko', ['en-US', 'KO-kr'], 'ko-KR'],
  ])('formats %s on %s as %s', (choice, languages, expected) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
    setLanguage(choice);
    expect(formattingLocale()).toBe(expected);
  });

  it.each(['zh-Hans-TW', 'zh-Hans-HK', 'zh-Hans-MO', 'zh-Hant-CN', 'zh-Hant-SG']
    .flatMap(tag => [tag, `${tag}-u-hc-h23-nu-hanidec`, `${tag}-x-review`]))(
    'retains explicit script, region and extensions through real Intl formatting for %s', (tag) => {
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue([tag, 'zh-HK', 'zh-SG']);
      setLanguage(new Intl.Locale(tag).script === 'Hans' ? 'zh-Hans' : 'zh-Hant');
      const at = new Date(2026, 11, 3, 13, 5).getTime();
      expect(formatTime(at)).toBe(new Intl.DateTimeFormat(tag, { hour: 'numeric', minute: '2-digit' }).format(at));
      expect(dateTime(at, { dateStyle: 'short' })).toBe(new Intl.DateTimeFormat(tag, { dateStyle: 'short' }).format(at));
      expect(number(1234.5)).toBe(new Intl.NumberFormat(tag).format(1234.5));
      expect(formattingLocale()).toBe(Intl.getCanonicalLocales(tag)[0]);
    },
  );
});
