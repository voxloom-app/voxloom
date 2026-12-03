import { t, useT } from '../../i18n';
/** Boot-hydrate placeholder (N8), shared by History, Dictionary and Settings. */
export function BootHydratePlaceholder({ title }: { title: string }) {
  useT();
  return (
    <section aria-busy="true" aria-labelledby="boot-hydrate-title">
      <header className="page-head">
        <h1 id="boot-hydrate-title">{t(title)}</h1>
      </header>
      <div className="empty boot-loading">
        <span aria-hidden="true" className="spin" />
        <b>{t('Loading saved data for this device…')}</b>
        <span className="sr-only" role="status">{t('Loading…')}</span>
      </div>
    </section>
  );
}
