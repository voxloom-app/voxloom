import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HudPreview } from '../../src/components/HudPreview';
import { WAVEFORM_SAMPLES } from '../../src/components/Waveform';
import { OverlayWaveformView } from '../../src/overlay/OverlayWaveformView';

describe('HUD signal well', () => {
  it('keeps a mic visible in silence and exchanges it for a pen when recording stops', () => {
    const { container, rerender } = render(<OverlayWaveformView levels={[]} waveform="silent" />);
    const signal = container.querySelector('.hud-signal');
    expect(signal?.querySelector('[data-icon="mic"]')).not.toBeNull();
    expect(signal).toHaveAttribute('aria-hidden', 'true');
    rerender(<OverlayWaveformView levels={[]} waveform="processing" />);
    expect(container.querySelector('.hud-signal')).toBe(signal);
    expect(signal?.querySelector('[data-icon="mic"]')).toBeNull();
    expect(signal?.querySelector('[data-icon="edit"]')).not.toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('.hud-caption')).toHaveTextContent('Transcribing');
  });

  it('echoes the newest live sample, then sinks back in a pause', () => {
    const { container, rerender } = render(<OverlayWaveformView levels={[0]} waveform="silent" />);
    const ring = container.querySelector<HTMLElement>('.hud-ring')!;
    const expectRing = (opacity: string, scale: string) => {
      expect(ring.style.opacity).toBe(opacity);
      expect(ring.style.transform).toBe(`scale(${scale})`);
    };
    expectRing('0', '1.000');
    rerender(<OverlayWaveformView levels={[0, .25]} waveform="silent" />);
    expectRing('0.5', '1.075');
    rerender(<OverlayWaveformView levels={[.25, 1]} waveform="silent" />);
    expectRing('1', '1.300');
    rerender(<OverlayWaveformView levels={[1, 0]} waveform="silent" />);
    expectRing('0', '1.000');
  });

  it.each([
    ['result-copied', 'circle.knot__core'], ['result-unverified', 'path.knot__core'], ['result-failed', 'circle.knot__fray'],
  ] as const)('ties a distinct knot for %s', (waveform, shape) => {
    const { container } = render(<OverlayWaveformView levels={[]} waveform={waveform} />);
    expect(container.querySelector(`.hud-knot ${shape}`)).not.toBeNull();
    expect(container.querySelector('.hud-ring')).toBeNull();
  });

  it('uses the real signal and bars for the still preview without exposing another live meter', () => {
    const { container } = render(<HudPreview />);
    expect(container.querySelector('.hud-signal [data-icon="mic"]')).not.toBeNull();
    expect(container.querySelectorAll('.wave i')).toHaveLength(WAVEFORM_SAMPLES);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
