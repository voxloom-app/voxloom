import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ShortcutDemo } from '../../src/app/ShortcutDemo';
import { ModelCard } from '../../src/features/settings/ModelCard';
import { Waveform } from '../../src/components/Waveform';
import { setLanguage } from '../../src/i18n/locale';

afterEach(() => setLanguage('en'));
describe('localized secondary copy and units', () => {
  it('formats model size, progress, and model language without changing model identity', () => {
    setLanguage('fr');
    render(<ModelCard model={{ id: 'whisper-large-v3-turbo', label: 'Whisper Large v3 Turbo (English)', sizeBytes: 1_624_555_275, status: 'downloading' }} selected progress={{ ratio: .45, bytesReceived: 731_049_874, bytesTotal: 1_624_555_275, modelId: 'whisper-large-v3-turbo' }} failure={undefined} onSelect={() => {}} onDownload={() => {}} onCancel={() => {}} />);
    expect(screen.getByText('1,62 Go')).toBeVisible();
    expect(screen.getByRole('radio')).toHaveAttribute('value', 'whisper-large-v3-turbo');
    expect(screen.getByText(/45\s%/)).toBeVisible();
    expect(screen.getByText('Whisper Large v3 Turbo (Anglais)')).toBeVisible();
  });
  it('updates help and microphone accessibility names live', () => {
    render(<><ShortcutDemo shortcut="Ctrl + Space" native={false} /><Waveform levels={[]} /></>);
    act(() => setLanguage('es'));
    expect(screen.getByRole('heading', { name: 'Teclas de dictado' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Nivel del micrófono' })).toBeVisible();
    expect(screen.getByRole('button', { name: /Reproducir ejemplo/ })).toBeVisible();
  });
});
