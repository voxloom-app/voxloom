import { Icon } from './Icon';
import { Knot } from './Knot';

type Signal = 'listening' | 'processing' | 'ok' | 'warn' | 'err';

/** One signal well: microphone in, pen on paper, then the delivery knot. */
export function HudSignal({ signal, level, processingArc }: { signal: Signal; level?: number; processingArc?: boolean }) {
  const echo = signal === 'listening' && level !== undefined ? {
    opacity: Math.min(1, level * 2),
    transform: `scale(${(1 + 0.3 * level).toFixed(3)})`,
  } : undefined;
  return <span aria-hidden="true" className="hud-signal">
    {(echo || (signal === 'processing' && processingArc)) && <span className="hud-ring" style={echo} />}
    {signal === 'listening' ? <Icon name="mic" size={15} />
      : signal === 'processing' ? <Icon name="edit" size={14} />
      : <Knot className="hud-knot" tone={signal} />}
  </span>;
}
