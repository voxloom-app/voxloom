import { afterEach, describe, expect, it } from 'vitest';
import { t } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';

afterEach(() => setLanguage('en'));

describe.each(['en', 'fr', 'es'])('opaque translation values in %s', (locale) => {
  it.each(['constructor', 'toString', '__proto__'])('does not look up inherited catalog key %s', (key) => {
    setLanguage(locale);
    expect(t(key)).toBe(key);
  });

  it.each(['constructor', 'toString', '__proto__'])('leaves unprovided {%s} intact', (name) => {
    setLanguage(locale);
    expect(t(`{${name}}`)).toBe(`{${name}}`);
  });

  it('never reinterprets brace tokens inside explicit opaque values', () => {
    setLanguage(locale);
    const detail = '{constructor} {toString} {__proto__} {word} Home';
    const prefix = locale === 'fr' ? 'Détail technique : ' : locale === 'es' ? 'Detalle técnico: ' : 'Technical detail: ';
    expect(t('Technical detail: {detail}', { detail, word: 'must not replace' })).toBe(prefix + detail);
    const duplicatePrefix = locale === 'fr' ? 'Déjà dans votre dictionnaire : ' : locale === 'es' ? 'Ya está en tu diccionario: ' : 'Already in your dictionary: ';
    expect(t(`Already in your dictionary: ${detail}`)).toBe(duplicatePrefix + detail);
  });

  it('interpolates own values only, including prototype-named own values', () => {
    setLanguage(locale);
    const inherited = Object.create({ word: 'not supplied' }) as Record<string, string>;
    expect(t('{word}', inherited)).toBe('{word}');
    const own = Object.fromEntries([['constructor', 'one'], ['toString', 'two'], ['__proto__', 'three']]);
    expect(t('{constructor}/{toString}/{__proto__}', own)).toBe('one/two/three');
  });
});
