import { t, useT } from '../../i18n';
import { type CaptureProps, runState } from '../../features/home/captureRun';

/**
 * A run seen from another page (ui-iter-21): Start lives on Home's stage, but a run you
 * started there, or with the shortcut, can be finished from anywhere. While it listens the
 * rail's foot offers Stop and Cancel; while Voxloom writes it says so. What the run did is
 * not the rail's to say: Home's stage, the HUD and History show it. Renders nothing otherwise.
 */
export function RailRun({ dogfood }: Pick<CaptureProps, 'dogfood'>) {
  useT();
  const state = runState(dogfood);
  if (state === 'starting') {
    return (
      <div className="rail-run">
        <p className="rail-run__busy" role="status">{t('Starting…')}</p>
        <button className="quiet-button rail-run__cancel" onClick={() => dogfood.cancel()} type="button">{t('Cancel')}</button>
      </div>
    );
  }
  if (state === 'recording') {
    return (
      <div className="rail-run">
        <button className="btn rail-run__stop" onClick={() => { void dogfood.stop(); }} type="button">
          <span aria-hidden="true" className="rec-dot" />{t(' Stop')}</button>
        <button className="quiet-button rail-run__cancel" onClick={() => dogfood.cancel()} type="button">{t('Cancel')}</button>
      </div>
    );
  }
  if (state === 'busy') {
    // The toast already announces both processing phases.
    return <p className="rail-run__busy">{dogfood.phase === 'cleaning' ? t('Cleaning up…') : t('Transcribing…')}</p>;
  }
  return null;
}
