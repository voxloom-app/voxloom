import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { count } from '../../src/i18n/format';
import { setLanguage } from '../../src/i18n/locale';
import { WordIndex } from '../../src/features/dictionary/WordIndex';
import { HistoryDayHead } from '../../src/features/history/HistoryDayHead';
import { Recall } from '../../src/app/shell/Recall';
import type { DictationRecord } from '../../src/domain/types';

const pairs = [
  ['word', 'words', 'كلمة', 'كلمتان', 'كلمات'],
  ['dictation', 'dictations', 'إملاء', 'إملاءان', 'إملاءات'],
  ['match', 'matches', 'نتيجة مطابقة', 'نتيجتان مطابقتان', 'نتائج مطابقة'],
  ['recent dictation', 'recent dictations', 'إملاء حديث', 'إملاءان حديثان', 'إملاءات حديثة'],
  ['loose thread', 'loose threads', 'خيط غير موصول', 'خيطان غير موصولين', 'خيوط غير موصولة'],
] as const;
afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });
it.each(pairs)('Arabic %s counts use all six cardinal categories, not only one/other', (one, other, singular, dual, plural) => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ar-EG-u-nu-arab']);
  setLanguage('ar');
  for (const [n, form] of [[0, plural], [1, singular], [2, dual], [3, plural], [11, singular], [100, singular], [0.5, singular]] as const) {
    expect(count(n, one, other)).toBe(`${new Intl.NumberFormat('ar-EG-u-nu-arab').format(n)} ${form}`);
  }
  expect(count(2, 'future one', 'future other')).toBe('٢ future other');
});
it('Arabic dual counts reach the real dictionary, History and Recall producers without changing user words', () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ar-EG']);
  setLanguage('ar');
  const opaque = 'Home {word} $&';
  const { container, unmount } = render(<WordIndex words={[opaque, 'Other']} forms={new Map()} total={2} query="" onQuery={() => {}} onEdit={() => {}} onDelete={() => {}} />);
  expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe('٢ كلمتان');
  expect(container.querySelector('.term-row__word strong')?.textContent).toBe(opaque);
  unmount();
  const records: DictationRecord[] = [0, 1].map(index => ({ id: `synthetic-${index}`, createdAt: 1_800_000_000_000, durationSeconds: 1, model: null,
    recoveryExpiresAt: null, status: 'copied', style: 'casual', text: opaque }));
  const history = render(<HistoryDayHead group={{ key: 'synthetic', label: 'Synthetic day', records }} />);
  expect(history.container.textContent).toContain('٢ إملاءان ·');
  history.unmount();
  const recall = render(<Recall records={records} now={() => 1_800_000_000_000} onCopy={() => {}} onShow={() => {}} onNavigate={() => {}} />);
  act(() => fireEvent.focus(screen.getByRole('combobox')));
  expect(recall.container.querySelector('[aria-live="polite"]')?.textContent).toBe('٢ إملاءان حديثان.');
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Home' } });
  expect(recall.container.querySelector('.recall__label')?.textContent).toBe('٢ نتيجتان مطابقتان');
});
