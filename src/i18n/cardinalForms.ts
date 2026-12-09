import type { Message } from './index';
import type { UiLocale } from './locale';

type CardinalForms = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>>;
type CountNoun = {
  one: Message;
  other: Message;
  locales: Partial<Record<UiLocale, CardinalForms>>;
};

// Exact source-key pairs used by count callers; other pairs keep translator fallback.
export const cardinalForms: readonly CountNoun[] = [
  {
    one: 'word', other: 'words',
    locales: {
      ar: { zero: 'كلمات', one: 'كلمة', two: 'كلمتان', few: 'كلمات', many: 'كلمة', other: 'كلمة' },
      pl: { one: 'słowo', few: 'słowa', many: 'słów', other: 'słowa' },
      uk: { one: 'слово', few: 'слова', many: 'слів', other: 'слова' },
      ru: { one: 'слово', few: 'слова', many: 'слов', other: 'слова' },
    },
  },
  {
    one: 'dictation', other: 'dictations',
    locales: {
      ar: { zero: 'إملاءات', one: 'إملاء', two: 'إملاءان', few: 'إملاءات', many: 'إملاء', other: 'إملاء' },
      pl: { one: 'dyktowanie', few: 'dyktowania', many: 'dyktowań', other: 'dyktowania' },
      uk: { one: 'диктування', few: 'диктування', many: 'диктувань', other: 'диктування' },
      ru: { one: 'диктовка', few: 'диктовки', many: 'диктовок', other: 'диктовки' },
    },
  },
  {
    one: 'match', other: 'matches',
    locales: {
      ar: { zero: 'نتائج مطابقة', one: 'نتيجة مطابقة', two: 'نتيجتان مطابقتان', few: 'نتائج مطابقة', many: 'نتيجة مطابقة', other: 'نتيجة مطابقة' },
      pl: { one: 'wynik', few: 'wyniki', many: 'wyników', other: 'wyniku' },
      uk: { one: 'збіг', few: 'збіги', many: 'збігів', other: 'збігу' },
      ru: { one: 'совпадение', few: 'совпадения', many: 'совпадений', other: 'совпадения' },
    },
  },
  {
    one: 'recent dictation', other: 'recent dictations',
    locales: {
      ar: { zero: 'إملاءات حديثة', one: 'إملاء حديث', two: 'إملاءان حديثان', few: 'إملاءات حديثة', many: 'إملاء حديث', other: 'إملاء حديث' },
      pl: { one: 'ostatnie dyktowanie', few: 'ostatnie dyktowania', many: 'ostatnich dyktowań', other: 'ostatniego dyktowania' },
      uk: { one: 'недавнє диктування', few: 'недавні диктування', many: 'недавніх диктувань', other: 'недавнього диктування' },
      ru: { one: 'недавняя диктовка', few: 'недавние диктовки', many: 'недавних диктовок', other: 'недавней диктовки' },
    },
  },
  {
    one: 'loose thread', other: 'loose threads',
    locales: {
      ar: { zero: 'خيوط غير موصولة', one: 'خيط غير موصول', two: 'خيطان غير موصولين', few: 'خيوط غير موصولة', many: 'خيط غير موصول', other: 'خيط غير موصول' },
      pl: { one: 'niedokończony wątek', few: 'niedokończone wątki', many: 'niedokończonych wątków', other: 'niedokończonego wątku' },
      uk: { one: 'незавершена нитка', few: 'незавершені нитки', many: 'незавершених ниток', other: 'незавершеної нитки' },
      // RailToday counts dictations needing review, not literal spare threads.
      ru: { one: 'требует проверки', few: 'требуют проверки', many: 'требуют проверки', other: 'требуют проверки' },
    },
  },
];
