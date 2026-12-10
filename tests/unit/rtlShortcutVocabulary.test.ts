import { expect, it } from 'vitest';
import { shortcutFeature, shortcutKeyLabel, shortcutKeySlot } from '../../src/i18n/shortcutVocabulary';

it.each([
  ['ar', 'Alt الأيمن', 'قفل الشاشة'],
  ['ur', 'دایاں Alt', 'اسکرین لاک کرنے'],
  ['pa-Arab', 'سجّی Alt', 'سکرین لاک کرن'],
] as const)('%s localizes only proven shortcut leaves and preserves opaque lookalikes', (locale, alt, feature) => {
  expect(shortcutKeyLabel('Right Alt', locale)).toBe(alt);
  expect(shortcutKeyLabel('Right Alt (Alt)', locale)).toBe(`${alt} (Alt)`);
  expect(shortcutFeature('Lock Screen', locale)).toBe(feature);
  expect(shortcutFeature('Home {feature}', locale)).toBe('Home {feature}');
  expect(shortcutKeySlot('Right Alt', locale, 'Saved. On the next step, hold {keys} to try it.', 'keys', source => source)).toBe(alt);
  expect(shortcutKeySlot('Right Alt', locale, '{key} can\'t be used. Use a letter, number, {named} or Tab.', 'key', source => source)).toBeUndefined();
});
