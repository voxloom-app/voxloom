import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { useApp } from '../../src/app/AppContext';
import { statusLabels } from '../../src/components/Badge';
import { unverifiedDay } from '../../src/dev/ScenarioPanel';
import { createRecords } from '../../src/domain/fixtures';
import type { DictationRecord, HistoryStatus } from '../../src/domain/types';
import { History } from '../../src/features/history/History';
import { Home } from '../../src/features/home/Home';
import type { UseDogfoodCaptureResult } from '../../src/services/stt/useDogfoodCapture';
import { renderWithApp } from './testUtils';

const STYLES = join(__dirname, '../../src/styles');
const css = (name: string) => readFileSync(join(STYLES, name), 'utf8');
const sheets = readdirSync(STYLES).filter((name) => name.endsWith('.css'));
const plain = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '');
// Local early afternoon, so the runs fall on one local day in any time zone.
const NOON = () => new Date(2026, 10, 26, 14).getTime();
const ORDER: HistoryStatus[] = ['inserted', 'pasted', 'copied', 'failed', 'unverified'];
const STATUSES = new Set<string>(ORDER);

let serial = 0;
const record = (status: HistoryStatus, minutesAgo: number, day = 26): DictationRecord => ({
  createdAt: new Date(2026, 10, day, 14).getTime() - minutesAgo * 60_000, durationSeconds: 4,
  id: `synthetic-${serial++}`, model: null, recoveryExpiresAt: status === 'failed' ? NOON() + 600_000 : null,
  status, style: 'formal', text: `Synthetic ${status} line ${serial}.`,
});
/** The design's mixed day: 8 inserted, 5 pasted, 2 copied, 1 failed and 3 unverified. */
const mixedDay = () => [
  ...Array.from({ length: 8 }, (_, i) => record('inserted', 3 + i * 7)),
  ...Array.from({ length: 5 }, (_, i) => record('pasted', 5 + i * 9)),
  record('copied', 6), record('copied', 30), record('failed', 33), record('unverified', 10), record('unverified', 20), record('unverified', 40),
];

function withApi(ui: ReactNode, records: DictationRecord[]) {
  let api: ReturnType<typeof useApp> | null = null;
  function Probe() { api = useApp(); return null; }
  renderWithApp(<><Probe />{ui}</>, NOON);
  act(() => {
    api!.dispatch({ type: 'scenario-empty' });
    records.forEach((entry) => api!.dispatch({ record: entry, type: 'append-record' }));
  });
}
const renderHistory = (records: DictationRecord[]) => withApi(<History onToast={vi.fn()} />, records);
const keyItems = (label = 'Today') => within(screen.getByRole('list', { name: `Outcomes, ${label}` })).getAllByRole('listitem');
const keyText = (label = 'Today') => keyItems(label).map((item) => item.textContent);

const dogfood = (): UseDogfoodCaptureResult => ({
  cancel: vi.fn(), captureState: { kind: 'idle' }, hudResult: null, intendedTarget: null, message: null,
  origin: null, phase: 'idle', scopeReady: false, hudReady: false, start: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn().mockResolvedValue(undefined), transcript: null,
});

/** A knot in the shared alphabet: decorative, and tied for this outcome. */
function expectKnot(knot: Element | null, status: string) {
  expect(knot, status).not.toBeNull();
  expect(knot).toHaveClass('knot');
  expect(knot).toHaveAttribute('data-status', status);
  expect(knot).toHaveAttribute('aria-hidden', 'true');
}

