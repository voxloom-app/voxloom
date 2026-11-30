import { act, render, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from '../../src/app/AppContext';
import {
  createDictionaryStore,
  createMemoryDictionaryIo,
  serializeDictionaryFile,
  type DurableDictionaryStore,
} from '../../src/services/dictionary';

const clock = () => 1_800_000_000_000;

function mount(store: DurableDictionaryStore, strict = false) {
  let app!: ReturnType<typeof useApp>;
  function Probe() { app = useApp(); return null; }
  const tree = (persistence: { enabled: boolean; store: DurableDictionaryStore }) => {
    const provider = <AppProvider clock={clock} dictionaryPersistence={persistence}><Probe /></AppProvider>;
    return strict ? <StrictMode>{provider}</StrictMode> : provider;
  };
  const view = render(tree({ enabled: true, store }));
  return {
    ...view,
    app: () => app,
    replace: (persistence: { enabled: boolean; store: DurableDictionaryStore }) => view.rerender(tree(persistence)),
  };
}

/** Real store/serialization with only the synthetic IO completion controlled. */
function controlled(initial: string[]) {
  const io = createMemoryDictionaryIo(serializeDictionaryFile(initial));
  const write = io.write;
  const writes: { words: string[]; commit: () => Promise<void>; fail: () => void }[] = [];
  io.write = (contents) => new Promise<void>((resolve, reject) => {
    writes.push({
      words: JSON.parse(contents).words,
      commit: async () => { await write(contents); resolve(); },
      fail: () => reject(new Error('synthetic disk full')),
    });
  });
  return { io, store: createDictionaryStore(io), writes };
}

async function reload(io: ReturnType<typeof createMemoryDictionaryIo>) {
  const result = await createDictionaryStore(io).load();
  expect(result.ok).toBe(true);
  return result.file.words;
}

describe('dictionary requested-snapshot ordering', () => {
  it.each(['add-remove', 'remove-add'] as const)(
    'persists an A→B→A round-trip while B is outstanding (%s)',
    async (direction) => {
      const initial = direction === 'add-remove' ? ['Existing'] : ['Existing', 'RoundTrip'];
      const h = controlled(initial);
      const view = mount(h.store);
      await waitFor(() => expect(view.app().bootReady).toBe(true));
      expect(h.writes).toHaveLength(0);

      act(() => {
        if (direction === 'add-remove') view.app().dictionary.save('RoundTrip', undefined);
        else view.app().dictionary.delete('RoundTrip');
      });
      await waitFor(() => expect(h.writes).toHaveLength(1));
      act(() => {
        if (direction === 'add-remove') view.app().dictionary.delete('RoundTrip');
        else view.app().dictionary.save('RoundTrip', undefined);
      });
      expect(view.app().state.words).toEqual(initial);

      // Drain actual requested writes, including a successor admitted on settle.
      for (let i = 0; i < h.writes.length; i += 1) {
        await act(async () => h.writes[i].commit());
      }
      expect(await reload(h.io)).toEqual(initial);
      expect(h.writes.map((write) => write.words)).toEqual([
        direction === 'add-remove' ? ['Existing', 'RoundTrip'] : ['Existing'],
        initial,
      ]);
    },
  );

  it('uses the confirmed B as rollback if the final A fails in an A→B→A round-trip', async () => {
    const h = controlled(['Existing']);
    const view = mount(h.store);
    await waitFor(() => expect(view.app().bootReady).toBe(true));
    act(() => view.app().dictionary.save('ConfirmedB', undefined));
    await waitFor(() => expect(h.writes).toHaveLength(1));
    act(() => view.app().dictionary.delete('ConfirmedB'));
    await act(async () => h.writes[0].commit());
    expect(view.app().state.words).toEqual(['Existing']);
    expect(h.writes).toHaveLength(2);
    await act(async () => h.writes[1].fail());
    expect(view.app().state.words).toEqual(['Existing', 'ConfirmedB']);
    expect(await reload(h.io)).toEqual(['Existing', 'ConfirmedB']);
    expect(view.app().state.dictionaryError).toMatch(/synthetic disk full/);
    expect(h.writes).toHaveLength(2);
  });

  it('coalesces pending edits without letting an obsolete failure roll back the current request', async () => {
    const h = controlled(['Existing']);
    const view = mount(h.store);
    await waitFor(() => expect(view.app().bootReady).toBe(true));
    act(() => view.app().dictionary.save('First', undefined));
    await waitFor(() => expect(h.writes).toHaveLength(1));
    act(() => view.app().dictionary.save('Transient', undefined));
    act(() => view.app().dictionary.delete('Transient'));
    act(() => view.app().dictionary.save('Newest', undefined));
    expect(h.writes).toHaveLength(1);

    await act(async () => h.writes[0].fail());
    const newest = ['Existing', 'First', 'Newest'];
    expect(view.app().state.words).toEqual(newest);
    expect(view.app().state.dictionaryError).toBeNull();
    expect(h.writes).toHaveLength(2);
    expect(h.writes[1].words).toEqual(newest);
    await act(async () => h.writes[1].commit());
    expect(await reload(h.io)).toEqual(newest);
    expect(h.writes).toHaveLength(2);
  });

  it('retires queued writes and waits for the issued write before replacement hydration', async () => {
    const h = controlled(['Existing']);
    const view = mount(h.store);
    await waitFor(() => expect(view.app().bootReady).toBe(true));
    act(() => view.app().dictionary.save('Issued', undefined));
    await waitFor(() => expect(h.writes).toHaveLength(1));
    act(() => view.app().dictionary.save('Unsent', undefined));

    const load = vi.fn(h.store.load);
    view.replace({ enabled: true, store: { ...h.store, load } });
    await act(async () => {});
    expect(load).not.toHaveBeenCalled();
    expect(view.app().bootReady).toBe(false);
    await act(async () => h.writes[0].commit());
    await waitFor(() => expect(view.app().bootReady).toBe(true));
    expect(load).toHaveBeenCalledTimes(1);
    expect(view.app().state.words).toEqual(['Existing', 'Issued']);
    expect(h.writes).toHaveLength(1);

    act(() => view.app().dictionary.save('Successor', undefined));
    await waitFor(() => expect(h.writes).toHaveLength(2));
    await act(async () => h.writes[1].commit());
    expect(await reload(h.io)).toEqual(['Existing', 'Issued', 'Successor']);
  });

  it.each(['disable', 'unmount'] as const)('retires unsent snapshots on %s', async (retire) => {
    const h = controlled(['Existing']);
    const view = mount(h.store);
    await waitFor(() => expect(view.app().bootReady).toBe(true));
    act(() => view.app().dictionary.save('Issued', undefined));
    await waitFor(() => expect(h.writes).toHaveLength(1));
    act(() => view.app().dictionary.save('Unsent', undefined));
    if (retire === 'disable') view.replace({ enabled: false, store: h.store });
    else view.unmount();

    await act(async () => h.writes[0].commit());
    expect(h.writes).toHaveLength(1);
    expect(await reload(h.io)).toEqual(['Existing', 'Issued']);
  });

  it('rolls the current failure back to the last confirmed save, without retry, in StrictMode', async () => {
    const h = controlled(['Existing']);
    const view = mount(h.store, true);
    await waitFor(() => expect(view.app().bootReady).toBe(true));
    expect(h.writes).toHaveLength(0);
    act(() => view.app().dictionary.save('Confirmed', undefined));
    await waitFor(() => expect(h.writes).toHaveLength(1));
    await act(async () => h.writes[0].commit());
    act(() => view.app().dictionary.delete('Confirmed'));
    await waitFor(() => expect(h.writes).toHaveLength(2));
    await act(async () => h.writes[1].fail());
    expect(view.app().state.words).toEqual(['Existing', 'Confirmed']);
    expect(view.app().state.dictionaryError).toBe('Failed to save dictionary: synthetic disk full');
    expect(h.writes).toHaveLength(2);

    act(() => view.app().dictionary.delete('Confirmed'));
    await waitFor(() => expect(h.writes).toHaveLength(3));
    await act(async () => h.writes[2].commit());
    expect(await reload(h.io)).toEqual(['Existing']);
    expect(view.app().state.dictionaryError).toBeNull();
  });

  it('recovers from a synchronously throwing injected save on the next explicit edit', async () => {
    const h = controlled(['Existing']);
    vi.spyOn(h.store, 'save').mockImplementationOnce(() => { throw new Error('synchronous failure'); });
    const view = mount(h.store);
    await waitFor(() => expect(view.app().bootReady).toBe(true));
    act(() => view.app().dictionary.save('Retry', undefined));
    await waitFor(() => expect(view.app().state.dictionaryError).toMatch(/synchronous failure/));
    expect(view.app().state.words).toEqual(['Existing']);
    expect(h.writes).toHaveLength(0);
    act(() => view.app().dictionary.save('Retry', undefined));
    await waitFor(() => expect(h.writes).toHaveLength(1));
    await act(async () => h.writes[0].commit());
    expect(await reload(h.io)).toEqual(['Existing', 'Retry']);
    expect(view.app().state.dictionaryError).toBeNull();
  });

  it.each(['unreadable', 'future-version'] as const)('keeps the %s dictionary write fence after edits', async (kind) => {
    const raw = kind === 'future-version' ? '{"version":99,"words":["Preserved"]}' : '{broken';
    const io = createMemoryDictionaryIo(raw);
    const write = vi.fn(io.write);
    const store = createDictionaryStore({ ...io, backup: async () => null, write });
    const view = mount(store);
    await waitFor(() => expect(view.app().bootReady).toBe(true));
    expect(view.app().state.dictionaryError).not.toBeNull();
    act(() => view.app().dictionary.save('MemoryOnly', undefined));
    await act(async () => {});
    expect(write).not.toHaveBeenCalled();
    expect(io.snapshot()).toBe(raw);
  });
});
