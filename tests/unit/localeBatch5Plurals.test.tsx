import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Recall } from '../../src/app/shell/Recall';
import type { DictationRecord } from '../../src/domain/types';
import { WordIndex } from '../../src/features/dictionary/WordIndex';
import { HistoryDayHead } from '../../src/features/history/HistoryDayHead';
import { count, countMessage } from '../../src/i18n/format';
import { setLanguage } from '../../src/i18n/locale';

const NOW = new Date(2026, 11, 8, 12).getTime();
const records = (length: number): DictationRecord[] => Array.from({ length }, (_, index) => ({
  id: `batch5-count-${index}`, createdAt: NOW - index, durationSeconds: 1,
  model: null, recoveryExpiresAt: null, status: 'copied', style: 'casual',
  text: `needle {word} $& ${index}`,
}));
const cases = {
  id: { tag: 'id-ID-u-nu-latn', word: 'kata', dictation: 'dikte', recent: 'dikte terbaru', match: 'hasil yang cocok', loose: 'dikte perlu diperiksa',
    found: (n: string) => `${n} dikte ditemukan.`, filtered: (n: string, shown: string) => `${shown} dari ${n} kata` },
  hi: { tag: 'hi-IN-u-nu-deva', word: 'शब्द', dictation: 'श्रुतलेख', recent: 'हालिया श्रुतलेख', match: 'मिलान', loose: 'जाँच योग्य श्रुतलेख',
    found: (n: string) => `मिले श्रुतलेख: ${n}।`, filtered: (n: string, shown: string) => `दिखाए गए: ${shown} · कुल: ${n} शब्द` },
  bn: { tag: 'bn-BD-u-nu-beng', word: 'শব্দ', dictation: 'ডিক্টেশন', recent: 'সাম্প্রতিক ডিক্টেশন', match: 'মিল', loose: 'অমীমাংসিত ডিক্টেশন',
    found: (n: string) => `${n}টি ডিক্টেশন পাওয়া গেছে।`, filtered: (n: string, shown: string) => `দেখানো: ${shown} · মোট: ${n} শব্দ` },
  'pa-Guru': { tag: 'pa-Guru-PK-u-nu-guru', word: 'ਸ਼ਬਦ', dictation: 'ਲਿਖਵਾਈਆਂ', recent: 'ਹਾਲੀਆ ਲਿਖਵਾਈਆਂ', match: 'ਮੇਲ', loose: 'ਅਧੂਰੇ ਧਾਗੇ',
    found: (n: string) => `${n} ਲਿਖਵਾਈਆਂ ਲੱਭੀਆਂ।`, filtered: (n: string, shown: string) => `ਦਿਖਾਏ ਗਏ: ${shown} · ਕੁੱਲ: ${n} ਸ਼ਬਦ` },
} as const;
const locales = Object.keys(cases) as (keyof typeof cases)[];

afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

describe('batch 5 count composition through existing formatters and real producers', () => {
  it.each(locales)('selects %s cardinal categories explicitly, including zero and fractions', locale => {
    setLanguage(locale);
    for (const value of [0, 0.5, 1, 1.5, 2, 5, 21, 1234.5]) {
      const one = locale === 'hi' || locale === 'bn' ? value <= 1 : locale === 'pa-Guru' ? value === 0 || value === 1 : false;
      const formatted = new Intl.NumberFormat(cases[locale].tag).format(value);
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue([cases[locale].tag]);
      expect(count(value, 'future one', 'future other')).toBe(`${formatted} future ${one ? 'one' : 'other'}`);
      expect(countMessage(value, 'Future one {count}', 'Future other {count}')).toBe(`Future ${one ? 'one' : 'other'} ${formatted}`);
      expect(count(value, 'word', 'words')).toBe(`${formatted} ${cases[locale].word}`);
    }
  });

  it.each(locales)('keeps %s full count frames and the displayed transcript opaque', locale => {
    const c = cases[locale];
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([c.tag]);
    setLanguage(locale);
    const numeric = new Intl.NumberFormat(c.tag).format(2);
    expect(count(2, 'dictation', 'dictations')).toBe(`${numeric} ${c.dictation}`);
    expect(count(2, 'recent dictation', 'recent dictations')).toBe(`${numeric} ${c.recent}`);
    expect(count(2, 'loose thread', 'loose threads')).toBe(`${numeric} ${c.loose}`);
    expect(countMessage(2, '{count} dictation found.', '{count} dictations found.')).toBe(c.found(numeric));
    const view = (length: number) => <Recall records={records(length)} now={() => NOW} onCopy={() => {}} onShow={() => {}} onNavigate={() => {}} />;
    const { container, rerender } = render(view(2));
    const field = screen.getByRole('combobox');
    fireEvent.focus(field);
    const live = container.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toBe(`${numeric} ${c.recent}.`);
    fireEvent.change(field, { target: { value: 'needle' } });
    expect(container.querySelector('.recall__label')?.textContent).toBe(`${numeric} ${c.match}`);
    expect(live?.textContent).toBe(c.found(numeric));
    expect(container.querySelector('.recall__words')?.textContent).toBe('needle {word} $& 0');
    rerender(view(22));
    expect(live?.textContent).toBe(c.found(new Intl.NumberFormat(c.tag).format(22)));
    expect(screen.getAllByRole('option').length).toBeLessThan(22);
  });

  it.each(locales)('renders %s filtered dictionary composition without changing words', locale => {
    const c = cases[locale];
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([c.tag]);
    setLanguage(locale);
    const opaque = 'Home {word} $&';
    const view = (query: string) => <WordIndex words={[opaque]} forms={new Map()} total={2} query={query} onQuery={() => {}} onEdit={() => {}} onDelete={() => {}} />;
    const { container, rerender } = render(view('Home'));
    const n = new Intl.NumberFormat(c.tag).format(2);
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(c.filtered(n, new Intl.NumberFormat(c.tag).format(1)));
    expect(container.querySelector('.term-row__word strong')?.textContent).toBe(opaque);
    rerender(view(''));
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe(`${n} ${c.word}`);
  });

  it('updates the same History heading in all four locales and restores English', () => {
    render(<HistoryDayHead group={{ key: '2026-12-08', label: 'Synthetic day', records: records(2) }} />);
    const heading = screen.getByRole('heading', { name: 'Synthetic day' }).parentElement;
    for (const locale of locales) {
      const c = cases[locale];
      vi.spyOn(navigator, 'languages', 'get').mockReturnValue([c.tag]);
      act(() => setLanguage(locale));
      expect(heading).toHaveTextContent(`${new Intl.NumberFormat(c.tag).format(2)} ${c.dictation} ·`);
    }
    act(() => setLanguage('en'));
    expect(heading).toHaveTextContent('2 dictations ·');
  });
});
