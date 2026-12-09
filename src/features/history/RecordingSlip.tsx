import { secondsLabel } from '../../i18n/format';
import { t, useT } from '../../i18n';
import { useState } from 'react';
import { Badge } from '../../components/Badge';
import type { DictationRecord } from '../../domain/types';

/** A transcription's technical imprint, opened from its time in the margin. */
export function RecordingSlip({ record, cleanup }: { record: DictationRecord; cleanup: string | null }) {
  useT();
  const [originalOpen, setOriginalOpen] = useState(false);
  const style = record.style === 'very-casual' ? 'Very Casual' : `${record.style[0].toUpperCase()}${record.style.slice(1)}`;
  const original = record.cleanup?.status === 'cleaned' && record.rawText !== record.text ? record.rawText : null;
  return (
    <>
      <dl className="recording-slip__fields">
        <div><dt>{t('Delivery')}</dt><dd><Badge status={record.status} /></dd></div>
        <div><dt>{t('Spoken')}</dt><dd>{secondsLabel(record.durationSeconds)}</dd></div>
        <div><dt>{t('Speech model')}</dt><dd><bdi>{record.model ?? t('Local STT')}</bdi></dd></div>
        <div><dt>{t('Writing style')}</dt><dd>{t(style)}</dd></div>
      </dl>
      {cleanup && record.cleanup?.status !== 'fallback' && <p>{t(cleanup)}</p>}
      {original && (
        <details className="history-row__original" onToggle={(event) => setOriginalOpen(event.currentTarget.open)}>
          <summary>{originalOpen ? t('Hide original') : t('Show original')}</summary>
          <p dir="auto">{original}</p>
        </details>
      )}
    </>
  );
}
