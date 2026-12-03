import { act, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShortcutsDialog } from '../../src/app/AppDialogs';
import { ShortcutRecorder } from '../../src/features/settings/ShortcutRecorder';
import { resetRecorderStore } from '../../src/features/settings/recorderStore';
import { resetActiveShortcut, setActiveShortcut } from '../../src/services/shortcut/activeShortcut';
import { setLanguage } from '../../src/i18n/locale';

afterEach(() => { setLanguage('en'); resetRecorderStore(); resetActiveShortcut(); });

describe('localized shortcut presentation', () => {
  it('translates the inactive single-key spoken text on the real setup card', () => {
    setActiveShortcut(null);
    const onChange = vi.fn();
    const { container } = render(<ShortcutRecorder defaultValue="Ctrl + Shift + Space" value="AltRight" onChange={onChange} variant="card" />);
    const keys = container.querySelector('.shortcut-card__keys')!;
    const spoken = keys.querySelector('.sr-only')!;
    for (const [locale, text] of [
      ['en', 'Right Option, not active'],
      ['fr', 'Option droite, inactif'],
      ['es', 'Opción derecha, no activo'],
    ]) {
      act(() => setLanguage(locale));
      expect(spoken.textContent).toBe(text);
      expect(spoken.closest('[aria-hidden="true"]')).toBeNull();
      expect(keys).toHaveAttribute('data-inactive', 'true');
      expect(keys.querySelector('kbd')?.textContent).toBe('⌥');
    }
    act(() => setActiveShortcut('AltRight'));
    expect(spoken.textContent).toBe('Opción derecha');
    expect(keys).not.toHaveAttribute('data-inactive');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('translates real shortcut-sheet page names without replacing canonical keyed rows', () => {
    render(<ShortcutsDialog shortcut="Ctrl + Space" opener={null} onClose={() => {}} />);
    const list = screen.getByRole('list', { name: 'Page shortcuts' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map(row => row.querySelector('span')?.textContent)).toEqual(['Home', 'History', 'Dictionary', 'Settings']);
    for (const [locale, names] of [
      ['fr', ['Accueil', 'Historique', 'Dictionnaire', 'Réglages']],
      ['es', ['Inicio', 'Historial', 'Diccionario', 'Ajustes']],
      ['en', ['Home', 'History', 'Dictionary', 'Settings']],
    ] as const) {
      act(() => setLanguage(locale));
      expect(within(screen.getByRole('dialog')).getAllByRole('listitem')).toEqual(rows);
      rows.forEach((row, index) => {
        expect(row.querySelector('span')?.textContent).toBe(names[index]);
        expect(row.querySelector('kbd')?.textContent).toBe(String(index + 1));
      });
    }
  });
});
