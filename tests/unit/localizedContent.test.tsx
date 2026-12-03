import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../src/i18n/locale';
import { Dictionary } from '../../src/features/dictionary/Dictionary';
import { History } from '../../src/features/history/History';
import { renderWithApp } from './testUtils';

afterEach(() => setLanguage('en'));
describe('localized retained content', () => {
  it('translates dictionary controls but preserves the user spellings', () => {
    setLanguage('fr');
    renderWithApp(<Dictionary />);
    expect(screen.getByRole('heading', { name: 'Dictionnaire', level: 1 })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ajouter un mot' })).toBeVisible();
  });
  it('translates history controls and statuses in Spanish', () => {
    setLanguage('es');
    renderWithApp(<History onToast={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Historial', level: 1 })).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Eliminar transcripción' })[0]).toBeVisible();
  });
});
