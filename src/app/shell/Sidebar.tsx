import { t, useT } from '../../i18n';
import type { ReactNode } from 'react';
import { AppTile } from '../../components/AppTile';
import { Icon } from '../../components/Icon';
import { isMacPlatform, KeyCombo } from '../../components/KeyCombo';
import { Knot } from '../../components/Knot';
import { ScenarioPanel } from '../../dev/ScenarioPanel';
import type { Screen } from '../../domain/types';
import { type CaptureProps, runState } from '../../features/home/captureRun';
import type { StagePhase } from '../../features/home/stagePhase';
import { navScreens } from './screens';
import { RailRun } from './RailRun';
import { RailToday } from './RailToday';
import { useShortcutActive } from '../../services/shortcut/activeShortcut';
import { NO_SHORTCUT } from '../../features/settings/shortcutCopy';
import { SidebarUpdate } from '../../features/updates/UpdateInterface';

type Props = {
  screen: Screen;
  shortcut: string;
  status: string;
  /** What your voice is doing right now; the status dot and the page's reed follow it. */
  phase?: StagePhase;
  onNavigate: (screen: Screen) => void;
  onReset: () => void;
  /** The shared run, so a dictation can be finished from pages without the Start capsule. */
  capture?: CaptureProps;
  /** Recall, under the brand (ui-iter-27: the window has no toolbar). */
  search?: ReactNode;
  /** Settings… and the shortcuts "?", the rail's last line. */
  tools?: ReactNode;
};

/**
 * The warp rail (ui-iter-03): the window's frame, in the Home stage's dark material in
 * both themes. It stays put while pages scroll. Since ui-iter-21 it is quiet: the brand
 * and its live status, the pages, and Today on its beam, with a tick on the rod for each
 * dictation by time of day. Start dictating lives on Home's stage beside Copy. Away from
 * Home the rail's foot says which keys to hold or, during a run, offers Stop and Cancel
 * and says when Voxloom is writing. What a finished run did is left to Home's stage, the
 * HUD and History. Since ui-iter-27 it is the window's only chrome: Recall sits under the
 * brand and Settings… closes the rail, so no toolbar crosses the pages.
 */
export function Sidebar({ capture, screen, shortcut, status, phase = 'idle', onNavigate, onReset, search, tools }: Props) {
  useT();
  const active = useShortcutActive();
  const away = screen !== 'home';
  const running = away && capture !== undefined && runState(capture.dogfood) !== 'idle';
  return (
    <aside className="sidebar" data-phase={phase}>
      <div className="brand">
        <AppTile />
        <div>
          <b className="brand__name">Voxloom</b>
          <small className="brand__status"><i aria-hidden="true" className="brand__dot" />{t(status)}</small>
        </div>
      </div>
      {search}
      <nav aria-label={t('Voxloom screens')}>
        {navScreens.map(({ icon, label, value }, index) => (
          <button
            aria-current={screen === value ? 'page' : undefined}
            aria-keyshortcuts={`Alt+${index + 1}`}
            aria-label={t(label)}
            className="nav-button"
            key={value}
            onClick={() => onNavigate(value)}
            type="button"
          >
            <Icon name={icon} />
            <span>{t(label)}</span>
            <kbd aria-hidden="true">{isMacPlatform() ? '⌥' : t('Alt+')}{index + 1}</kbd>
          </button>
        ))}
      </nav>
      <RailToday onOpen={() => onNavigate('history')} />
      <SidebarUpdate />
      <div className="rail-foot">
        {!active && (
          <p className="run-tag" data-tone="warn">
            <Knot className="run-tag__knot" tone="warn" />
            <span className="run-tag__words">{t(NO_SHORTCUT)}</span>
          </p>
        )}
        {running && <RailRun dogfood={capture.dogfood} />}
        {active && away && !running && (
          <p className="rail-key">
            <span className="rail-key__hold">{t('Hold ')}<KeyCombo combo={shortcut} /></span>
            {' '}<span>{t('in any app to dictate')}</span>
          </p>
        )}
      </div>
      {import.meta.env.DEV && (
        <details className="dev-panel">
          <summary>{t('Developer')}</summary>
          <ScenarioPanel onReset={onReset} />
        </details>
      )}
      {tools}
    </aside>
  );
}
