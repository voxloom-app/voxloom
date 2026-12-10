import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SegmentedControl } from '../../src/components/SegmentedControl';
import { WordDialog } from '../../src/features/dictionary/WordDialog';

it('dictionary drafts choose their own direction without changing the opaque spelling', () => {
  document.documentElement.dir = 'rtl';
  render(<WordDialog editing="Home {word} العربية v1.2" onClose={() => {}} onSave={() => {}} opener={null} words={[]} />);
  const input = screen.getByRole('textbox');
  expect(input).toHaveAttribute('dir', 'auto');
  expect(input).toHaveValue('Home {word} العربية v1.2');
});

afterEach(() => { cleanup(); document.documentElement.dir = 'ltr'; });
it.each([['rtl', 'ArrowLeft'], ['ltr', 'ArrowRight']])('%s arrow follows the visual next radio without changing option identities', (dir, key) => {
  document.documentElement.dir = dir;
  const change = vi.fn();
  render(<SegmentedControl label="size" onChange={change} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} value="a" />);
  fireEvent.keyDown(screen.getByRole('radio', { name: 'A' }), { key });
  expect(change).toHaveBeenCalledWith('b');
  expect(screen.getByRole('radio', { name: 'B' })).toHaveFocus();
});
it('RTL right arrow moves backward instead of forward in a three-option radio', () => {
  document.documentElement.dir = 'rtl';
  const change = vi.fn();
  render(<SegmentedControl label="size" onChange={change} options={['a', 'b', 'c'].map(value => ({ value, label: value }))} value="b" />);
  fireEvent.keyDown(screen.getByRole('radio', { name: 'b' }), { key: 'ArrowRight' });
  expect(change).toHaveBeenCalledWith('a');
});
