import { afterEach, expect, it } from 'vitest';
import { t } from '../../src/i18n';
import { fr } from '../../src/i18n/locales/fr';
import { setLanguage } from '../../src/i18n/locale';

afterEach(() => setLanguage('en'));
it.each(['ar', 'ur', 'pa-Arab'])('%s isolates an opaque interpolation without translating or recursively replacing it', locale => {
  setLanguage(locale);
  const opaque = 'Home C:\\Models\\{count} $& (v1.2) العربية';
  const text = t('Technical detail: {detail}', { detail: opaque });
  expect(text).toContain(`\u2068${opaque}\u2069`);
  expect(text.match(/\u2068/g)).toHaveLength(1);
});
it('English interpolation remains byte-for-byte identical', () => {
  setLanguage('en');
  expect(t('Technical detail: {detail}', { detail: 'Home $& {count} C:\\Models' })).toBe('Technical detail: Home $& {count} C:\\Models');
});

it('RTL recorder previews retain physical shortcut order while opaque lookalikes stay auto-isolated', () => {
  setLanguage('ar');
  const caps = '⌃⇧مسافة';
  expect(t('{p0} …', { p0: caps })).toBe(`\u2066${caps}\u2069 …`);
  expect(t('Technical detail: {detail}', { detail: caps })).toContain(`\u2068${caps}\u2069`);
});

it('English preserves every source-message byte, including whitespace and braces', () => {
  setLanguage('en');
  for (const key of Object.keys(fr)) {
    expect(t(key), key).toBe(key);
    expect(t(` ${key} `), key).toBe(` ${key} `);
  }
});
