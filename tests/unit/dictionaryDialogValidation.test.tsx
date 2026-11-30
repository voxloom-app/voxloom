import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { validateWord } from '../../src/domain/dictionary';
import { Dictionary } from '../../src/features/dictionary/Dictionary';
import { renderWithApp } from './testUtils';

describe('dictionary dialog spelling preservation', () => {
  it.each([64, 8192])('saves all %i valid characters and leaves duplicate input/error intact', async (length) => {
    const user = userEvent.setup();
    renderWithApp(<Dictionary />);
    const word = 'A'.repeat(length);
    expect(validateWord(word, [])).toEqual({ ok: true, word });
    const add = screen.getByRole('button', { name: 'Add a word' });
    await user.click(add);
    fireEvent.change(screen.getByRole('textbox', { name: 'Word' }), { target: { value: word } });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: `Edit ${word}` })).toBeInTheDocument();
    expect(document.querySelector('.term-row[data-saved] strong')?.textContent).toBe(word);
    await user.click(add);
    const field = screen.getByRole('textbox', { name: 'Word' });
    fireEvent.change(field, { target: { value: word } });
    await user.keyboard('{Enter}');
    expect(field).toHaveValue(word);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(`${word} is already in your dictionary.`);
    expect(screen.getByRole('alert').textContent).toBe(`${word} is already in your dictionary.`);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getAllByRole('listitem').filter((row) => row.querySelector('strong')?.textContent === word)).toHaveLength(1);
    expect(add).toHaveFocus();
  });
});
