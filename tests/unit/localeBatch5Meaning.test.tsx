import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../../src/app/AppContext';
import type { DictationRecord } from '../../src/domain/types';
import { WordIndex } from '../../src/features/dictionary/WordIndex';
import { formsByWord } from '../../src/features/dictionary/spellingForms';
import { DictationReader } from '../../src/features/home/DictationReader';
import { setLanguage } from '../../src/i18n/locale';

const record: DictationRecord = {
  id: 'meaning-reader', createdAt: new Date(2026, 11, 8, 12).getTime(), durationSeconds: 3,
  model: null, recoveryExpiresAt: null, status: 'copied', style: 'casual', text: 'Home {word} $&',
};
afterEach(() => { setLanguage('en'); vi.restoreAllMocks(); });

describe('batch 5 reviewed meaning corrections', () => {
  it('says the canonical Punjabi spelling replaces the forms the real matcher restores', () => {
    const words = ['VoxLoom', 'Home {word} $&'];
    const forms = formsByWord(words);
    expect(forms.get('VoxLoom')).toContain('vox loom');
    const { container } = render(<WordIndex words={words} forms={forms} total={words.length} query="" onQuery={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    const row = container.querySelector('.term-row__word');
    const spelling = row?.querySelector('strong');
    act(() => setLanguage('pa-Guru'));
    expect(spelling?.textContent).toBe('VoxLoom');
    expect(row?.querySelector('.term-row__replaces')?.textContent).toBe(`ਇਨ੍ਹਾਂ ਦੀ ਥਾਂ ਵਰਤਿਆ ਜਾਂਦਾ ਹੈ: ${forms.get('VoxLoom')!.join(', ')}`);
    expect(container.querySelectorAll('.term-row__word strong')[1]?.textContent).toBe(words[1]);
    act(() => setLanguage('en'));
    expect(row?.querySelector('strong')).toBe(spelling);
    expect(row?.querySelector('.term-row__replaces')?.textContent).toBe(`replaces ${forms.get('VoxLoom')!.join(', ')}`);
  });

  it('keeps Punjabi reader index before total in both the accessible position and visible folio', () => {
    const onTurn = vi.fn();
    const opener = document.createElement('button');
    render(<AppProvider><DictationReader record={record} index={0} count={3} onTurn={onTurn} opener={opener} onClose={() => {}} /></AppProvider>);
    const position = document.querySelector('#reader-position');
    const folio = document.querySelector('.reader__folio');
    act(() => setLanguage('pa-Guru'));
    expect(position?.textContent).toBe('ਲਿਖਵਾਈ 1 / 3');
    expect(folio?.querySelector('b')?.textContent).toBe('01');
    expect(folio?.querySelector('span[aria-hidden]')?.textContent).toBe('/ 03');
    expect(screen.getByRole('blockquote').textContent).toBe(record.text);
    act(() => setLanguage('en'));
    expect(position?.textContent).toBe('Dictation 1 of 3');
    expect(folio?.querySelector('span[aria-hidden]')?.textContent).toBe('of 03');
    expect(onTurn).not.toHaveBeenCalled();
  });
});
