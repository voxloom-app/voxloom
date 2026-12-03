import { t, useT } from '../../i18n';
import { useLayoutEffect, useRef } from 'react';
import { useApp } from '../../app/AppContext';
import { Switch } from '../../components/Switch';
import { isCleanupActive } from '../../domain/cleanup';
import {
  CLEANUP_DOWNLOAD, CLEANUP_DOWNLOAD_CANCEL, CLEANUP_HELP, CLEANUP_LABEL, CLEANUP_MODEL_LABEL, CLEANUP_REFRESH, CLEANUP_SWITCH, CLEANUP_TAG,
  cleanupDownloadingLabel, cleanupModelNote,
} from './cleanupCopy';
import { chosenCleanupModel, chosenModelReady } from './cleanupModelChoice';
import { CleanupQualityModel } from './CleanupQualityModel';
import { useCleanupDownload } from './useCleanupDownload';
import { cleanupShown, type CleanupModel } from './useCleanupModel';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]';

function focusableIn(row: Element | null | undefined): HTMLElement | null {
  return row?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
}

/**
 * Local cleanup rows (BUS-16 PR 2c). Turning cleanup on is the only place
 * that writes the explicit `cleanupOptIn` key; it needs the chosen model
 * verified (Qwen3 0.6B unless the 4B was picked, BUS-229) and a bundled
 * worker. Turning it off is always allowed. Rendered only when
 * `cleanupShown` says so, the same gate as the writing-style captions.
 */
export function CleanupSettings({ isNative, model }: { isNative: boolean; model: CleanupModel }) {
  useT();
  const { settings, state } = useApp();
  const update = settings.update;
  const active = isCleanupActive(state.settings);
  const { refresh, view } = model;
  const download = useCleanupDownload(model);
  const busy = download.downloading;
  const shown = cleanupShown(model, active);
  const firstRow = useRef<HTMLDivElement>(null);
  const modelRow = useRef<HTMLDivElement>(null);
  const qualityRow = useRef<HTMLDivElement>(null);
  const savedModel = state.settings.cleanupModelId;
  const ready = chosenModelReady(view, savedModel);
  const focusAfterHide = useRef<HTMLElement | null>(null);
  const checking = view.kind === 'checking';

  // Turning cleanup off can close the gate and remove the focused switch:
  // hand focus to the next control (or the previous one), not the page body.
  useLayoutEffect(() => {
    if (shown || !focusAfterHide.current) return;
    focusAfterHide.current.focus();
    focusAfterHide.current = null;
  }, [shown]);

  const setActive = (on: boolean) => {
    if (on) {
      if (!chosenModelReady(view, savedModel)) return;
      update({ key: 'cleanupModelId', value: chosenCleanupModel(view.status, savedModel).id });
    }
    if (!on && !cleanupShown(model, false)) {
      const lastRow = qualityRow.current ?? modelRow.current;
      focusAfterHide.current = focusableIn(lastRow?.nextElementSibling)
        ?? focusableIn(firstRow.current?.previousElementSibling);
    }
    // Sophie's single-key call: only the opt-in is written. The legacy
    // `cleanupEnabled` is left as loaded (one render batch, one save).
    update({ key: 'cleanupOptIn', value: on });
  };

  if (!shown) return null;

  // This row is the default model's; the 4B row shows its own download.
  const ownDownload = view.kind === 'status' && download.modelId === view.status.id;
  const downloading = ownDownload && download.downloading;
  const notes = [t(cleanupModelNote(view)), ownDownload && download.note ? t(download.note) : null].filter(Boolean).join(' ');
  // BUS-181: offered only once the status says the model is missing.
  const offerDownload = download.supported && view.kind === 'status' && !view.status.available;
  const noteId = 'settings-cleanup-model-note';
  return <>
    <div className="frow" data-path-stop="cleanup" ref={firstRow}>
      <span className="frow__label">
        <span>{t(CLEANUP_LABEL)}</span>
        <span className="tag">{t(CLEANUP_TAG)}</span>
        <small className="frow__help" id="settings-cleanup-help">{t(CLEANUP_HELP)}</small>
      </span>
      <Switch
        aria-describedby={`settings-cleanup-help ${noteId}`}
        checked={active}
        disabled={!active && !ready}
        hideLabel
        label={t(CLEANUP_SWITCH)}
        onChange={setActive}
      />
    </div>
    <div className="frow" ref={modelRow}>
      <span className="frow__label">
        <span>{t(CLEANUP_MODEL_LABEL)}</span>
        <small className="frow__help" id={noteId} role="status">
          {notes}
        </small>
      </span>
      {isNative && (
        <span className="frow__control">
          {/* aria-disabled, not disabled: a disabled button drops focus to the body. */}
          {(offerDownload || downloading) && (
            <button
              aria-disabled={busy}
              className="btn"
              onClick={() => { if (!busy && view.kind === 'status') void download.start(view.status.id); }}
              type="button"
            >
              {downloading ? cleanupDownloadingLabel(download.ratio) : t(CLEANUP_DOWNLOAD)}
            </button>
          )}
          {downloading && (
            <button className="btn" onClick={download.cancel} type="button">{t(CLEANUP_DOWNLOAD_CANCEL)}</button>
          )}
          <button
            aria-disabled={busy || checking}
            className="btn"
            onClick={() => { if (!busy && !checking) void refresh(); }}
            type="button"
          >
            {t(CLEANUP_REFRESH)}
          </button>
        </span>
      )}
    </div>
    {isNative && view.kind === 'status' && (
      <CleanupQualityModel download={download} model={model} rowRef={qualityRow} status={view.status} />
    )}
  </>;
}
