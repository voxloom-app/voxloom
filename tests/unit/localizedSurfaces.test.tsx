import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../src/i18n/locale';
import { Sidebar } from '../../src/app/shell/Sidebar';
import { OverlayWaveformView, resultText, spokenResultText } from '../../src/overlay/OverlayWaveformView';
import { renderWithApp } from './testUtils';

afterEach(() => setLanguage('en'));
describe('localized shell and HUD', () => {
  it('changes navigation names live while keeping navigation tokens and state intact', () => {
    renderWithApp(<Sidebar screen="home" shortcut="Ctrl + Space" status="Ready" onNavigate={() => {}} onReset={() => {}} />);
    act(() => setLanguage('fr'));
    expect(screen.getByRole('button', { name: 'Accueil' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Historique' })).toBeVisible();
    act(() => setLanguage('es'));
    expect(screen.getByRole('button', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
  });
  it('localizes both compact and spoken HUD recovery text without changing paste keys', () => {
    setLanguage('fr');
    expect(resultText('copied', true)).toBe('Copié · ⌘V pour coller');
    expect(spokenResultText('copied', false)).toBe('Copié. Appuyez sur Contrôle V pour coller');
    renderWithApp(<OverlayWaveformView levels={[]} waveform="processing" />);
    expect(screen.getByRole('status')).toHaveTextContent('Transcription');
  });
});