describe('History’s key line (One Knot, 2026-11-29)', () => {
  it('lists the day’s outcomes in order, with counts, and folds the Unverified caution into its entry', () => {
    renderHistory(mixedDay());
    expect(keyText()).toEqual(['8 inserted', '5 pasted', '2 copied', '1 failed', '3 unverified · couldn’t confirm they were typed']);
    keyItems().forEach((item, i) => {
      expect(item).toHaveAttribute('data-status', ORDER[i]);
      expectKnot(item.querySelector('i'), ORDER[i]);
    });
    // The word “Key” is a visual label; the list’s own name says what it is.
    const key = document.querySelector('.history-key')!;
    expect(key.closest('.history-day__head')).not.toBeNull();
    expect(within(key as HTMLElement).getByText('Key')).toHaveAttribute('aria-hidden', 'true');
    expect(key).toHaveTextContent('Key8 inserted5 pasted2 copied1 failed3 unverified · couldn’t confirm they were typed');
    // It replaces the old notice and the filter pills.
    expect(document.querySelector('.history-day__unsure')).toBeNull();
    expect(screen.queryByText(/Check the field before copying or retrying/)).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('shows one entry on an all-Unverified day, in the singular for one', () => {
    renderHistory(unverifiedDay(NOON(), 38));
    expect(keyText()).toEqual(['38 unverified · couldn’t confirm they were typed']);
    expect(document.querySelectorAll('.history-key')).toHaveLength(1);
  });

  it('uses “it was” for a lone Unverified dictation', () => {
    renderHistory(unverifiedDay(NOON(), 1));
    expect(keyText()).toEqual(['1 unverified · couldn’t confirm it was typed']);
  });

  it('lists only the outcomes present, and keys each day on its own', () => {
    renderHistory([record('copied', 5), record('pasted', 7), record('inserted', 9), record('copied', 12), record('failed', 15), record('unverified', 20, 25)]);
    expect(keyText()).toEqual(['1 inserted', '1 pasted', '2 copied', '1 failed']);
    expect(keyText('Yesterday')).toEqual(['1 unverified · couldn’t confirm it was typed']);
    expect(document.querySelectorAll('.history-day .history-key')).toHaveLength(2);
  });

  it('keys the stock day without a caution, since nothing there is Unverified', () => {
    renderWithApp(<History onToast={vi.fn()} />, NOON);
    const records = createRecords(NOON());
    const expected = ORDER.flatMap((status) => {
      const count = records.filter((entry) => entry.status === status).length;
      return count ? [`${count} ${status}`] : [];
    });
    expect(keyText()).toEqual(expected);
    expect(screen.queryByText(/couldn’t confirm/i)).toBeNull();
  });
});

describe('one knot per outcome, everywhere a dictation shows its status', () => {
  it('ties each History row’s knot for its outcome, and the time button still ends with the status', () => {
    renderHistory(mixedDay());
    const rows = screen.getAllByRole('article');
    expect(new Set(rows.map((row) => row.dataset.status))).toEqual(STATUSES);
    for (const row of rows) {
      const status = row.dataset.status as HistoryStatus;
      const stamp = within(row).getByRole('button', { name: /^Recording details/ });
      expect(stamp.getAttribute('aria-label')!.endsWith(`, ${statusLabels[status]}`)).toBe(true);
      expectKnot(stamp.querySelector('.knot'), status);
      expect(stamp.querySelector('.knot')).toHaveClass('ledger-knot');
      // Pasted and Unverified never read as Inserted, to the eye or to a screen reader.
      if (status === 'pasted') {
        expect(stamp).not.toHaveAccessibleName(/Inserted|Unverified/);
        expect(row.querySelector('.recovery-state, .sr-only')).toBeNull();
      }
      if (status === 'unverified') {
        expect(stamp).not.toHaveAccessibleName(/Inserted/);
        expect(within(row).getByText('Input not verified. Inspect before copying or retrying.')).toHaveClass('sr-only');
      }
    }
  });

  it('ties Home’s Earlier rows, its key and the weft with the same knots', () => {
    withApi(<Home dogfood={dogfood()} onToast={vi.fn()} />, [record('inserted', 2), record('unverified', 5), record('copied', 8), record('pasted', 10), record('inserted', 11)]);
    const list = screen.getByRole('region', { name: 'Earlier dictations' });
    const rows = [...list.querySelectorAll<HTMLElement>('.recent-row')];
    expect(rows.map((row) => row.dataset.status)).toEqual(['unverified', 'copied', 'pasted', 'inserted']);
    for (const row of rows) {
      expectKnot(row.querySelector(':scope > .knot'), row.dataset.status!);
      // Screen readers still hear each row's status in words.
      expect(within(row).getByText(statusLabels[row.dataset.status as HistoryStatus])).toHaveClass('sr-only');
    }
    const key = list.querySelector('.earlier__key')!;
    expect(key).toHaveTextContent('1 unverified · Couldn’t confirm it was typed.1 copied1 pasted1 inserted');
    expect([...key.querySelectorAll('.knot')].map((knot) => knot.getAttribute('data-status'))).toEqual(['unverified', 'copied', 'pasted', 'inserted']);
    key.querySelectorAll('.knot').forEach((knot) => expectKnot(knot, knot.getAttribute('data-status')!));
    expectKnot(document.querySelector('.pick__weft > .knot'), 'inserted');
  });

  it('ties an Unverified pick on the weft as the hollow bead, never the solid knot', () => {
    withApi(<Home dogfood={dogfood()} onToast={vi.fn()} />, unverifiedDay(NOON(), 3));
    expectKnot(document.querySelector('.pick__weft > .knot'), 'unverified');
    expect(document.querySelector('.pick__weft')).toHaveAttribute('aria-hidden', 'true');
  });

  it('ties a Pasted pick on the weft as the solid neutral knot, lit in its own tone', () => {
    withApi(<Home dogfood={dogfood()} onToast={vi.fn()} />, [record('pasted', 2), record('inserted', 5)]);
    expectKnot(document.querySelector('.pick__weft > .knot'), 'pasted');
  });

  it('ties each Recall entry’s knot for its outcome, and names the outcome in words', async () => {
    let api: ReturnType<typeof useApp> | null = null;
    function Probe() { api = useApp(); return null; }
    const user = userEvent.setup();
    renderWithApp(<><Probe /><App /></>, NOON);
    await user.click(screen.getByRole('button', { name: 'Set up later' }));
    act(() => {
      api!.dispatch({ type: 'scenario-empty' });
      [record('inserted', 3), record('pasted', 5), record('copied', 6), record('failed', 9), record('unverified', 12)]
        .forEach((entry) => api!.dispatch({ record: entry, type: 'append-record' }));
    });
    await user.click(screen.getByRole('combobox', { name: 'Recall what you said' }));
    await user.keyboard('synthetic');
    const options = [...document.querySelectorAll<HTMLElement>('.recall__opt[data-status]')];
    expect(new Set(options.map((option) => option.dataset.status))).toEqual(STATUSES);
    for (const option of options) {
      const knot = option.querySelector('.knot');
      expectKnot(knot, option.dataset.status!);
      expect(knot).toHaveClass('recall__knot');
      expect(option).toHaveTextContent(new RegExp(`, ${option.dataset.status}$`));
    }
  });
});

describe('the knots’ styles', () => {
  const knots = () => (sheets.includes('knots.css') ? css('knots.css') : '');
  const rule = (selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(knots())?.[1] ?? '';
  };

  it('defines the five knots once, in knots.css, loaded with the shared display styles', () => {
    expect(css('index.css')).toMatch(/@import "\.\/ui-display\.css";\n@import "\.\/knots\.css";/);
    const base = rule('.knot');
    expect(base).toContain('--knot-tone: var(--ok);');
    expect(base).toContain('background: var(--knot-tone);');
    expect(base).toContain('border-radius: 50%;');
    expect(base).toMatch(/height: var\(--knot-size, 10px\);[\s\S]*width: var\(--knot-size, 10px\);/);
    // Pasted: solid like Inserted (the paste completed), in the neutral tag tone (nothing read back).
    const pasted = rule('.knot[data-status="pasted"]');
    expect(pasted).toContain('--knot-tone: var(--tag-fg);');
    expect(pasted).not.toMatch(/border|background|--knot-fill/);
    // Copied: a ring with a small core.
    const copied = rule('.knot[data-status="copied"]');
    expect(copied).toContain('--knot-tone: var(--info);');
    expect(copied).toMatch(/background: radial-gradient\(circle closest-side, var\(--knot-tone\) \d+%, var\(--knot-fill, var\(--bg\)\) \d+%\);/);
    expect(copied).toContain('border: 2px solid var(--knot-tone);');
    // Failed: a ring struck through.
    const failed = rule('.knot[data-status="failed"]');
    expect(failed).toContain('--knot-tone: var(--err);');
    expect(failed).toMatch(/linear-gradient\(135deg, transparent calc\(50% - 1px\), var\(--knot-tone\) calc\(50% - 1px\) calc\(50% \+ 1px\), transparent calc\(50% \+ 1px\)\)/);
    expect(failed).toContain('border: 2px solid var(--knot-tone);');
    // Unverified: a hollow bead, one even 1.5px line, the page colour inside.
    const unverified = rule('.knot[data-status="unverified"]');
    expect(unverified).toContain('--knot-tone: var(--unverified);');
    expect(unverified).toContain('background: var(--knot-fill, var(--bg));');
    expect(unverified).toContain('border: 1.5px solid var(--knot-tone);');
    expect(knots().split('\n').length).toBeLessThan(200);
  });

  it('lets each surface size and fill its knots, but not re-dye them', () => {
    expect(css('history.css')).toMatch(/\.history-day \{[^}]*--knot-fill: var\(--bg\);/);
    expect(css('history.css')).toMatch(/\.history-row\.recent-row\[data-status="failed"\] \{[^}]*--knot-fill: var\(--panel\);/);
    expect(css('recall.css')).toMatch(/\.recall__knot \{[^}]*--knot-fill: transparent;/);
    expect(css('home-pick.css')).toMatch(/\.pick__weft i \{[^}]*box-shadow: 0 0 0 4px color-mix\(in srgb, var\(--knot-tone\) 22%, transparent\)/);
    for (const name of sheets.filter((sheet) => sheet !== 'knots.css')) {
      const source = plain(css(name));
      for (const [list] of source.matchAll(/[^{}]+(?=\{)/g)) {
        for (const selector of list.split(',').map((text) => text.trim())) {
          if (!selector.includes('[data-status')) continue;
          expect(selector, name).not.toMatch(/knot|::before|earlier__key|pick__weft/);
        }
      }
      expect(source, name).not.toContain('--pick-tone');
    }
    expect(css('home.css')).not.toMatch(/\.recent-row::before/);
  });

  it('leaves no dotted Unverified treatment in any stylesheet, and drops the chip’s own tone', () => {
    for (const name of sheets) {
      const source = plain(css(name));
      for (const line of source.split('\n').filter((text) => /dotted/.test(text))) {
        // Only the History time's underline, which marks a button, not an outcome.
        expect(line, name).toMatch(/text-decoration: underline dotted var\(--ctl-line\)/);
      }
      expect(source, name).not.toContain('--unverified-chip');
    }
    const badge = /\.badge--unverified \{([^}]*)\}/.exec(css('ui-display.css'))![1];
    expect(badge).toContain('color: var(--mut);');
    expect(badge).toContain('outline: 1px solid var(--unverified);');
  });
});

describe('one Unverified tone per theme', () => {
  const tokens = plain(css('tokens.css'));
  const block = (selector: string) => [...tokens.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === selector)![2];
  const value = (body: string, name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6});`).exec(body)?.[1];
  const dark = block(':root');
  const light = block('[data-appearance-resolved="light"]');

  it('is Dark’s muted grey and Light’s quiet grey, declared only at the two token roots', () => {
    expect(value(dark, '--unverified')).toBe('#9494a3');
    expect(value(dark, '--unverified')).toBe(value(dark, '--mut'));
    expect(value(light, '--unverified')).toBe('#6c7480');
    let declared = 0;
    for (const name of sheets) declared += (plain(css(name)).match(/--unverified:/g) ?? []).length;
    expect(declared).toBe(2);
  });

  it('keeps every Unverified mark at 3:1 or better on the surfaces it sits on', () => {
    const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (hex: string) => [1, 3, 5].reduce((sum, i, n) => sum + [0.2126, 0.7152, 0.0722][n] * lin(parseInt(hex.slice(i, i + 2), 16)), 0);
    const ratio = (a: string, b: string) => { const [lo, hi] = [lum(a), lum(b)].sort((x, y) => x - y); return (hi + .05) / (lo + .05); };
    // Dark: History's page, the frame and stage panels, Recall's cloth and a hovered option.
    for (const surface of ['#121219', '#111118', '#0b0b10', '#1a1a23', '#17171f']) {
      expect(ratio('#9494a3', surface), `dark on ${surface}`).toBeGreaterThanOrEqual(3);
    }
    // Light: the frost page top and foot, white panels and Recall's hovered option.
    for (const surface of ['#f7f9fb', '#eef1f5', '#ffffff', '#f1f4f7', '#e4e8ee']) {
      expect(ratio('#6c7480', surface), `light on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  });
});
