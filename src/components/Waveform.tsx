import { t, useT } from '../i18n';
import type { CSSProperties } from 'react';

/** One bar per 50ms RMS sample: a short trail flowing away from the mic. */
export const WAVEFORM_SAMPLES = 17;

/** Lift conversational levels above the floor without flattening louder syllables. */
export function toDisplayLevel(level: number): number {
  const floor = 0.0015;
  if (!Number.isFinite(level) || level <= floor) return 0;
  const rms = (Math.min(1, level) - floor) / (1 - floor);
  // Half the scale resolves quiet syllables; the linear half retains differences
  // between normal speech and louder peaks instead of pegging the meter.
  const knee = 0.012;
  const sensitive = (1 + knee) * rms / (rms + knee);
  return (sensitive + rms) / 2;
}

type Form = 'meter' | 'tide' | 'knot';
type BarStyle = CSSProperties & { '--tide-hold'?: number; '--tide-step'?: string };

/** The same bars carry the live trail into an independent processing animation. */
export function Waveform({ levels, form = 'meter' }: { levels: readonly number[]; form?: Form }) {
  useT();
  const meter = form === 'meter';
  return <span aria-label={meter ? t('Microphone level') : undefined} aria-hidden={meter ? undefined : true}
    className="wave" data-form={form} role={meter ? 'img' : undefined}>
    {levels.map((level, i) => {
      // The row is reversed visually. Keep each live height in place at the
      // handoff, but run the crest and result offsets by physical slot.
      const slot = levels.length - 1 - i;
      const height = (3 + 15 * level) / 18;
      let style: BarStyle = { transform: `scaleY(${height})` };
      if (form === 'tide') {
        style = { '--tide-hold': height, '--tide-step': `${slot * 84}ms` };
      } else if (form === 'knot') {
        // Bar centers are 6px apart (4px bar + 2px gap).
        style = { transform: `translateX(${-20 - slot * 6}px) scale(.45, .1)` };
      }
      return <i key={i} style={style} />;
    })}
  </span>;
}
