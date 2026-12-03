import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { initialSettings } from '../../src/domain/fixtures';
import { AppearanceTab } from '../../src/features/settings/AppearanceTab';
import { coerceSettings } from '../../src/services/settings';
import { renderWithApp } from './testUtils';

describe('interface language', () => {
  it('defaults older settings to System independently of dictation language', () => {
    expect(coerceSettings({ language: 'English (UK)' })).toMatchObject({
      uiLanguage: 'system', language: 'English (UK)',
    });
    expect(initialSettings).toHaveProperty('uiLanguage', 'system');
  });

  it('switches Appearance immediately without remounting the selected control', () => {
    renderWithApp(<AppearanceTab />);
    const picker = screen.getByRole('combobox', { name: 'App language' });
    fireEvent.change(picker, { target: { value: 'fr' } });
    expect(screen.getByText('Thème')).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Langue de l’application' })).toBe(picker);
    expect(document.documentElement.lang).toBe('fr');
    fireEvent.change(picker, { target: { value: 'es' } });
    expect(screen.getByText('Tema')).toBeVisible();
    expect(document.documentElement.lang).toBe('es');
  });
});
