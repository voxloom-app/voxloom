import { Icon } from './Icon';
import { Knot } from './Knot';

type Signal = 'listening' | 'processing' | 'ok' | 'warn' | 'err';

/** One signal well: microphone in, pen on paper, then the delivery knot. */
export function HudSignal({ signal, level }: { signal: Signal; level?: number }) {
  return <span aria-hidden="true" className="hud-signal">
    {signal === 'listening' && level !== undefined && <span className="hud-ring" style={{
      // Keep a legible ring with a small brightness swing rather than an on/off flash.
      opacity: .42 + .12 * level,
      transform: `scale(${1 + .14 * level})`,
    }} />}
    {signal === 'listening' ? <Icon name="mic" size={15} />
      : signal === 'processing' ? <Icon name="edit" size={14} />
      : <Knot className="hud-knot" tone={signal} />}
  </span>;
}
