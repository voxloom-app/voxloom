import { t, useT } from '../i18n';
import { Dialog } from '../components/Dialog';
import { Kbd, KeyCombo } from '../components/KeyCombo';
import { isTauriEnv } from '../services/capture/captureService';
import { ShortcutDemo } from './ShortcutDemo';
import { navScreens } from './shell/screens';

type ShortcutsProps = { shortcut: string; opener: HTMLElement | null; onClose: () => void };

export function ShortcutsDialog({ shortcut, opener, onClose }: ShortcutsProps) {
  useT();
  return (
    <Dialog label={t('Keyboard shortcuts')} onClose={onClose} opener={opener}>
      <h2>{t('Keyboard shortcuts')}</h2>
      <div className="shortcut-guide">
        <ShortcutDemo native={isTauriEnv()} shortcut={shortcut} />
        <section aria-labelledby="window-keys-title" className="window-keys">
          <h3 id="window-keys-title">{t('In this window')}</h3>
          <p className="shortcut-guide__scope">{t('Hold ')}<KeyCombo combo="Alt" />{t(' and press a number to switch pages.')}</p>
          <ol aria-label={t('Page shortcuts')} className="window-keys__numbers" role="list">
            {[...navScreens.map(({ label }) => label), 'Settings'].map((page, i) => (
              <li key={page}><Kbd>{String(i + 1)}</Kbd><span>{t(page)}</span></li>
            ))}
          </ol>
          <dl className="window-keys__list">
            <div><dt>{t('Recall a dictation')}</dt><dd><KeyCombo combo="CommandOrControl+K" /><span>{t('or')}</span><KeyCombo combo="/" /></dd></div>
            <div><dt>{t('Open Settings')}</dt><dd><KeyCombo combo="CommandOrControl+," /></dd></div>
            <div><dt>{t('Show this sheet')}</dt><dd><KeyCombo combo="?" /></dd></div>
          </dl>
        </section>
      </div>
    </Dialog>
  );
}

type ResetProps = { opener: HTMLElement | null; onClose: () => void; onReset: (wipe: boolean) => void };

export function ResetSessionDialog({ opener, onClose, onReset }: ResetProps) {
  useT();
  return (
    <Dialog label={t('Reset session')} onClose={onClose} opener={opener}>
      <h2>{t('Reset session')}</h2>
      <p>{t('Durable history is on. Choose whether to keep ')}<code>{t('history.json')}</code>{t('or wipe it. Fixture seed data is never written without an explicit wipe.')}</p>
      <div className="overlay__actions">
        <button onClick={() => onReset(false)} type="button">{t('Keep durable history')}</button>
        <button className="danger" onClick={() => onReset(true)} type="button">{t('Wipe durable history')}</button>
        <button onClick={onClose} type="button">{t('Cancel')}</button>
      </div>
    </Dialog>
  );
}
