// Pasted (PR #204) is a clean ⌘V paste that restored the clipboard. Inserted (typed and read
// back) no longer happens in practice, so since 2026-11-29 Pasted ties Inserted's solid green
// knot everywhere knots appear: History rows, Home's Earlier rows, key and weft, and Recall.
// Only the knot is shared. The words still say Pasted (badge, Recording details, screen-reader
// names, Home's key), never Inserted. It is success everywhere: never a loose thread, never a
// caution. Rows saved before Pasted existed stay Unverified.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { useApp } from '../../src/app/AppContext';
import { RecallLeaf } from '../../src/app/shell/RecallLeaf';
import { Sidebar } from '../../src/app/shell/Sidebar';
import type { DictationRecord, HistoryStatus } from '../../src/domain/types';
import { History } from '../../src/features/history/History';
import { looseThreads } from '../../src/features/history/historyLoom';
import { Home } from '../../src/features/home/Home';
import type { UseDogfoodCaptureResult } from '../../src/services/stt/useDogfoodCapture';
import { renderWithApp } from './testUtils';

const STYLES = join(__dirname, '../../src/styles');
const plain = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '');
const css = (name: string) => plain(readFileSync(join(STYLES, name), 'utf8'));
// Local early afternoon, so the runs fall on one local day in any time zone.
const NOON = () => new Date(2026, 10, 26, 14).getTime();

let serial = 0;
const record = (status: HistoryStatus, minutesAgo: number): DictationRecord => ({
  createdAt: NOON() - minutesAgo * 60_000, durationSeconds: 4, id: `synthetic-pasted-${serial++}`, model: null,
  recoveryExpiresAt: status === 'failed' ? NOON() + 600_000 : null, status, style: 'formal',
  text: `Synthetic ${status} line ${serial}.`,
});
/** A day as it now looks on a Mac: mostly clean pastes, with one of each other outcome. */
const pastedDay = () => [
  record('pasted', 2), record('pasted', 6), record('inserted', 9), record('pasted', 12),
  record('copied', 15), record('failed', 18), record('unverified', 21), record('pasted', 24),
];

const dogfood = (): UseDogfoodCaptureResult => ({
  cancel: vi.fn(), captureState: { kind: 'idle' }, hudResult: null, intendedTarget: null, message: null,
  origin: null, phase: 'idle', scopeReady: false, hudReady: false, start: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn().mockResolvedValue(undefined), transcript: null,
});

function withRecords(ui: ReactNode, records: DictationRecord[]) {
  let api: ReturnType<typeof useApp> | null = null;
  function Probe() { api = useApp(); return null; }
  renderWithApp(<><Probe />{ui}</>, NOON);
  act(() => {
    api!.dispatch({ type: 'scenario-empty' });
    records.forEach((entry) => api!.dispatch({ record: entry, type: 'append-record' }));
  });
}
const sheets = readdirSync(STYLES).filter((name) => name.endsWith('.css'));

/** Loads knots.css into the page, so jsdom cascades each knot's declared tone and shape. */
const injected: HTMLStyleElement[] = [];
function withKnotStyles() {
  const style = document.createElement('style');
  style.textContent = readFileSync(join(STYLES, 'knots.css'), 'utf8');
  document.head.append(style);
  injected.push(style);
}
afterEach(() => { injected.splice(0).forEach((style) => style.remove()); });

/** What a knot is tied with: its tone, fill and line, as the cascade leaves them. */
const tie = (knot: Element | null) => {
  expect(knot, 'a knot').not.toBeNull();
  const style = getComputedStyle(knot!);
  return ['--knot-tone', 'background', 'border'].map((name) => `${name}: ${style.getPropertyValue(name).trim()}`);
};
/** Each Pasted knot is tied exactly as the Inserted one beside it: solid, in Inserted's --ok. */
function expectInsertedKnot(pasted: Element[], inserted: Element) {
  expect(pasted.length, 'Pasted knots').toBeGreaterThan(0);
  expect(tie(inserted)).toContain('--knot-tone: var(--ok)');
  for (const knot of pasted) {
    expect(knot).toHaveAttribute('data-status', 'pasted');
    expect(tie(knot)).toEqual(tie(inserted));
  }
}

