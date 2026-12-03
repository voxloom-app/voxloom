import { t, useT } from '../../i18n';
import type { RefObject } from 'react';
import { initialSettings } from '../../domain/fixtures';
import { ShortcutRecorder } from '../settings/ShortcutRecorder';
import { GestureScore, scores } from './GestureScore';

interface ShortcutStepProps {
  heading: RefObject<HTMLHeadingElement | null>;
  shortcut: string;
  onChange: (value: string) => void;
}

/** Step 2: your keys on the left; on the right, the two ways they work. */
export function ShortcutStep({ heading, shortcut, onChange }: ShortcutStepProps) {
  useT();
  return <div className="shortcut-step">
    <div className="shortcut-step__folio"><span className="guided-kicker">{t('02 / Make it yours')}</span><i aria-hidden="true" /></div>
    <div className="shortcut-step__spread">
      <div className="shortcut-step__task guided-hero">
        <h2 id="guided-heading" ref={heading} tabIndex={-1}>{t('Your shortcut.')}<br />{t('Two ways to talk.')}</h2>
        <p className="guided-intro">{t('Voxloom types what you say wherever you’re writing. Keep these keys, or pick your own.')}</p>
        <ShortcutRecorder defaultValue={initialSettings.shortcut} id="onboarding-shortcut" onChange={onChange} value={shortcut} variant="card" />
      </div>
      <section aria-labelledby="shortcut-ways" className="shortcut-ways">
        <div className="shortcut-ways__caption"><h3 id="shortcut-ways">{t('Two ways to use it')}</h3><span>{t('You’ll try both next')}</span></div>
        <ul>
          <li>
            <strong>{t('Hold to talk')}</strong><span>{t('For a quick thought.')}</span>
            <p className="sr-only">{t(scores.hold.instruction)}</p><GestureScore gesture="hold" />
          </li>
          <li>
            <strong>{t('Hands-free')}</strong><span>{t('For longer thoughts.')}</span>
            <p className="sr-only">{t(scores.tap.instruction)}</p><GestureScore gesture="tap" />
          </li>
        </ul>
        <p className="shortcut-ways__tip"><b>{t('One key:')}</b>{t(' choose Change shortcut, then press just one key, like Right Option, Right Command or F13–F19. It uses the Accessibility access you allowed in step 1. ')}<span className="guided-settings-note">{t('You can change this later in Settings.')}</span></p>
      </section>
    </div>
  </div>;
}
