import { bytes, number, percent } from '../../i18n/format';
import { modelLabel } from './pathStops';
import { t, uiError, useT } from '../../i18n';
import { Badge, type BadgeStatus } from '../../components/Badge';
import { Icon } from '../../components/Icon';
import { ProgressBar } from '../../components/ProgressBar';
import type { SttDownloadProgress, SttModelInfo } from '../../services/stt/types';

const modelSize = bytes;

type Props = {
  model: SttModelInfo;
  selected: boolean;
  progress: SttDownloadProgress | null;
  failure: string | undefined;
  onSelect: () => void;
  onDownload: () => void;
  onCancel: () => void;
  /** BUS-52: another model is downloading; only one download runs at a time. */
  downloadLocked?: boolean;
};

/** One model card (M3–M5, M7): radio + label, id · size, status badge, and its action. */
export function ModelCard({ model, selected, progress, failure, onSelect, onDownload, onCancel, downloadLocked = false }: Props) {
  useT();
  const unsupported = model.supported === false;
  const downloading = model.status === 'downloading' || progress !== null;
  const failed = !downloading && model.status !== 'available' && (failure !== undefined || model.status === 'failed');
  const status: BadgeStatus = downloading ? 'downloading' : failed ? 'failed' : model.status === 'available' ? 'available' : 'missing';
  const errorId = `stt-model-error-${model.id}`;
  const pct = progress ? Math.round(progress.ratio * 100) : 0;
  const total = progress?.bytesTotal || model.sizeBytes;
  const lockNoteId = `stt-model-lock-${model.id}`;
  const lock = downloadLocked ? { 'aria-describedby': lockNoteId, disabled: true } : {};

  return (
    <li className="stt-model-row" data-selected={selected || undefined}>
      <label className="stt-model-select">
        <input checked={selected} disabled={unsupported} name="stt-model" onChange={onSelect} type="radio" value={model.id} />
        <span>
          <strong>{modelLabel(model.id, model.label)}</strong>
          <span className="stt-model-id"><span>{model.id}</span> · <span className="stt-model-size">{modelSize(model.sizeBytes)}</span></span>
        </span>
      </label>
      {unsupported ? <Badge status="failed">{t('Unavailable')}</Badge> : <Badge status={status} />}
      <div className="stt-model-actions">
        {unsupported ? null : downloading ? (
          <>
            <ProgressBar
              caption={progress ? t('{progress} · {received} of {total}', { progress: percent(progress.ratio), received: total >= 1_000_000_000 ? modelSize(progress.bytesReceived) : number(Math.round(progress.bytesReceived / 1_000_000)), total: modelSize(total) }) : t('Downloading…')}
              label={t('Downloading {p0}', { p0: modelLabel(model.id, model.label) })}
              value={progress ? pct : null}
            />
            {/* BUS-76: not yet registered natively, so Cancel would silently do nothing. */}
            {!model.pending && <button className="btn" onClick={onCancel} type="button">{t('Cancel download')}</button>}
          </>
        ) : model.status === 'available' ? null : failed ? (
          <button aria-describedby={downloadLocked ? `${errorId} ${lockNoteId}` : errorId} className={downloadLocked ? 'btn' : 'btn primary'} disabled={downloadLocked} onClick={onDownload} type="button">
            <Icon name="retry" size={14} />{t('Retry download')}</button>
        ) : (
          <button className="btn" onClick={onDownload} type="button" {...lock}>
            <Icon name="download" size={14} />{t('Download')}</button>
        )}
      </div>
      {model.id === 'whisper-large-v3-turbo' && (
        <p className="empty-note">{t('Larger download and higher memory use than Tiny or Base.')}</p>
      )}
      {unsupported && <p className="empty-note stt-model-error">{uiError(model.unavailableReason ?? 'This model is unavailable on this Mac.')}</p>}
      {!unsupported && failed && (
        <p className="form-error stt-model-error" id={errorId} role="alert">
          {uiError(failure ?? 'Model file is damaged. Download it again.')}
        </p>
      )}
      {downloadLocked && !downloading && model.status !== 'available' && (
        <p className="empty-note stt-model-lock-note" id={lockNoteId}>{t('Available after the current download.')}</p>
      )}
      {selected && (
        <p className="empty-note stt-model-selected-note">{t('Selected for transcription')}{unsupported ? t(' · unavailable on this Mac') : model.status !== 'available' ? t(' · download required before dictating') : ''}
        </p>
      )}
    </li>
  );
}
