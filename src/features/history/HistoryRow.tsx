import { t, useT } from '../../i18n';
import { dateTime } from '../../i18n/format';
import { useState } from 'react';
import { statusLabels } from '../../components/Badge';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { canRetry } from '../../domain/records';
import type { DictationRecord } from '../../domain/types';
import { cleanupLabel } from './cleanupProvenance';
import { RecordingSlip } from './RecordingSlip';

export function formatTime(timestamp: number): string {
  return dateTime(timestamp, { hour: 'numeric', minute: '2-digit' });
}

type Props = {
  record: DictationRecord;
  isNative: boolean;
  currentTime: number;
  canStart: boolean;
  onCopy: (text: string) => void;
  onRetry: (record: DictationRecord) => void;
  onDelete: (id: string) => void;
};

/** A ledger entry. Inspect the recording by its time; recovery stays outside the slip. */
export function HistoryRow({ record, isNative, currentTime, canStart, onCopy, onRetry, onDelete }: Props) {
  useT();
  const textId = `history-text-${record.id}`;
  const retryable = !isNative && canRetry(record, currentTime);
  const failedNote = isNative
    ? t('No audio retry available; copy the text to recover it.')
    : retryable && record.recoveryExpiresAt
      ? t('Temporary recovery buffer · expires {time}', { time: formatTime(record.recoveryExpiresAt) })
      : t('Temporary recovery buffer expired');
  const note = record.mayHaveInserted
    ? t('May have been inserted{copied}. Check the field before copying or retrying.', { copied: record.mayHaveInserted.copied ? ` ${t('(also copied)')}` : '' })
    : record.status === 'unverified'
    ? t('Input not verified. Inspect before copying or retrying.')
    : record.status === 'failed' ? failedNote : null;
  const unverified = record.status === 'unverified';

  const [open, setOpen] = useState(false);
  const slipId = `recording-slip-${record.id}`;
  const time = formatTime(record.createdAt);
  const hasText = Boolean(record.text.trim());
  const cleanup = cleanupLabel(record.cleanup);
  return (
    <article id={`history-record-${record.id}`} className="recent-row history-row" data-record={record.id} data-status={record.status} tabIndex={0}>
      <button
        aria-controls={slipId} aria-expanded={open} aria-label={t('Recording details, {p0}, {p1}', { p0: time, p1: t(statusLabels[record.status]) })}
        className="ledger-stamp" onClick={() => setOpen(!open)} title={t('Recording details · {p0}', { p0: t(statusLabels[record.status]) })} type="button"
      >
        <time className="timestamp" dateTime={new Date(record.createdAt).toISOString()}>{time}</time>
        <i aria-hidden="true" className="knot ledger-knot" data-status={record.status} />
      </button>
      <div className="history-row__body">
        <h3 className="history-row__text" dir="auto" id={textId}>{record.text}</h3>
        {record.mayHaveInserted?.copied && !open && <p aria-hidden="true" className="history-row__exception">{t('Also copied')}</p>}
        {record.cleanup?.status === 'fallback' && <p className="history-row__exception">{t(cleanup ?? '')}</p>}
        {note && !unverified && (
          <p className="recovery-state">
            <Icon name="warn" size={13} /> {note}
          </p>
        )}
      </div>
      <section aria-label={t('Recording details at {p0}', { p0: time })} className="recording-slip" hidden={!open} id={slipId}>
        {open && <RecordingSlip cleanup={cleanup} record={record} />}
      </section>
      <div aria-label={t('Transcript actions')} className="action-group" role="group">
        {unverified && <p className="history-row__caution">{note}</p>}
        {/* Only the first action is described by the transcript, so VoiceOver reads it once. */}
        {hasText && (
          <IconButton icon="copy" aria-describedby={textId} label={t('Copy transcript')} onClick={() => onCopy(record.text)} />
        )}
        {retryable && (
          <IconButton disabled={!canStart} icon="retry" aria-describedby={hasText ? undefined : textId} label={t('Retry transcription')} onClick={() => onRetry(record)} />
        )}
        <IconButton icon="trash" aria-describedby={hasText || retryable ? undefined : textId} label={t('Delete transcript')} onClick={() => onDelete(record.id)} tone="danger" />
      </div>
    </article>
  );
}
