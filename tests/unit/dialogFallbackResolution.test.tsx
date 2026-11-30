import { useRef, useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from '../../src/components/Dialog';

function Harness({ fallback, replace = true }: { fallback: string | (() => HTMLElement | null); replace?: boolean }) {
  const [open, setOpen] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  function close() {
    setReplaced(replace);
    setOpen(false);
  }
  return <div id="root">
    {replaced
      ? <button id="replacement" key="replacement">Replacement action</button>
      : <button key="opener" onClick={() => setOpen(true)} ref={opener}>Open editor</button>}
    {open && <Dialog fallbackOpener={fallback} initialFocus="#editor-field" label="Editor" onClose={close} opener={opener.current}>
      <input aria-label="Editor field" id="editor-field" />
      <button onClick={close}>Save replacement</button>
    </Dialog>}
  </div>;
}

describe('dialog fallback resolution', () => {
  it.each(['selector', 'resolver'])('restores a committed replacement through a %s', async (mode) => {
    const user = userEvent.setup();
    const resolve = vi.fn(() => {
      expect(document.querySelector('#root')).not.toHaveAttribute('aria-hidden');
      return document.querySelector<HTMLElement>('#replacement');
    });
    render(<Harness fallback={mode === 'selector' ? '#replacement' : resolve} />);
    await user.click(screen.getByRole('button', { name: 'Open editor' }));
    const field = screen.getByRole('textbox', { name: 'Editor field' });
    await user.type(field, 'word');
    expect(field).toHaveFocus();
    expect(resolve).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Save replacement' }));
    expect(screen.getByRole('button', { name: 'Replacement action' })).toHaveFocus();
    if (mode === 'resolver') expect(resolve).toHaveBeenCalledOnce();
  });

  it('does not resolve a fallback while the original opener remains connected', async () => {
    const user = userEvent.setup();
    const resolve = vi.fn(() => null);
    render(<Harness fallback={resolve} replace={false} />);
    const original = screen.getByRole('button', { name: 'Open editor' });
    await user.click(original);
    await user.keyboard('{Escape}');
    expect(original).toHaveFocus();
    expect(resolve).not.toHaveBeenCalled();
  });
});
