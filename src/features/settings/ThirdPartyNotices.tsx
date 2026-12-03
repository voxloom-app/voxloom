import { t, useT } from '../../i18n';
import { useState } from 'react';
import { Dialog } from '../../components/Dialog';
import notices from '../../../src-tauri/licenses/insertion/THIRD-PARTY-NOTICES.txt?raw';

export function ThirdPartyNotices() {
  useT();
  const [opener, setOpener] = useState<HTMLElement | null>(null);

  return (
    <>
      <button
        className="btn"
        onClick={(event) => setOpener(event.currentTarget)}
        type="button"
      >{t('Third-Party Notices')}</button>
      {opener && (
        <Dialog label={t('Third-Party Notices')} onClose={() => setOpener(null)} opener={opener}>
          <h2>{t('Third-Party Notices')}</h2>
          <div
            aria-label={t('License texts')}
            role="region"
            style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
            tabIndex={0}
          >{notices}</div>
          <div className="sheet-acts">
            <button className="btn" onClick={() => setOpener(null)} type="button">{t('Done')}</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
