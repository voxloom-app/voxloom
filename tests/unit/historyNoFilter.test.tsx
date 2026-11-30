import { readFileSync } from 'node:fs';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { useApp } from '../../src/app/AppContext';
import { unverifiedDay } from '../../src/dev/ScenarioPanel';
import { createRecords } from '../../src/domain/fixtures';
import { History } from '../../src/features/history/History';
import { renderWithApp } from './testUtils';

// Local early afternoon, so the fixture's runs fall on one local day in any time zone.
const NOON = () => new Date(2026, 10, 26, 14).getTime();
const ALL = createRecords(NOON()).length;
const rows = () => screen.queryAllByRole('article');
const currentScreen = () => within(screen.getByRole('navigation', { name: 'Voxloom screens' }))
  .getAllByRole('button').find((b) => b.getAttribute('aria-current') === 'page')?.getAttribute('aria-label');

/** History lands on every dictation: no status filter to preset, so nothing is hidden. */
function expectUnfilteredHistory(count = ALL) {
  expect(currentScreen()).toBe('History');
  const history = document.querySelector('section.history') as HTMLElement;
  expect(within(history).queryByRole('radiogroup')).toBeNull();
  expect(within(history).queryAllByRole('radio')).toHaveLength(0);
  expect(within(history).getAllByRole('article')).toHaveLength(count);
}

async function openApp() {
  let api: ReturnType<typeof useApp> | null = null;
  function Probe() { api = useApp(); return null; }
  const user = userEvent.setup();
  renderWithApp(<><Probe /><App /></>, NOON);
  await user.click(screen.getByRole('button', { name: 'Set up later' }));
  return { api: () => api!, user };
}

describe('History has no status filter (One Knot, 2026-11-29)', () => {
  it('shows every dictation with no filter group, chips or counts above the list', () => {
    renderWithApp(<History onToast={vi.fn()} />, NOON);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('radiogroup', { name: 'History status' })).toBeNull();
    expect(document.querySelector('.history-tools, .history-filter, .history-filter__count')).toBeNull();
    expect(rows()).toHaveLength(ALL);
    // Every outcome is on the page at once.
    expect(new Set(rows().map((row) => row.dataset.status))).toEqual(new Set(['inserted', 'pasted', 'copied', 'failed']));
  });

  it('clears the History query and restores every row on Escape, even from no results', async () => {
    const user = userEvent.setup();
    renderWithApp(<History onToast={vi.fn()} />, NOON);
    const search = screen.getByRole('searchbox', { name: 'Search history' });
    await user.type(search, 'pnpm');
    expect(rows()).toHaveLength(1);
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(rows()).toHaveLength(ALL);
    await user.type(search, 'zzz-no-match');
    expect(rows()).toHaveLength(0);
    expect(screen.getByText('No history matches this search')).toBeInTheDocument();
    expect(screen.getByText('Clear the search to see every dictation.')).toBeInTheDocument();
    expect(screen.queryByText(/filters|choose All/)).toBeNull();
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(rows()).toHaveLength(ALL);
  });

  it('leaves no filter styles behind', () => {
    for (const sheet of ['history.css', 'history-stage.css']) {
      expect(readFileSync(`src/styles/${sheet}`, 'utf8'), sheet).not.toMatch(/\.history-(tools|filter)/);
    }
  });
});

describe('every way into History still lands on all of it', () => {
  it('the rail’s Today card (with its loose threads) opens History unfiltered', async () => {
    const { user } = await openApp();
    await user.click(screen.getByRole('button', { name: /^Today: 6 dictations, .*1 loose thread$/ }));
    expectUnfilteredHistory();
  });

  it('Home’s View all opens History unfiltered', async () => {
    const { user } = await openApp();
    await user.click(screen.getByRole('button', { name: 'View all →' }));
    expectUnfilteredHistory();
  });

  it('Recall’s Show in History opens History unfiltered on the same entry', async () => {
    const { user } = await openApp();
    await user.click(screen.getByRole('combobox', { name: 'Recall what you said' }));
    await user.keyboard('rowan');
    await user.click(screen.getByRole('button', { name: /^Show in History/ }));
    expectUnfilteredHistory();
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-record', 'record-4'));
  });

  it('the ⌥2 shortcut opens History unfiltered', async () => {
    await openApp();
    fireEvent.keyDown(document, { altKey: true, code: 'Digit2', key: '™' });
    expectUnfilteredHistory();
  });

  it('the “38 unconfirmed runs” dev scenario shows all 38 runs, Unverified, on History', async () => {
    const { api, user } = await openApp();
    act(() => {
      api().dispatch({ type: 'scenario-empty' });
      unverifiedDay(NOON()).forEach((record) => api().dispatch({ record, type: 'append-record' }));
    });
    await user.click(screen.getByRole('button', { name: 'History' }));
    expectUnfilteredHistory(38);
    for (const row of rows()) expect(row).toHaveAttribute('data-status', 'unverified');
  });
});
