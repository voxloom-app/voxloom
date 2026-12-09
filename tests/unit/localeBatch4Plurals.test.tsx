import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Recall } from '../../src/app/shell/Recall';
import type { DictationRecord } from '../../src/domain/types';
import { HistoryDayHead } from '../../src/features/history/HistoryDayHead';
import { WordIndex } from '../../src/features/dictionary/WordIndex';
import { t } from '../../src/i18n';
import { count, countMessage } from '../../src/i18n/format';
import { formattingLocale, setLanguage } from '../../src/i18n/locale';

const NOW = new Date(2026, 11, 7, 12).getTime();
function records(length: number): DictationRecord[] {
  return Array.from({ length }, (_, index) => ({
    id: `plural-${index}`, createdAt: NOW - index, durationSeconds: 1,
    model: null, recoveryExpiresAt: null, status: 'copied', style: 'casual',
    text: `needle {word} $& ${index}`,
  }));
}

afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

const locales = ['pl', 'uk', 'ru'] as const;
// Freeze the baseline one/other controls; Arabic intentionally has six forms.
const legacyOneOther = ['en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'nl', 'id', 'hi', 'bn', 'pa-Guru'] as const;
// Independent wording oracles: one, few, many, fractional other.
const nouns = [
  {
    one: 'word', other: 'words',
    pl: ['słowo', 'słowa', 'słów', 'słowa'],
    uk: ['слово', 'слова', 'слів', 'слова'],
    ru: ['слово', 'слова', 'слов', 'слова'],
  },
  {
    one: 'dictation', other: 'dictations',
    pl: ['dyktowanie', 'dyktowania', 'dyktowań', 'dyktowania'],
    uk: ['диктування', 'диктування', 'диктувань', 'диктування'],
    ru: ['диктовка', 'диктовки', 'диктовок', 'диктовки'],
  },
  {
    one: 'match', other: 'matches',
    pl: ['wynik', 'wyniki', 'wyników', 'wyniku'],
    uk: ['збіг', 'збіги', 'збігів', 'збігу'],
    ru: ['совпадение', 'совпадения', 'совпадений', 'совпадения'],
  },
  {
    one: 'recent dictation', other: 'recent dictations',
    pl: ['ostatnie dyktowanie', 'ostatnie dyktowania', 'ostatnich dyktowań', 'ostatniego dyktowania'],
    uk: ['недавнє диктування', 'недавні диктування', 'недавніх диктувань', 'недавнього диктування'],
    ru: ['недавняя диктовка', 'недавние диктовки', 'недавних диктовок', 'недавней диктовки'],
  },
  {
    one: 'loose thread', other: 'loose threads',
    pl: ['niedokończony wątek', 'niedokończone wątki', 'niedokończonych wątków', 'niedokończonego wątku'],
    uk: ['незавершена нитка', 'незавершені нитки', 'незавершених ниток', 'незавершеної нитки'],
    ru: ['требует проверки', 'требуют проверки', 'требуют проверки', 'требуют проверки'],
  },
] as const;
// Expected category indexes are explicit, not derived from the formatter's rule selection.
const quantities = [
  [0, 2, 2], [1, 0, 0], [2, 1, 1], [4, 1, 1], [5, 2, 2],
  [11, 2, 2], [12, 2, 2], [13, 2, 2], [14, 2, 2],
  [21, 2, 0], [22, 1, 1], [101, 2, 0],
  [0.5, 3, 3], [1.5, 3, 3], [2.1, 3, 3], [22.2, 3, 3],
] as const;
const found = (locale: typeof locales[number], value: number, formatted: string) => locale === 'pl'
  ? value === 1 ? `Znaleziono ${formatted} dyktowanie.` : `Znalezione dyktowania: ${formatted}.`
  : locale === 'uk' ? `Знайдено диктувань: ${formatted}.` : `Найдено диктовок: ${formatted}.`;


describe('Slavic cardinal rendering', () => {
  describe.each(locales)('%s actual WordIndex filtered counts', (locale) => {
    it.each([
      [1, 'słowo', 'слово', 'слово'], [2, 'słowa', 'слова', 'слова'], [5, 'słów', 'слів', 'слов'],
      [21, 'słów', 'слово', 'слово'], [22, 'słowa', 'слова', 'слова'], [25, 'słów', 'слів', 'слов'],
    ] as const)('keeps the standalone cardinal phrase grammatical at total %i', (total, polish, ukrainian, russian) => {
      setLanguage(locale);
      const opaque = 'needle {word} $&';
      const view = (query: string) => <WordIndex words={[opaque]} forms={new Map()} total={total} query={query}
        onQuery={() => {}} onEdit={() => {}} onDelete={() => {}} />;
      const { container, rerender } = render(view('needle'));
      const phrase = `${total} ${{ pl: polish, uk: ukrainian, ru: russian }[locale]}`;
      const expected = locale === 'pl' ? `Wyświetlono: 1; łącznie: ${phrase}`
        : locale === 'uk' ? `Показано: 1; загалом: ${phrase}` : `Показано: 1; всего: ${phrase}`;
      expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(expected);
      expect(container.querySelector('.term-row__word strong')?.textContent).toBe(opaque);
      rerender(view(''));
      expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(phrase);
    });
  });

  it('uses Polish few for two dictations in the formatter and actual History day heading', () => {
    setLanguage('pl');
    expect(count(2, 'dictation', 'dictations')).toBe('2 dyktowania');
    render(<HistoryDayHead group={{ key: '2026-12-07', label: 'Dzień', records: records(2) }} />);
    expect(screen.getByRole('heading', { name: 'Dzień' }).parentElement).toHaveTextContent('2 dyktowania ·');
  });

  describe.each(locales)('%s noun forms', (locale) => {
    it.each(nouns)('renders $one across integer and fractional categories', (noun) => {
      setLanguage(locale);
      for (const [value, polishCategory, easternCategory] of quantities) {
        const category = locale === 'pl' ? polishCategory : easternCategory;
        const formatted = new Intl.NumberFormat(locale).format(value);
        expect(count(value, noun.one, noun.other), `${locale}/${noun.one}/${value}`).toBe(`${formatted} ${noun[locale][category]}`);
      }
    });
  });

  it('updates the actual History day heading across live language changes', () => {
    render(<HistoryDayHead group={{ key: '2026-12-07', label: 'Synthetic day', records: records(2) }} />);
    const heading = screen.getByRole('heading', { name: 'Synthetic day' }).parentElement;
    for (const [locale, phrase] of [['pl', '2 dyktowania'], ['uk', '2 диктування'], ['ru', '2 диктовки'], ['en', '2 dictations']] as const) {
      act(() => setLanguage(locale));
      expect(heading).toHaveTextContent(`${phrase} ·`);
    }
  });

  it.each(locales)('keeps complete %s found-message templates grammatical, including count-neutral labels', (locale) => {
    setLanguage(locale);
    for (const [value] of quantities) {
      expect(countMessage(value, '{count} dictation found.', '{count} dictations found.')).toBe(found(locale, value, new Intl.NumberFormat(locale).format(value)));
    }
  });

  it.each(locales)('renders %s recent, match and found counts through the actual Recall producer', (locale) => {
    setLanguage(locale);
    const view = (length: number) => <Recall records={records(length)} now={() => NOW}
      onCopy={() => {}} onShow={() => {}} onNavigate={() => {}} />;
    const { container, rerender } = render(view(2));
    const field = screen.getByRole('combobox');
    fireEvent.focus(field);
    const live = container.querySelector('[aria-live="polite"]');
    expect(live).toHaveTextContent(`2 ${nouns[3][locale][1]}.`);
    fireEvent.change(field, { target: { value: 'needle' } });
    expect(container.querySelector('.recall__label')).toHaveTextContent(`2 ${nouns[2][locale][1]}`);
    expect(live).toHaveTextContent(found(locale, 2, '2'));
    // The actual transcript is opaque even when it resembles interpolation syntax.
    expect(container.querySelector('.recall__words')?.textContent).toBe('needle {word} $& 0');
    rerender(view(1));
    expect(live).toHaveTextContent(found(locale, 1, '1'));
    expect(container.querySelector('.recall__label')).toHaveTextContent(`1 ${nouns[2][locale][0]}`);
    // Found count is the full result set, not the capped visible option count.
    rerender(view(22));
    expect(live).toHaveTextContent(found(locale, 22, '22'));
    expect(screen.getAllByRole('option').length).toBeLessThan(22);
    fireEvent.change(field, { target: { value: '' } });
    expect(live).toHaveTextContent(`5 ${nouns[3][locale][2]}.`);
    fireEvent.change(field, { target: { value: 'absent-query' } });
    expect(live).toHaveTextContent(t('No dictations match.'));
  });

  it.each(locales)('matches both canonical keys exactly before using %s noun forms', (locale) => {
    setLanguage(locale);
    for (const [one, other] of [
      ['word', 'matches'], ['dictation', 'words'], ['future noun', 'words'],
      ['word', 'future nouns'], ['word', 'words '], [' word', 'words'],
      ['constructor', 'toString'], ['__proto__', 'Future {word} $& {count}'],
    ]) {
      for (const value of [1, 2, 22]) {
        const key = new Intl.PluralRules(locale).select(value) === 'one' ? one : other;
        expect(count(value, one, other)).toBe(`${new Intl.NumberFormat(locale).format(value)} ${t(key)}`);
      }
    }
    const singular = 'Future one {count} {word} {constructor} $&';
    const plural = 'Future many {count} {word} {constructor} $&';
    expect(countMessage(1, singular, plural)).toBe('Future one 1 {word} {constructor} $&');
    expect(countMessage(2, singular, plural)).toBe('Future many 2 {word} {constructor} $&');
  });

  it('keeps regional numeric preferences while selecting the catalog cardinal category', () => {
    const tag = 'ru-Cyrl-KZ-u-nu-arab';
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([tag]);
    setLanguage('ru');
    const formatted = new Intl.NumberFormat(tag).format(1234.5);
    expect(count(1234.5, 'word', 'words')).toBe(`${formatted} слова`);
    expect(countMessage(1234.5, '{count} dictation found.', '{count} dictations found.')).toBe(`Найдено диктовок: ${formatted}.`);
  });

  it.each(legacyOneOther)('preserves the original %s one/other translator and numeric behavior', (locale) => {
    setLanguage(locale);
    for (const noun of nouns) {
      for (const [value] of quantities) {
        const key = new Intl.PluralRules(locale).select(value) === 'one' ? noun.one : noun.other;
        expect(count(value, noun.one, noun.other)).toBe(`${new Intl.NumberFormat(formattingLocale()).format(value)} ${t(key)}`);
        const message = new Intl.PluralRules(locale).select(value) === 'one' ? '{count} dictation found.' : '{count} dictations found.';
        expect(countMessage(value, '{count} dictation found.', '{count} dictations found.')).toBe(t(message, { count: new Intl.NumberFormat(formattingLocale()).format(value) }));
      }
    }
  });
});
