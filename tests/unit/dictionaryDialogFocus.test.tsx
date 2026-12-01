import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Dictionary } from '../../src/features/dictionary/Dictionary';
import { renderWithApp } from './testUtils';

const edit = (word: string) => screen.getByRole('button', { name: `Edit ${word}` });

describe('dictionary editor focus continuity', () => {
  it.each(['JSONplus', 'A'.repeat(64), 'A "quoted" [term] \\ 😀'])('restores the renamed edit action for %s', async (word) => {
    const user = userEvent.setup();
    renderWithApp(<div id="root"><Dictionary /></div>);
    await user.click(edit('JSON'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Word' }), { target: { value: word } });
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(edit(word)).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Edit JSON' })).not.toBeInTheDocument();
    expect(document.querySelector('#root')).not.toHaveAttribute('aria-hidden');
    await user.tab();
    expect(screen.getByRole('button', { name: `Delete ${word}` })).toHaveFocus();
  });

  it.each([
    { query: 'JSON', word: 'Hidden replacement', target: 'Add a word' },
    { query: 'JSON', word: 'JSONplus', target: 'Edit JSONplus' },
    { query: 'json', word: 'json', target: 'Edit json' },
  ])('restores $target after renaming under filter $query', async ({ query, word, target }) => {
    const user = userEvent.setup();
    renderWithApp(<div id="root"><Dictionary /></div>);
    const search = screen.getByRole('searchbox', { name: 'Search dictionary' });
    await user.type(search, query);
    await user.tab();
    expect(edit('JSON')).toHaveFocus();
    await user.keyboard('{Enter}');
    fireEvent.change(screen.getByRole('textbox', { name: 'Word' }), { target: { value: word } });
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: target })).toHaveFocus();
    expect(search).toHaveValue(query);
    if (target === 'Add a word') {
      expect(screen.getByText('No words found.')).toBeInTheDocument();
      await user.tab();
      expect(search).toHaveFocus();
      await user.clear(search);
      expect(edit(word)).toBeInTheDocument();
    }
  });

  it('preserves the original opener on Cancel, Escape, and unchanged save', async () => {
    const user = userEvent.setup();
    renderWithApp(<div id="root"><Dictionary /></div>);
    const original = edit('JSON');
    await user.click(original);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(original).toHaveFocus();
    await user.keyboard('{Enter}{Escape}');
    expect(original).toHaveFocus();
    await user.keyboard('{Enter}{Enter}');
    expect(original).toHaveFocus();
    const add = screen.getByRole('button', { name: 'Add a word' });
    await user.click(add);
    fireEvent.change(screen.getByRole('textbox', { name: 'Word' }), { target: { value: 'New word' } });
    await user.keyboard('{Enter}');
    expect(add).toHaveFocus();
  });
});
