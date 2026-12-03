import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';
import { Toast } from '../../src/components/Toast';
import { createGuidedSetup, type SetupBoundary } from '../../src/features/onboarding/guidedSetup';
import type { DogfoodResult } from '../../src/services/stt/dogfoodPath';
import { OverlayApp } from '../../src/overlay/OverlayApp';
import { listen } from '@tauri-apps/api/event';

afterEach(() => { setLanguage('en'); vi.restoreAllMocks(); });
describe('presentation and semantic separation', () => {
  it('keeps severity independent of the displayed translation', () => {
    setLanguage('fr');
    const { container } = render(<Toast message="Copy failed" />);
    expect(container.querySelector('.t-err')).toHaveTextContent('Échec de la copie');
  });
  it('preserves interpolation values even when a spelling matches an English UI label', () => {
    setLanguage('fr');
    expect(t('Already in your dictionary: Home')).toBe('Déjà dans votre dictionnaire : Home');
  });
  it('credits owned insertion without testing English diagnostic prose', async () => {
    const io: SetupBoundary = {
      native: true, activeShortcut: () => 'Ctrl + Space',
      query: async () => ({ microphone: 'authorized', accessibility: 'authorized' }),
      request: async () => {}, openSettings: async () => {},
      readiness: async modelId => ({ modelId, ready: true, reason: null }),
      download: async () => {}, cancelDownload: async () => {},
    };
    const setup = createGuidedSetup(io, () => 'whisper-base.en', () => 'Ctrl + Space');
    await setup.start(); await setup.next(); await setup.next();
    const field = document.createElement('textarea');
    document.body.append(field); field.focus();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const lease = await setup.begin('hold');
    expect(setup.insert(lease!, 'Synthetic practice', field)).toBe(true);
    setup.result(lease!, { transcript: { text: 'Synthetic practice' }, delivery: { status: 'inserted', detail: 'Champ Voxloom' } } as DogfoodResult);
    expect(setup.getSnapshot().holdDone).toBe(true);
    field.remove();
  });
  it('adopts locale metadata on the existing listen-only HUD event', async () => {
    const callbacks = new Map<string, (event: { payload: unknown }) => void>();
    vi.mocked(listen).mockImplementation(async (name, handler) => {
      callbacks.set(String(name), handler as (event: { payload: unknown }) => void);
      return () => {};
    });
    render(<OverlayApp />);
    await waitFor(() => expect(callbacks.has('overlay:waveform')).toBe(true));
    act(() => callbacks.get('overlay:waveform')!({ payload: { locale: 'es', waveform: 'result-copied', result: 'copied' } }));
    expect(screen.getByRole('status')).toHaveTextContent('Copiado. Pulsa Comando V para pegar');
    expect(document.documentElement.lang).toBe('es');
  });
});
