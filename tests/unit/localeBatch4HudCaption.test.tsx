import { render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { setLanguage } from '../../src/i18n/locale';
import { OverlayWaveformView } from '../../src/overlay/OverlayWaveformView';

afterEach(() => setLanguage('en'));

it.each([
  ['de', 'Eingefügt? · kopiert', 'Möglicherweise eingefügt; auch kopiert. Falls der Text fehlt, drücke {paste} zum Einfügen.'],
  ['pl', 'Wstawiono? · kopia', 'Tekst mógł zostać wstawiony; został też skopiowany. Jeśli go brakuje, naciśnij {paste}, aby go wkleić.'],
  ['uk', 'Вставлено? · у буфері', 'Можливо, текст уже вставлено; його також скопійовано. Якщо тексту немає, натисніть {paste}, щоб вставити.'],
])('%s keeps uncertainty and confirmed clipboard copy in a compact caption with full spoken recovery', (locale, visible, spoken) => {
  setLanguage(locale);
  for (const mac of [true, false]) {
    const { container, unmount } = render(<OverlayWaveformView levels={[]} waveform="result-unverified" result="maybe-copied" mac={mac} />);
    expect(container.querySelector('.hud-label')?.textContent).toBe(visible);
    expect(screen.getByRole('status').textContent).toBe(spoken.replace('{paste}', mac ? (locale === 'de' ? 'Befehl V' : 'Command V') : 'Control V'));
    expect(container.querySelector('.hud-label')).toHaveAttribute('aria-hidden', 'true');
    unmount();
  }
});

it.each([true, false])('pl copied result retains its confirmed copy and paste key (Mac=%s)', mac => {
  setLanguage('pl');
  const { container } = render(<OverlayWaveformView levels={[]} waveform="result-copied" result="copied" mac={mac} />);
  expect(container.querySelector('.hud-label')?.textContent).toBe(`Skopiowano · ${mac ? '⌘V' : 'Ctrl+V'}`);
  expect(screen.getByRole('status').textContent).toBe(`Skopiowano. Naciśnij ${mac ? 'Command V' : 'Control V'}, aby wkleić`);
});

it.each([
  ['pl', 'Rozpoznaję'], ['de', 'Erkenne'], ['nl', 'Transcriptie'],
  ['uk', 'Розпізнаю'], ['ru', 'Распознаю'], ['pt-BR', 'Transcrição'],
])('%s uses a concise truthful processing status in both the HUD caption and live region', (locale, expected) => {
  setLanguage(locale);
  const { container } = render(<OverlayWaveformView levels={[]} waveform="processing" />);
  expect(container.querySelector('.hud-caption')).toHaveTextContent(expected);
  expect(screen.getByRole('status')).toHaveTextContent(expected);
});
