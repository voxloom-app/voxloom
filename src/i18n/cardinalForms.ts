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
      pl: { one: 'słowo', few: 'słowa', many: 'słów', other: 'słowa' },
      uk: { one: 'слово', few: 'слова', many: 'слів', other: 'слова' },
      ru: { one: 'слово', few: 'слова', many: 'слов', other: 'слова' },
    },
  },
  {
    one: 'dictation', other: 'dictations',
    locales: {
      pl: { one: 'dyktowanie', few: 'dyktowania', many: 'dyktowań', other: 'dyktowania' },
      uk: { one: 'диктування', few: 'диктування', many: 'диктувань', other: 'диктування' },
      ru: { one: 'диктовка', few: 'диктовки', many: 'диктовок', other: 'диктовки' },
    },
  },
  {
    one: 'match', other: 'matches',
    locales: {
      pl: { one: 'wynik', few: 'wyniki', many: 'wyników', other: 'wyniku' },
      uk: { one: 'збіг', few: 'збіги', many: 'збігів', other: 'збігу' },
      ru: { one: 'совпадение', few: 'совпадения', many: 'совпадений', other: 'совпадения' },
    },
  },
  {
    one: 'recent dictation', other: 'recent dictations',
    locales: {
      pl: { one: 'ostatnie dyktowanie', few: 'ostatnie dyktowania', many: 'ostatnich dyktowań', other: 'ostatniego dyktowania' },
      uk: { one: 'недавнє диктування', few: 'недавні диктування', many: 'недавніх диктувань', other: 'недавнього диктування' },
      ru: { one: 'недавняя диктовка', few: 'недавние диктовки', many: 'недавних диктовок', other: 'недавней диктовки' },
    },
  },
  {
    one: 'loose thread', other: 'loose threads',
    locales: {
      pl: { one: 'niedokończony wątek', few: 'niedokończone wątki', many: 'niedokończonych wątków', other: 'niedokończonego wątku' },
      uk: { one: 'незавершена нитка', few: 'незавершені нитки', many: 'незавершених ниток', other: 'незавершеної нитки' },
      // RailToday counts dictations needing review, not literal spare threads.
      ru: { one: 'требует проверки', few: 'требуют проверки', many: 'требуют проверки', other: 'требуют проверки' },
    },
  },
];
