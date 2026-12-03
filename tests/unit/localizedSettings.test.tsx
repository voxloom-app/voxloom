import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../src/i18n/locale';
import { Settings } from '../../src/features/settings/Settings';
import { SpeechPane } from '../../src/features/settings/CapturePanes';
import { renderWithApp } from './testUtils';
import { useApp } from '../../src/app/AppContext';

afterEach(() => setLanguage('en'));
function LanguageValue() { return <output data-testid="dictation-language">{useApp().state.settings.language}</output>; }
describe('localized settings', () => {
  it('translates the path, pane heading and help in French', () => {
    setLanguage('fr');
    renderWithApp(<Settings onSetup={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Réglages', level: 1 })).toBeVisible();
    expect(screen.getByRole('tab', { name: /^Apparence:/ })).toBeVisible();
  });
  it('keeps persisted dictation language values canonical while displaying Spanish', () => {
    setLanguage('es');
    renderWithApp(<><SpeechPane /><LanguageValue /></>);
    const picker = screen.getByRole('combobox', { name: 'Idioma' });
    fireEvent.change(picker, { target: { value: 'English (UK)' } });
    expect(screen.getByTestId('dictation-language')).toHaveTextContent('English (UK)');
    expect(screen.getByRole('option', { name: 'Inglés (Reino Unido)' })).toHaveValue('English (UK)');
  });
});