describe('Pasted’s knot is Inserted’s', () => {
  const knots = css('knots.css');
  const rule = (sheet: string, selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(sheet)?.[1];
  };

  it('has no rule of its own: Pasted and Inserted both tie the base knot, solid in --ok', () => {
    const base = rule(knots, '.knot');
    expect(base).toContain('--knot-tone: var(--ok);');
    expect(base).toContain('background: var(--knot-tone);');
    for (const name of sheets) {
      expect(plain(readFileSync(join(STYLES, name), 'utf8')), name).not.toMatch(/data-status="(pasted|inserted)"/);
    }
    // Main's neutral Pasted chip keeps its own tone: only the knot is shared.
    expect(rule(css('ui-display.css'), '.badge--pasted')).toContain('color: var(--tag-fg);');
  });

  it('ties History’s Pasted rows as it ties the Inserted row', () => {
    withKnotStyles();
    withRecords(<History onToast={vi.fn()} />, pastedDay());
    const knot = (status: string) => [...document.querySelectorAll(`.history-row[data-status="${status}"] .ledger-knot`)];
    expectInsertedKnot(knot('pasted'), knot('inserted')[0]);
  });

  it('ties Home’s Pasted weft, Earlier rows and key as it ties Inserted', () => {
    withKnotStyles();
    withRecords(<Home dogfood={dogfood()} onToast={vi.fn()} />,
      [record('pasted', 2), record('inserted', 5), record('pasted', 8), record('copied', 11)]);
    const list = screen.getByRole('region', { name: 'Earlier dictations' });
    const inserted = list.querySelector('.recent-row[data-status="inserted"] > .knot')!;
    expectInsertedKnot([
      document.querySelector('.pick__weft > .knot')!,
      ...list.querySelectorAll('.recent-row[data-status="pasted"] > .knot'),
      ...list.querySelectorAll('.earlier__key .knot[data-status="pasted"]'),
    ], inserted);
    expect(tie(list.querySelector('.earlier__key .knot[data-status="inserted"]'))).toEqual(tie(inserted));
  });

  it('ties Recall’s Pasted entries as it ties the Inserted one', async () => {
    withKnotStyles();
    let api: ReturnType<typeof useApp> | null = null;
    function Probe() { api = useApp(); return null; }
    const user = userEvent.setup();
    renderWithApp(<><Probe /><App /></>, NOON);
    await user.click(screen.getByRole('button', { name: 'Set up later' }));
    act(() => {
      api!.dispatch({ type: 'scenario-empty' });
      pastedDay().forEach((entry) => api!.dispatch({ record: entry, type: 'append-record' }));
    });
    await user.click(screen.getByRole('combobox', { name: 'Recall what you said' }));
    await user.keyboard('synthetic');
    const knot = (status: string) => [...document.querySelectorAll(`.recall__opt[data-status="${status}"] .recall__knot`)];
    expectInsertedKnot(knot('pasted'), knot('inserted')[0]);
    // Recall still names each entry Pasted in words, never Inserted.
    for (const option of document.querySelectorAll('.recall__opt[data-status="pasted"]')) {
      expect(option).toHaveTextContent(/, pasted$/);
      expect(option).not.toHaveTextContent(/inserted/i);
    }
  });

  it('reads Inserted’s green at 3:1 or better in both themes, on every surface a Pasted knot sits on', () => {
    const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lum = (hex: string) => rgb(hex).reduce((sum, c, n) => sum + [0.2126, 0.7152, 0.0722][n] * lin(c), 0);
    const ratio = (a: string, b: string) => { const [lo, hi] = [lum(a), lum(b)].sort((x, y) => x - y); return (hi + .05) / (lo + .05); };
    const tokens = css('tokens.css');
    const block = (sheet: string, start: string) => sheet.slice(sheet.indexOf(start), sheet.indexOf('}', sheet.indexOf(start)));
    const value = (body: string, name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6});`).exec(body)?.[1];
    const themes = {
      // Dark: the page root, then the stage and rail scopes (History, Home's weft, Recall).
      dark: {
        surfaces: ['#0b0b10', '#121219', '#111118', '#14141c', '#17171f', '#1a1a23', '#222a1d'], // last: Recall's selected option
        tones: [value(block(tokens, ':root {'), '--ok'), value(block(css('stage.css'), '.stage {'), '--ok'), value(block(css('rail.css'), '.guided-rail {'), '--ok')],
      },
      // Light: the root, then daylight's frame and page scopes.
      light: {
        surfaces: ['#f7f9fb', '#eef1f5', '#ffffff', '#f1f4f7', '#e4e8ee', '#eef3e6'], // last: Recall's selected option
        tones: [value(block(tokens, '[data-appearance-resolved="light"] {'), '--ok'), value(block(css('daylight.css'), '.main .home-page) {'), '--ok')],
      },
    };
    for (const [theme, { surfaces, tones }] of Object.entries(themes)) {
      for (const tone of tones) {
        expect(tone, `${theme} --ok`).toMatch(/^#[0-9a-f]{6}$/);
        for (const surface of surfaces) {
          expect(ratio(tone!, surface), `${theme} ${tone} on ${surface}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
});

describe('Pasted is success', () => {
  it('never counts as a loose thread on the rail', () => {
    expect(looseThreads(pastedDay())).toEqual({ failed: 1, unverified: 1 });
    expect(looseThreads([record('pasted', 1), record('pasted', 2)])).toEqual({ failed: 0, unverified: 0 });

    withRecords(<Sidebar onNavigate={() => {}} onReset={() => {}} screen="history" shortcut="Control+Shift+Space" status="Ready" />,
      [record('pasted', 2), record('pasted', 5), record('pasted', 9)]);
    const card = screen.getByRole('button', { name: /^Today: 3 dictations, \d+ words$/ });
    expect(card.querySelector('.rail-today__loose')).toBeNull();
  });

  it('counts only the failed and unverified runs of a mixed day as loose', () => {
    withRecords(<Sidebar onNavigate={() => {}} onReset={() => {}} screen="history" shortcut="Control+Shift+Space" status="Ready" />, pastedDay());
    const card = screen.getByRole('button', { name: /^Today: 8 dictations, \d+ words, 2 loose threads$/ });
    expect(card.querySelector('.rail-today__loose')).toHaveTextContent('2 loose threads');
  });

  it('names a Pasted row Pasted, never Inserted or Unverified, with no caution', async () => {
    const user = userEvent.setup();
    withRecords(<History onToast={vi.fn()} />, pastedDay());
    const rows = screen.getAllByRole('article').filter((row) => row.dataset.status === 'pasted');
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      const stamp = within(row).getByRole('button', { name: /^Recording details/ });
      expect(stamp).toHaveAccessibleName(/, Pasted$/);
      expect(stamp).not.toHaveAccessibleName(/Inserted|Unverified/);
      expect(stamp).toHaveAttribute('title', 'Recording details · Pasted');
      expect(stamp.querySelector('.knot')).toHaveAttribute('data-status', 'pasted');
      expect(row.querySelector('.recovery-state, .sr-only')).toBeNull();
      expect(row).not.toHaveTextContent(/not verified|Check the field|couldn’t confirm/i);
    }
    // Recording details still say Pasted in words, though the knot is Inserted's.
    const stamp = within(rows[0]).getByRole('button', { name: /^Recording details/ });
    await user.click(stamp);
    const slip = within(rows[0]).getByRole('region', { name: /^Recording details at / });
    expect(within(slip).getByText('Pasted')).toBeInTheDocument();
    expect(slip).not.toHaveTextContent(/Inserted/);
  });

  it('keeps a row saved before Pasted existed as Unverified, with its hollow bead and caution', () => {
    withRecords(<History onToast={vi.fn()} />, [record('unverified', 4), record('pasted', 8)]);
    const legacy = screen.getAllByRole('article').find((row) => row.dataset.status === 'unverified')!;
    expect(within(legacy).getByRole('button', { name: /^Recording details/ })).toHaveAccessibleName(/, Unverified$/);
    expect(legacy.querySelector('.knot')).toHaveAttribute('data-status', 'unverified');
    expect(within(legacy).getByText('Input not verified. Inspect before copying or retrying.')).toBeInTheDocument();
  });

  it('names Home’s Pasted weft, Earlier rows and key Pasted, and the reader adds no caution', async () => {
    const user = userEvent.setup();
    withRecords(<Home dogfood={dogfood()} onToast={vi.fn()} />,
      [record('pasted', 2), record('pasted', 5), record('inserted', 8), record('unverified', 11)]);
    expect(document.querySelector('.pick__weft > .knot')).toHaveAttribute('data-status', 'pasted');
    const pick = screen.getByRole('region', { name: 'Last dictation' });
    expect(within(pick).getByText('Pasted')).toHaveClass('badge', 'badge--pasted');
    const list = screen.getByRole('region', { name: 'Earlier dictations' });
    const pasted = list.querySelector<HTMLElement>('.recent-row[data-status="pasted"]')!;
    expect(pasted.querySelector(':scope > .knot')).toHaveAttribute('data-status', 'pasted');
    expect(within(pasted).getByText('Pasted')).toHaveClass('sr-only');
    expect(pasted).not.toHaveTextContent(/Inserted/);
    // The key still counts Pasted and Inserted in their own words, though their knots match.
    const key = list.querySelector('.earlier__key')!;
    expect(key.querySelector('[data-status="pasted"]')).toHaveTextContent(/^1 pasted$/);
    expect(key).toHaveTextContent('1 unverified · Couldn’t confirm it was typed.1 pasted1 inserted');
    await user.click(within(pick).getByRole('button', { name: 'Read in full' }));
    const reader = within(screen.getByRole('dialog', { name: 'Recent dictations' }));
    expect(reader.getByText('Pasted')).toHaveClass('badge--pasted');
    expect(reader.queryByText(/check the destination/i)).toBeNull();
  });

  it('shows Recall’s leaf for a Pasted passage with its badge and no caution', () => {
    render(<RecallLeaf count={1} index={0} onCopy={() => {}} onShow={() => {}} query="" record={record('pasted', 3)} terms={[]} />);
    const leaf = screen.getByRole('region', { name: 'Passage preview' });
    expect(within(leaf).getByText('Pasted')).toHaveClass('badge--pasted');
    expect(leaf.querySelector('.recall-leaf__caution')).toBeNull();
  });
});
