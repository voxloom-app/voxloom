import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Onboarding } from '../../src/features/onboarding/Onboarding';
import { setLanguage } from '../../src/i18n/locale';
import { renderWithApp } from './testUtils';

afterEach(() => setLanguage('en'));
describe('localized guided setup', () => {
  it('translates the welcome and gesture guide but keeps speech samples in English', () => {
    setLanguage('fr');
    renderWithApp(<Onboarding onClose={() => {}} />);
    expect(screen.getByRole('main', { name: 'Configurer Voxloom' })).toBeVisible();
    expect(screen.getByRole('button', { name: /Aperçu des gestes/ })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Aperçu des gestes/ }));
    expect(screen.getByRole('heading', { name: 'Guide des gestes' })).toBeVisible();
    expect(screen.getByText('Meet me at noon.')).toBeVisible();
    expect(document.title).toBe('Configurer Voxloom');
  });
});
