import { useEffect, useState } from 'react';

const SHOW_AFTER_MS = 2000;

/** Show elapsed time only on a long wait. This is not audio length or an ETA. */
export function WaitClock() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const elapsed = performance.now() - start;
      if (elapsed >= SHOW_AFTER_MS) setSeconds(Math.floor(elapsed / 1000));
      const delay = elapsed < SHOW_AFTER_MS ? SHOW_AFTER_MS - elapsed : 1000 - elapsed % 1000;
      timer = window.setTimeout(tick, delay);
    }
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  if (seconds < SHOW_AFTER_MS / 1000) return null;
  return <span aria-hidden="true" className="hud-clock">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>;
}
