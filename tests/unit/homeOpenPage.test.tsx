import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useApp } from '../../src/app/AppContext';
import { unverifiedDay } from '../../src/dev/ScenarioPanel';
import { Home } from '../../src/features/home/Home';
import type { UseDogfoodCaptureResult } from '../../src/services/stt/useDogfoodCapture';
import { renderWithApp } from './testUtils';

const css = (name: string) => readFileSync(join(__dirname, '../../src/styles', name), 'utf8');
// Local early afternoon, so the fixture's runs fall on one local day in any time zone.
const NOON = () => new Date(2026, 10, 26, 14).getTime();

const dogfood = (): UseDogfoodCaptureResult => ({
  cancel: vi.fn(), captureState: { kind: 'idle' }, hudResult: null, intendedTarget: null, message: null,
  origin: null, phase: 'idle', scopeReady: false, hudReady: false, start: vi.fn().mockResolvedValue(undefined),
  stop: vi.fn().mockResolvedValue(undefined), transcript: null,
});

/** Home on a day when every delivery came back Unverified (the current main-branch bug). */
function renderUnverifiedHome(count = 38) {
  let api: ReturnType<typeof useApp> | null = null;
  function Probe() { api = useApp(); return null; }
  renderWithApp(<><Probe /><Home dogfood={dogfood()} onToast={vi.fn()} /></>, NOON);
  act(() => {
    api!.dispatch({ type: 'scenario-empty' });
    unverifiedDay(NOON(), count).forEach((record) => api!.dispatch({ record, type: 'append-record' }));
  });
}

describe('Home opens into one page (ui-iter-29)', () => {
  it('names each Unverified earlier row for screen readers, with no pill on any row', () => {
    renderUnverifiedHome();
    const list = screen.getByRole('region', { name: 'Earlier dictations' });
    const rows = list.querySelectorAll('.recent-row');
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(row).toHaveAttribute('data-status', 'unverified');
      expect(row.querySelector('.badge')).toBeNull();
      // Screen readers still hear each row's status.
      expect(within(row as HTMLElement).getByText('Unverified')).toHaveClass('sr-only');
    }
    expect(list.querySelector('.earlier__key')).toBeNull();
  });

  it('shows the empty earlier state when nothing hangs under the stage', () => {
    renderUnverifiedHome(1);
    expect(screen.getByText('Nothing earlier yet.')).toBeInTheDocument();
    expect(document.querySelector('.earlier__key')).toBeNull();
  });

  it('lays the earlier words and the colophon on the open page, not a sheet', () => {
    renderUnverifiedHome();
    const home = document.querySelector('.home')!;
    const page = home.querySelector(':scope > .home-page')!;
    expect(page).not.toBeNull();
    expect(home.querySelector('.cloth')).toBeNull();
    const [earlier, colophon] = [...page.children];
    expect(earlier).toHaveClass('earlier');
    expect(colophon).toHaveClass('home-colophon');
    // The stage ends on the weft: nothing about models or styles sits between the words.
    expect(home.querySelector('.stage .home-colophon, .stage .home-style')).toBeNull();
  });

  it('gives the open page the frame\u2019s linen in light, and the earlier rows the list\u2019s own knot shapes', () => {
    expect(css('daylight.css')).toMatch(/:is\(\.stage, \.sidebar, [^)]*, \.main \.home-page\) \{/);
    const page = css('home-page.css');
    const rows = css('home.css');
    expect(page).not.toContain('.earlier__key');
    expect(rows).toMatch(/\.home \.recent-list \{\n {2}--knot-size: 12px;/);
    expect(rows).toContain('.home .recent-row > .knot {');
    for (const source of [page, rows]) expect(source).not.toMatch(/dotted|\[data-status/);
  });
});
