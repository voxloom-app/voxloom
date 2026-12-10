import { render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { t } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';
import { OverlayWaveformView } from '../../src/overlay/OverlayWaveformView';

afterEach(() => setLanguage('en'));

it('Arabic keeps conversion-to-text meaning in the compact processing caption and complete live status', () => {
  setLanguage('ar');
  const { container } = render(<OverlayWaveformView levels={[]} waveform="processing" />);
  expect(t('Transcribing')).toBe('يحوّل لنص');
  expect(container.querySelector('.hud-caption')?.textContent).toBe('يحوّل لنص');
  expect(container.querySelector('.hud-caption')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByRole('status').textContent).toBe('يحوّل لنص');
  // The separate full prose/onboarding frame is not abbreviated.
  expect(t('Transcribing…')).toBe('يحوّل إلى نص…');
});

it.each([true, false])('Arabic retains full spoken paste and uncertainty recovery (Mac=%s)', mac => {
  setLanguage('ar');
  const paste = `\u2068${mac ? 'Command V' : 'Control V'}\u2069`;
  const { rerender } = render(<OverlayWaveformView levels={[]} waveform="result-copied" result="copied" mac={mac} />);
  expect(screen.getByRole('status').textContent).toBe(`نُسخ. اضغط على ${paste} للصق`);
  rerender(<OverlayWaveformView levels={[]} waveform="result-unverified" result="maybe-copied" mac={mac} />);
  expect(screen.getByRole('status').textContent).toBe(`ربما أُدرج النص؛ وقد نُسخ أيضًا. إذا لم تجده، فاضغط على ${paste} للصقه.`);
  rerender(<OverlayWaveformView levels={[]} waveform="result-failed" result="insert-failed" mac={mac} />);
  expect(screen.getByRole('status').textContent).toBe('تعذّر الإدراج');
  rerender(<OverlayWaveformView levels={[]} waveform="result-failed" result="transcribe-failed" mac={mac} />);
  expect(screen.getByRole('status').textContent).toBe('تعذّر التحويل');
});
