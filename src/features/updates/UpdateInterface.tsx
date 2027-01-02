import { useId, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Switch } from '../../components/Switch';
import { t, useT } from '../../i18n';
import { percent } from '../../i18n/format';
import { useUpdates } from './useUpdates';
import './updates.css';

type Updates = NonNullable<ReturnType<typeof useUpdates>>;

function ReleaseNotes({ notes }: { notes: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <>
    <button aria-controls={open ? id : undefined} aria-expanded={open} className="update-card__disclosure"
      onClick={() => setOpen(!open)} type="button">
      {t('What’s new')}<Icon name="down" size={12} />
    </button>
    {open && <div className="update-card__notes" dir="auto" id={id} tabIndex={0}>{notes}</div>}
  </>;
}

function Release({ view, pending, failed, act }: Updates) {
  const hint = useId();
  const { phase, version, busy, notes, progress } = view;
  const retry = phase === 'downloadFailed' || phase === 'installFailed';
  const restart = phase === 'ready' || phase === 'later';
  const download = phase === 'available' || retry;
  if (!version || !(download || restart || phase === 'downloading' || phase === 'installing')) return null;

  const message = phase === 'downloading' ? t('Downloading…')
    : phase === 'installing' ? t('Installing update…')
    : restart ? t('{version} ready', { version }) : t('{version} available', { version });
  const error = phase === 'downloadFailed' || failed === 'download' ? t('Download failed.')
    : phase === 'installFailed' || failed === 'restart' ? t('Couldn’t install the update.')
    : failed === 'dismiss' || failed === 'later' ? t('Couldn’t save this change.') : null;

  return (
    <div className="update-card" role="group" aria-label={t('App updates')}>
      <Icon name={restart ? 'check' : 'download'} size={20} />
      <div className="update-card__title" role="status">
        {message}{phase === 'downloading' && progress !== null && <> <bdi>{percent(progress / 100)}</bdi></>}
      </div>
      {notes && (download || restart) && <ReleaseNotes key={version} notes={notes} />}
      {phase === 'downloading' && <progress aria-label={message} max={100} value={progress ?? undefined} />}
      {error && <span className="update-card__error" role="status">{error}</span>}
      {phase === 'later' && <span>{t('Installs when you quit Voxloom.')}</span>}
      {restart && busy && <span id={hint}>{t('Finish dictating before restarting.')}</span>}
      {download && <div className="update-card__actions">
        <button disabled={pending} onClick={() => act('dismiss')} type="button">{t('Not now')}</button>
        <button disabled={pending} onClick={() => act('download')} type="button">{retry ? t('Try again') : t('Update')}</button>
      </div>}
      {restart && <div className="update-card__actions">
        {phase === 'ready' && <button disabled={pending} onClick={() => act('later')} type="button">{t('Restart later')}</button>}
        <button aria-describedby={busy ? hint : undefined} disabled={pending || busy} onClick={() => act('restart')} type="button">
          {t('Restart now')}
        </button>
      </div>}
    </div>
  );
}

export function SidebarUpdate() {
  useT();
  const updates = useUpdates();
  if (!updates || updates.view.phase === 'later') return null;
  return <Release {...updates} />;
}

export function UpdateSettings() {
  useT();
  const help = useId();
  const updates = useUpdates();
  if (!updates) return null;
  const { view: { automatic, phase, manual }, pending, failed, act } = updates;
  const canCheck = phase === 'idle' || phase === 'current' || phase === 'checkFailed' || phase === 'available'
    || (phase === 'checking' && !manual);
  const feedback = failed === 'enable' || failed === 'disable' ? t('Couldn’t save this change.')
    : failed === 'check' || (manual && phase === 'checkFailed') ? t('Couldn’t check for updates.')
    : manual && phase === 'checking' ? t('Checking for updates…')
    : manual && phase === 'current' ? t('Voxloom is up to date.') : null;

  return (
    <section className="update-settings">
      <h3 className="settings-subhead" tabIndex={-1}>{t('App updates')}</h3>
      <div className="update-settings__controls">
        <Switch aria-describedby={help} checked={automatic} disabled={pending} label={t('Check automatically')}
          onChange={enabled => act(enabled ? 'enable' : 'disable')} />
        <button className="btn" disabled={!canCheck || pending} onClick={() => act('check')} type="button">
          {t('Check for updates')}
        </button>
      </div>
      <p className="frow__help" id={help}>{t('Once a day, Voxloom checks voxloom.app. No dictations, analytics or device identifiers are sent.')}</p>
      <div role="status">{feedback}</div>
      <Release {...updates} />
    </section>
  );
}
