import { t, uiError, useT } from '../../i18n';
import { useCallback, useState, type ReactNode, type RefObject } from 'react';
import { HudSignal } from '../../components/HudSignal';
import { KeyCombo } from '../../components/KeyCombo';
import type { DeliveryOutcome } from '../../services/delivery/types';
import type { DogfoodPhase } from '../../services/stt/dogfoodPhase';

/** The note wears the HUD's signals: listening (lime), writing (cyan), then the knot. */
export type PracticeLook = 'idle' | 'listening' | 'writing' | 'done' | 'trouble';

export function practiceLook(phase: DogfoodPhase, status: DeliveryOutcome['status'] | undefined, hinted: boolean): PracticeLook {
  if (phase === 'starting' || phase === 'recording') return 'listening';
  if (phase === 'transcribing' || phase === 'cleaning') return 'writing';
  if (hinted || phase === 'error') return 'trouble';
  if (phase === 'success' && status) return status === 'inserted' ? 'done' : 'trouble';
  return 'idle';
}

const signals = { idle: 'listening', listening: 'listening', writing: 'processing', done: 'ok', trouble: 'warn' } as const;

interface PracticeStepProps {
  heading: RefObject<HTMLHeadingElement | null>;
  field: RefObject<HTMLTextAreaElement | null>;
  mode: 'hold' | 'tap';
  holdDone: boolean;
  tapDone: boolean;
  ready: boolean;
  look: PracticeLook;
  /** The one live status line for this step. */
  status: string;
  busy: boolean;
  /** A try has finished or been refused, so a retry means something. */
  attempted: boolean;
  shortcut: string;
  onRetry: () => void;
  onCheck: () => void;
}

/** Step 3: three beats beside one note. The beats follow the real capture, not a script. */
export function PracticeStep({ heading, field, mode, holdDone, tapDone, ready, look, status, busy, attempted, shortcut, onRetry, onCheck }: PracticeStepProps) {
  useT();
  const [armed, setArmed] = useState(false);
  const checkButton = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    return () => {
      if (document.activeElement === button) field.current?.focus();
    };
  }, [field]);
  const both = holdDone && tapDone;
  const keys = <KeyCombo combo={shortcut} />;
  const beats: ReactNode[] = mode === 'tap'
    ? [t('Click in the note.'), <>{t('Double-tap ')}{keys}{t(', let go, and speak.')}</>, t('Press it once more. Your words land in the note.') ]
    : [t('Click in the note.'), <>{t('Hold ')}{keys}{t(' and say a short sentence.')}</>, t('Let go. Your words land in the note.') ];
  const current = look === 'done' ? 3 : look === 'writing' ? 2 : look === 'listening' || armed ? 1 : 0;
  return <div className="practice" data-armed={armed || undefined} data-look={look} data-mode={mode}>
    <div className="practice__folio">
      <span className="guided-kicker">{t('03 / First words')}</span><i aria-hidden="true" />
      <div className="guided-modes" aria-label={t('Two ways to use the same shortcut')}><span aria-current={mode === 'hold' ? 'step' : undefined} data-done={holdDone || undefined}>{holdDone ? '✓' : '1'}{t(' Hold to talk')}</span><span aria-current={mode === 'tap' ? 'step' : undefined} data-done={tapDone || undefined}>{tapDone ? '✓' : '2'}{t(' Double-tap')}</span></div>
    </div>
    <div className="practice__spread">
      <div className="practice__task guided-hero">
        <h2 id="guided-heading" ref={heading} tabIndex={-1}>{both ? t('Both ways. All yours.') : mode === 'tap' ? t('Now, go hands-free.') : holdDone ? t('That’s hold to talk.') : t('First, hold to talk.')}</h2>
        <p className="practice__lede">{both ? t('You’ve tried both ways. Use whichever suits the moment.')
          : mode === 'tap' ? t('Hands-free keeps listening after you let go, for longer thoughts.')
            : holdDone ? t('Your words are in the note. Choose Try double-tap for the second way.')
              : t('Say anything. Your words only go into this note.')}</p>
        <ol className="practice__beats">
          {beats.map((beat, index) => <li data-state={index < current ? 'done' : index === current ? 'current' : undefined} key={index}>
            <b aria-hidden="true">{index < current ? '✓' : index + 1}</b><span>{beat}{index < current && <span className="sr-only">{t(' Done.')}</span>}</span>
          </li>)}
        </ol>
      </div>
      <div className="practice__desk">
        <div className="practice-note">
          <div className="practice-note__head">
            <span>{t('Practice note')}</span>
            <span className="practice-note__signal"><HudSignal signal={signals[look]} /><span role="status">{look === 'trouble' ? uiError(status) : t(status)}</span></span>
          </div>
          <textarea aria-label={t('Practice dictation field')} defaultValue="" dir="auto" onBlur={() => setArmed(false)} onFocus={() => setArmed(true)}
            placeholder={mode === 'tap' ? t('Try: Now I can speak hands-free.') : t('Try: My first words with Voxloom.')} ref={field} />
        </div>
        {!ready && <p className="form-error">{t('Check permissions, voice pack and registered shortcut before retrying.')}</p>}
        <div className="guided-practice-actions">
          {(busy || attempted) && <button className="btn" onClick={onRetry} type="button">{busy ? t('Cancel dictation') : t('Try again')}</button>}
          {!ready && <button className="btn" onClick={onCheck} ref={checkButton} type="button">{t('Check again')}</button>}
          <p className="guided-mini">{t('Esc cancels without inserting.')}</p>
        </div>
      </div>
    </div>
  </div>;
}
