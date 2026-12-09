import { t, useT } from '../../i18n';
import { useApp } from '../../app/AppContext';
import { statusLabels } from '../../components/Badge';
import { EmptyState } from '../../components/EmptyState';
import { IconButton } from '../../components/IconButton';
import type { DictationRecord } from '../../domain/types';
import { formatTime } from '../history/HistoryRow';

type Props = {
  /** Up to five dictations before the last pick, newest first. */
  earlier: DictationRecord[];
  /** Whether the stage shows a last pick (so an empty list is "nothing earlier", not "nothing"). */
  hasWords: boolean;
  onCopy: (text: string) => void;
  onRead: (id: string, opener: HTMLButtonElement) => void;
};

/**
 * The dictations woven before the last pick, hanging under the stage's weft on the open
 * page (ui-iter-29): no card, no per-row pill. Each knot (knots.css) says how the words
 * ended (solid green typed or pasted, cored ring copied, hollow bead unconfirmed), and
 * every row still names its status, in the badge's words, for screen readers. Failed
 * runs never reach this list (pickWords.ts).
 */
export function EarlierDictations({ earlier, hasWords, onCopy, onRead }: Props) {
  useT();
  const { dispatch } = useApp();
  return (
    <section aria-labelledby="recent-title" className="earlier">
      <div className="earlier__head">
        <h2 id="recent-title" tabIndex={-1}>{t('Earlier dictations')}</h2>
        <button className="link-button" onClick={() => dispatch({ screen: 'history', type: 'set-screen' })} type="button">{t('View all →')}</button>
      </div>
      <div className="recent-list">
        {earlier.map((record) => (
          <div className="recent-row" data-status={record.status} key={record.id}>
            <span className="timestamp">{formatTime(record.createdAt)}</span>
            <i aria-hidden="true" className="knot" data-status={record.status} />
            <p>
              <button aria-haspopup="dialog" className="earlier__read" onClick={(event) => onRead(record.id, event.currentTarget)}
                title={t('Read full dictation')} type="button">
                <span dir="auto">{record.text}</span>
              </button>
            </p>
            <span className="sr-only">{t(statusLabels[record.status])}</span>
            <IconButton icon="copy" label={t('Copy dictation')} onClick={() => onCopy(record.text)} />
          </div>
        ))}
        {!earlier.length && (
          <EmptyState compact icon="clock" title={hasWords ? t('Nothing earlier yet.') : t('No dictations yet.')} />
        )}
      </div>
    </section>
  );
}
