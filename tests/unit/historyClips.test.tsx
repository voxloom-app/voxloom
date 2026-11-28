import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useApp } from '../../src/app/AppContext';
import { createRecords } from '../../src/domain/fixtures';
import type { DictationRecord } from '../../src/domain/types';
import { canClip } from '../../src/features/history/ClippingSheet';
import { History } from '../../src/features/history/History';
import { renderWithApp } from './testUtils';

const rows = () => screen.getAllByRole('article');
const review = () => screen.getByRole('button', { name: /^Open clipping sheet/ });
const clip = (row: HTMLElement) => within(row).getByRole('button', { name: /^Clip passage/ });

describe('History clipping sheet', () => {
  it('keeps clips through filters, previews oldest first, and copies only on request', async () => {
    const user = userEvent.setup();
    renderWithApp(<History onToast={vi.fn()} />);
    const [newer, older, failed] = rows();
    const texts = [older, newer].map((row) => within(row).getByRole('heading').textContent!);
    expect(within(failed).queryByRole('button', { name: /^Clip passage/ })).toBeNull();
    await user.click(clip(newer));
    expect(clip(newer)).toHaveAttribute('aria-pressed', 'true');
    await user.click(clip(older));
    await user.click(screen.getByRole('radio', { name: /^Failed \d+$/ }));
    expect(rows()).toHaveLength(1);
    const opener = review();
    expect(opener).toHaveAccessibleName(/2 passages/);
    await user.click(opener);
    const sheet = screen.getByRole('dialog', { name: 'Clipping sheet' });
    const passages = within(sheet).getAllByRole('listitem');
    expect(passages.map((li) => li.querySelector('p')?.textContent)).toEqual(texts);
    expect(await navigator.clipboard.readText()).toBe('');
    await user.click(within(sheet).getByRole('button', { name: 'Copy passages' }));
    expect(await navigator.clipboard.readText()).toBe(texts.join('\n\n'));
    await user.keyboard('{Escape}');
    expect(opener).toHaveFocus();
  });

  it('takes unverified passages, even ones that may have been inserted, but not failures or empty text', () => {
    const [sample] = createRecords(100_000);
    expect(canClip({ ...sample, text: ' \n ' })).toBe(false);
    expect(canClip({ ...sample, status: 'failed' })).toBe(false);
    expect(canClip({ ...sample, status: 'unverified' })).toBe(true);
    expect(canClip({ ...sample, mayHaveInserted: { copied: true }, status: 'unverified' })).toBe(true);
    expect(canClip({ ...sample, status: 'unverified', text: ' ' })).toBe(false);
  });

  it('clips Unverified rows into the sheet as plain passages, and leaves each row its own note', async () => {
    const user = userEvent.setup();
    const now = 1_800_000_000_000;
    const base = { durationSeconds: 4, model: null, recoveryExpiresAt: null, style: 'formal' } as const;
    const synthetic: DictationRecord[] = [
      { ...base, createdAt: now - 30 * 60_000, id: 'synthetic-unverified-a', status: 'unverified', text: 'Water the fern on the north sill.' },
      { ...base, createdAt: now - 20 * 60_000, id: 'synthetic-unverified-b', mayHaveInserted: { copied: true }, status: 'unverified', text: 'Bring the blue folder to the porch.' },
      { ...base, createdAt: now - 10 * 60_000, id: 'synthetic-failed', status: 'failed', text: 'Label the spare keys by colour.' },
    ];
    let api: ReturnType<typeof useApp> | null = null;
    function Probe() { api = useApp(); return null; }
    renderWithApp(<><Probe /><History onToast={vi.fn()} /></>, () => now);
    act(() => {
      api!.dispatch({ type: 'scenario-empty' });
      synthetic.forEach((record) => api!.dispatch({ record, type: 'append-record' }));
    });
    const [failed, maybe, unverified] = rows();
    // Unverified rows alone are enough to offer the sheet; the failed row gets no tab.
    expect(review()).toHaveAccessibleName('Open clipping sheet, 0 passages');
    expect(within(failed).queryByRole('button', { name: /^Clip passage/ })).toBeNull();
    await user.click(clip(maybe));
    await user.click(clip(unverified));
    expect(clip(maybe)).toHaveAttribute('aria-pressed', 'true');
    // Each row keeps its own caution and actions in History.
    expect(within(unverified).getByText('Input not verified. Inspect before copying or retrying.')).toHaveClass('sr-only');
    expect(within(maybe).getByText(/^May have been inserted \(also copied\)/)).toBeInTheDocument();
    expect(within(maybe).getByText('Also copied')).toBeInTheDocument();
    expect(within(maybe).getByRole('button', { name: 'Copy transcript' })).toBeInTheDocument();
    await user.click(review());
    const sheet = screen.getByRole('dialog', { name: 'Clipping sheet' });
    const passages = within(sheet).getAllByRole('listitem');
    expect(passages.map((li) => li.querySelector('p')?.textContent)).toEqual([synthetic[0].text, synthetic[1].text]);
    // In the sheet they are just words: no status, caution or badge travels with them.
    expect(within(sheet).queryByText(/unverified|inserted|also copied/i)).toBeNull();
    expect(sheet.querySelector('.badge, .ledger-knot, [data-status]')).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'Copy passages' }));
    expect(await navigator.clipboard.readText()).toBe(`${synthetic[0].text}\n\n${synthetic[1].text}`);
  });

  it('reports a clipboard failure in the sheet without discarding clips or retrying', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Unavailable'));
    renderWithApp(<History onToast={vi.fn()} />);
    await user.click(clip(rows()[0]));
    await user.click(review());
    const sheet = screen.getByRole('dialog', { name: 'Clipping sheet' });
    await user.click(within(sheet).getByRole('button', { name: 'Copy passages' }));
    expect(within(sheet).getByRole('status')).toHaveTextContent('Couldn’t copy. Your selection is still here.');
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(1);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('unclips without modifying History, and cannot copy a deleted passage', async () => {
    const user = userEvent.setup();
    renderWithApp(<History onToast={vi.fn()} />);
    await user.click(clip(rows()[0]));
    await user.click(clip(rows()[0]));
    expect(clip(rows()[0])).toHaveAttribute('aria-pressed', 'false');
    expect(rows()).toHaveLength(6);
    await user.click(clip(rows()[0]));
    fireEvent.click(within(rows()[0]).getByRole('button', { name: 'Delete transcript' }));
    await user.click(review());
    const sheet = screen.getByRole('dialog', { name: 'Clipping sheet' });
    expect(within(sheet).queryAllByRole('listitem')).toHaveLength(0);
    expect(within(sheet).getByRole('button', { name: 'Copy passages' })).toBeDisabled();
  });
});
