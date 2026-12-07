import { render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLanguage } from '../../src/i18n/locale';
import { OverlayWaveformView } from '../../src/overlay/OverlayWaveformView';

afterEach(() => setLanguage('en'));

it.each([
  ['uk', 'Розпізнаю'], ['ru', 'Распознаю'], ['pt-BR', 'Transcrição'],
])('%s uses a concise truthful processing status in both the HUD caption and live region', (locale, expected) => {
  setLanguage(locale);
  const { container } = render(<OverlayWaveformView levels={[]} waveform="processing" />);
  expect(container.querySelector('.hud-caption')).toHaveTextContent(expected);
  expect(screen.getByRole('status')).toHaveTextContent(expected);
});
