import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as messages from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';
import { WordDialog } from '../../src/features/dictionary/WordDialog';

const spellings = ['{constructor}', '{toString}', '{__proto__}', '{word}', 'Home', 'not active', 'Technical detail: {detail}', 'Already in your dictionary: Home'];

afterEach(() => { setLanguage('en'); vi.restoreAllMocks(); });

describe('structured dictionary duplicate presentation', () => {
  it.each(spellings)('keeps %s opaque through the real duplicate dialog and live locale changes', (word) => {
    const translate = vi.spyOn(messages, 't');
    const onSave = vi.fn();
    render(<WordDialog words={[word]} opener={null} onClose={() => {}} onSave={onSave} />);
    const field = screen.getByRole('textbox', { name: 'Word' });
    fireEvent.change(field, { target: { value: `  ${word}  ` } });
    fireEvent.submit(field.closest('form')!);

    for (const [locale, prefix] of [
      ['en', 'Already in your dictionary: '],
      ['fr', 'Déjà dans votre dictionnaire : '],
      ['es', 'Ya está en tu diccionario: '],
    ]) {
      act(() => setLanguage(locale));
      expect(screen.getByRole('alert').textContent).toBe(prefix + word);
      expect(field).toHaveAccessibleDescription(prefix + word);
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(field).toHaveValue(`  ${word}  `);
      expect(screen.getByRole('textbox')).toBe(field);
    }
    expect(onSave).not.toHaveBeenCalled();
    // Observe the real translator, not a replacement: only the known template
    // may be source text; spellings cross the presentation boundary as values.
    expect(translate).toHaveBeenCalledWith('Already in your dictionary: {word}', { word });
    expect(translate).not.toHaveBeenCalledWith(`Already in your dictionary: ${word}`);
  });
});
