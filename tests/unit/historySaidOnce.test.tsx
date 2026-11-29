import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useApp } from '../../src/app/AppContext';
import { unverifiedDay } from '../../src/dev/ScenarioPanel';
import type { DictationRecord } from '../../src/domain/types';
import { History } from '../../src/features/history/History';
import { renderWithApp } from './testUtils';

const css = (name: string) => readFileSync(join(__dirname, '../../src/styles', name), 'utf8');
// Local early afternoon, so the fixture's runs fall on one local day in any time zone.
const NOON = () => new Date(2026, 10, 26, 14).getTime();
const NOT_VERIFIED = 'Input not verified. Inspect before copying or retrying.';

/** History holding only these records. */
function renderDay(records: DictationRecord[]) {
  let api: ReturnType<typeof useApp> | null = null;
  function Probe() { api = useApp(); return null; }
  renderWithApp(<><Probe /><History onToast={vi.fn()} /></>, NOON);
  act(() => {
    api!.dispatch({ type: 'scenario-empty' });
    records.forEach((record) => api!.dispatch({ record, type: 'append-record' }));
  });
}

/** History on a day when every delivery came back Unverified (the current main-branch bug). */
const renderUnverifiedDay = (count = 38) => renderDay(unverifiedDay(NOON(), count));

describe('History says it once (ui-iter-23)', () => {
  it('states the unverified caution once per day, not on every row', () => {
    renderUnverifiedDay();
    const rows = screen.getAllByRole('article');
    expect(rows).toHaveLength(38);
    // Since One Knot (2026-11-29) the caution is the Unverified entry on the day's key line.
    const keys = document.querySelectorAll('.history-key');
    expect(keys).toHaveLength(1);
    expect(keys[0]).toHaveTextContent('Key38 unverified · couldn’t confirm they were typed');
    // Each row still carries its note for screen readers, just not as a visible warning.
    for (const row of rows) {
      expect(within(row).getByText(NOT_VERIFIED)).toHaveClass('sr-only');
      expect(row.querySelector('.recovery-state')).toBeNull();
      expect(within(row).getByRole('button', { name: /Recording details.*Unverified/ })).toHaveAttribute('aria-expanded', 'false');
      expect(row.querySelector('.ledger-knot')).toHaveAttribute('data-status', 'unverified');
      expect(row.querySelector('.badge')).toBeNull();
    }
  });

  it('uses the singular for a lone unverified dictation', () => {
    renderUnverifiedDay(1);
    expect(document.querySelector('.history-key'))
      .toHaveTextContent('1 unverified · couldn’t confirm it was typed');
  });

  it('keeps failed rows on their own panel with a visible note', () => {
    renderWithApp(<History onToast={vi.fn()} />, NOON);
    const failed = screen.getAllByRole('article').find((row) => row.dataset.status === 'failed')!;
    expect(failed.querySelector('.recovery-state')).toHaveTextContent(/recovery buffer/);
    // The fixture day has no unverified rows, so its key carries no caution.
    expect(document.querySelector('.history-key')).not.toHaveTextContent(/unverified|couldn’t confirm/i);
    const rows = css('history.css');
    expect(rows).toMatch(/\.history-row\.recent-row\[data-status="failed"\] \{ background: var\(--panel\);/);
    expect(rows).not.toMatch(/\[data-status="unverified"\][^{]*\{[^}]*background: var\(--panel\)/);
  });

  it('has no clipping sheet or clip tabs, even beside copyable Inserted and Unverified rows', () => {
    const base = { durationSeconds: 4, model: null, recoveryExpiresAt: null, style: 'formal' } as const;
    const ago = (minutes: number) => NOON() - minutes * 60_000;
    renderDay([
      { ...base, createdAt: ago(40), id: 'synthetic-inserted', status: 'inserted', text: 'Water the fern on the north sill.' },
      { ...base, createdAt: ago(30), id: 'synthetic-unverified', status: 'unverified', text: 'Bring the blue folder to the porch.' },
      { ...base, createdAt: ago(20), id: 'synthetic-maybe', mayHaveInserted: { copied: true }, status: 'unverified', text: 'Label the spare keys by colour.' },
      { ...base, createdAt: ago(10), id: 'synthetic-failed', status: 'failed', text: 'Sweep the back step.' },
    ]);
    const rows = screen.getAllByRole('article');
    expect(rows.map((row) => row.dataset.status)).toEqual(['failed', 'unverified', 'unverified', 'inserted']);
    expect(screen.queryByRole('button', { name: /clipping sheet/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Clip passage/ })).toBeNull();
    expect(document.querySelector('.clip-tab, [data-clipped], [data-clipping]')).toBeNull();
    // Each row keeps its own Copy and Delete, and its own caution.
    for (const row of rows) {
      expect(within(row).getByRole('button', { name: 'Copy transcript' })).toBeInTheDocument();
      expect(within(row).getByRole('button', { name: 'Delete transcript' })).toBeInTheDocument();
    }
    const [, maybe, unverified] = rows;
    expect(within(unverified).getByText(NOT_VERIFIED)).toHaveClass('sr-only');
    expect(within(maybe).getByText(/^May have been inserted \(also copied\)/)).toBeInTheDocument();
    expect(within(maybe).getByText('Also copied')).toBeInTheDocument();
    // Rows end at their actions, with no styles left for a clip column, tab or sheet.
    expect(css('history.css')).toMatch(/\.history-row\.recent-row \{[^}]*grid-template-areas: "time body actions";/);
    const styles = readdirSync(join(__dirname, '../../src/styles')).filter((name) => name.endsWith('.css')).map(css).join('\n');
    expect(styles).not.toMatch(/\.clip-(tab|ticket|proof|mark)|data-clipp(ed|ing)/);
  });

  it('reads Unverified as unknown rather than a warning in every list', () => {
    const badge = /\.badge--unverified \{([^}]*)\}/.exec(css('ui-display.css'))![1];
    expect(badge).toContain('color: var(--mut);');
    expect(badge).not.toMatch(/background: color-mix\(in srgb, var\(--warn\)/);
    // One quiet Unverified tone per theme (tokens.css), not a warning colour, on one hollow
    // bead shared by History, Home and Recall (knots.css, One Knot).
    expect(badge).toContain('outline: 1px solid var(--unverified);');
    expect(css('knots.css')).toMatch(/\.knot\[data-status="unverified"\] \{[^}]*--knot-tone: var\(--unverified\);[^}]*border: 1\.5px solid var\(--knot-tone\);/);
    // Hour marks measure time, never delivery outcomes.
    expect(css('history.css')).not.toMatch(/\.history-hour[^{]*\[data-status/);
  });
});
