import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Dictionary } from '../../src/features/dictionary/Dictionary';
import { renderWithApp } from './testUtils';

const terms = () => screen.getByRole('list', { name: 'Dictionary words, alphabetical' });

describe('Dictionary', () => {
  it('supports Word CRUD, filtering, and accessible errors', async () => {
    const user = userEvent.setup();
    renderWithApp(<Dictionary />);
    await user.click(screen.getByRole('button', { name: 'Add a word' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a word');
    await user.type(screen.getByLabelText('Word'), ' typescript ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/already in your dictionary/i);
    await user.clear(screen.getByLabelText('Word'));
    await user.type(screen.getByLabelText('Word'), ' Vite ');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    // Scoped to the list: the guide's example also shows one of your words.
    expect(within(terms()).getByText('Vite')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit Vite' }));
    await user.clear(screen.getByLabelText('Word'));
    await user.type(screen.getByLabelText('Word'), 'Vitest');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(within(terms()).getByText('Vitest')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox'), 'vite');
    expect(within(terms()).queryByText('Postgres')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete Vitest' }));
    expect(screen.getByText('No words found.')).toBeInTheDocument();
  });

  it('asks for one thing in the Add and Edit sheets: the Word', async () => {
    const user = userEvent.setup();
    renderWithApp(<Dictionary />);
    await user.click(screen.getByRole('button', { name: 'Add a word' }));
    const add = screen.getByRole('dialog', { name: 'Add dictionary word' });
    expect(within(add).getAllByRole('textbox').map((box) => box.getAttribute('id'))).toEqual(['dictionary-word']);
    expect(add.querySelectorAll('input, textarea, select')).toHaveLength(1);
    expect(within(add).getByRole('textbox', { name: 'Word' })).toHaveFocus();
    expect(add).not.toHaveTextContent(/optional|preview|instead/i);
    await user.click(within(add).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Edit Postgres' }));
    const edit = screen.getByRole('dialog', { name: 'Edit dictionary word' });
    expect(within(edit).getAllByRole('textbox')).toHaveLength(1);
    expect(within(edit).getByRole('textbox', { name: 'Word' })).toHaveValue('Postgres');
  });

  it('keeps the Word field’s plain hint until an error replaces it', async () => {
    const user = userEvent.setup();
    renderWithApp(<Dictionary />);
    await user.click(screen.getByRole('button', { name: 'Add a word' }));
    const word = screen.getByLabelText('Word');
    expect(word).toHaveFocus();
    expect(word).toHaveAccessibleDescription('A word or name, spelled exactly as you want it written.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(word).toHaveAttribute('aria-invalid', 'true');
    expect(word).toHaveAccessibleDescription('Enter a word.');
    expect(screen.queryByText('A word or name, spelled exactly as you want it written.')).toBeNull();
  });

  it('lists words alphabetically whatever order they were added in', async () => {
    const user = userEvent.setup();
    renderWithApp(<Dictionary />);
    for (const word of ['Zebra', 'Apple', 'mango']) {
      await user.click(screen.getByRole('button', { name: 'Add a word' }));
      await user.type(screen.getByLabelText('Word'), word);
      await user.click(screen.getByRole('button', { name: 'Save' }));
    }
    const shown = screen.getAllByRole('button', { name: /^Edit / }).map((b) => b.getAttribute('aria-label'));
    const mine = shown.filter((l) => ['Edit Zebra', 'Edit Apple', 'Edit mango'].includes(l ?? ''));
    expect(mine).toEqual(['Edit Apple', 'Edit mango', 'Edit Zebra']);
  });

  it('restores focus and supports backdrop dismissal', async () => {
    const user = userEvent.setup();
    renderWithApp(<Dictionary />);
    const add = screen.getByRole('button', { name: 'Add a word' });
    await user.click(add);
    await user.keyboard('{Escape}');
    expect(add).toHaveFocus();
    await user.click(add);
    const dialog = screen.getByRole('dialog', {
      name: 'Add dictionary word',
    });
    fireEvent.mouseDown(dialog);
    expect(dialog).not.toBeInTheDocument();
    expect(add).toHaveFocus();
  });
});
