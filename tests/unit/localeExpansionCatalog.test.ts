import { afterEach, describe, expect, it } from 'vitest';
import { t, uiError } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';

afterEach(() => setLanguage('en'));

describe('expanded catalog dispatch without changing opaque values', () => {
  it.each(['de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru'])('dispatches %s through the real translator', (locale) => {
    setLanguage(locale);
    expect(t('App language')).not.toBe('App language');
    expect(t('Copy')).not.toBe('Copy');
    const word = 'Whisper large-v3-turbo {word} $& ⌥';
    const template = t('Already in your dictionary: {word}');
    expect(template).not.toBe('Already in your dictionary: {word}');
    expect(t('Already in your dictionary: {word}', { word })).toBe(template.replace('{word}', () => word));
    for (const opaque of ['constructor', 'toString', '__proto__']) expect(t(opaque)).toBe(opaque);
    const detail = 'Unknown native detail {word} $& Whisper large-v3-turbo';
    expect(uiError(detail)).toBe(t('Technical detail: {detail}', { detail }));
    expect(uiError(detail)).toContain(detail);
  });

  it('switches all new catalogs and restores byte-identical English source', () => {
    const labels = ['de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant'].map(locale => { setLanguage(locale); return t('Copy'); });
    expect(new Set(labels).size).toBe(7);
    setLanguage('en');
    expect(t('Already in your dictionary: {word}', { word: 'Copy {word} $&' })).toBe('Already in your dictionary: Copy {word} $&');
  });

  it.each([
    ['ja', '設定…'], ['ko', '설정…'], ['zh-Hans', '设置…'], ['zh-Hant', '設定…'],
    ['pl', 'Ustawienia…'], ['nl', 'Instellingen…'], ['uk', 'Налаштування…'], ['ru', 'Настройки…'],
    ['id', 'Pengaturan…'], ['hi', 'सेटिंग्स…'], ['bn', 'সেটিংস…'], ['pa-Guru', 'ਸੈਟਿੰਗਾਂ…'],
  ])('keeps the %s Settings menu label consistent with native relabeling', (locale, settings) => {
    setLanguage(locale);
    expect(t('Settings…')).toBe(settings);
  });
});
