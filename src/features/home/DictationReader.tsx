import { count as formatCount, dateTime, number, secondsLabel } from '../../i18n/format';
import { t, useT } from '../../i18n';
import { useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../../app/AppContext';
import { Badge } from '../../components/Badge';
import { Dialog } from '../../components/Dialog';
import { Icon } from '../../components/Icon';
import type { DictationRecord } from '../../domain/types';
import { formatTime } from '../history/HistoryRow';
import { pickMeasure, wordCount } from './pickWords';

type PageProps = { record: DictationRecord; index: number; count: number; onTurn: (index: number) => void };
type Props = PageProps & { opener: HTMLButtonElement; onClose: () => void };
const folio = (page: number) => number(page, { minimumIntegerDigits: 2, useGrouping: false });

/** The stage stays on the latest dictation. Turning the sheet resets the page's scroll,
 * focus and copy receipt, without remounting the dialog or changing its original opener. */
export function DictationReader({ opener, onClose, ...page }: Props) {
  useT();
  return (
    <Dialog fallbackOpener="#recent-title" initialFocus=".reader__words" label={t('Recent dictations')} onClose={onClose} opener={opener}>
      <ReadingPage key={page.record.id} {...page} />
    </Dialog>
  );
}

function ReadingPage({ record, index, count, onTurn }: PageProps) {
  useT();
  const { clipboard } = useApp();
  const body = useRef<HTMLQuoteElement>(null);
  const [notice, setNotice] = useState('');
  const words = wordCount(record.text);
  const uncertain = record.status === 'unverified' || Boolean(record.mayHaveInserted);
  useLayoutEffect(() => { body.current?.focus({ preventScroll: true }); }, []);

  async function copy() {
    try {
      await clipboard.copy(record.text);
      setNotice('Copied to clipboard');
    } catch {
      setNotice('Couldn’t copy. Select the text to copy it manually.');
    }
  }
  return (
    <article className="reader">
      <header className="reader__head">
        <h2>{t('Recent dictations')}</h2>
        <time dateTime={new Date(record.createdAt).toISOString()} id="reader-date">
          {dateTime(record.createdAt, { dateStyle: 'long' })} · {formatTime(record.createdAt)}
        </time>
      </header>
      <div className="reader__spread">
        <div className="reader__folio">
          <span className="sr-only" id="reader-position">{t('Dictation ')}{number(index + 1)}{t(' of ')}{number(count)}</span>
          <b aria-hidden="true">{folio(index + 1)}</b><span aria-hidden="true">{t('of ')}{folio(count)}</span>
          <small>{formatCount(words, 'word', 'words')} · {secondsLabel(record.durationSeconds)}</small>
        </div>
        <div className="reader__page">
          <blockquote aria-describedby="reader-position reader-date reader-outcome" aria-label={t('Full dictation')} className="reader__words"
            data-measure={pickMeasure(record.text)} dir="auto" ref={body} tabIndex={0}>{record.text}</blockquote>
          <div className="reader__outcome" id="reader-outcome">
            <Badge status={record.status} />
            {uncertain && <span>{record.mayHaveInserted?.copied && t('Also copied. ')}{t('Check the destination before copying.')}</span>}
          </div>
        </div>
      </div>
      <footer className="reader__foot">
        <button className="btn reader__copy" disabled={!record.text.trim()} onClick={() => { void copy(); }} type="button">
          <Icon name="copy" size={14} />{t(' Copy text')}</button>
        <span className="reader__notice" role="status">{t(notice)}</span>
        <nav aria-label={t('Read another dictation')} className="reader__turn">
          <button disabled={index === 0} onClick={() => onTurn(index - 1)} type="button"><span aria-hidden="true">←</span>{t(' Newer')}</button>
          <button disabled={index + 1 === count} onClick={() => onTurn(index + 1)} type="button">{t('Older ')}<span aria-hidden="true">→</span></button>
        </nav>
      </footer>
    </article>
  );
}
