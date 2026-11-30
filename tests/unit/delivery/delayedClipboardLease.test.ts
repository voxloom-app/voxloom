import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TargetSnapshot } from '../../../src/services/delivery/types';

const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: native.invoke,
}));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

const target: TargetSnapshot = {
  appName: 'Synthetic editor', appPid: 7, capturedAt: 1,
  elementId: 'synthetic-field', elementRole: 'AXTextArea',
  insertable: true, kind: 'insertable', reason: null,
};

type Route = 'copy-plan' | 'ax-refusal' | 'paste-refusal';

async function setup(route: Route) {
  const loading = deferred();
  const release = deferred();
  const state = { current: true, session: 1, clipboard: 'prior synthetic copy' };
  const writeText = vi.fn(async (text: string) => { state.clipboard = text; });
  const readText = vi.fn(async () => state.clipboard);
  vi.doMock('@tauri-apps/plugin-clipboard-manager', async () => {
    loading.resolve();
    await release.promise;
    return { writeText, readText };
  });
  const intended: TargetSnapshot = route === 'copy-plan'
    ? { ...target, insertable: false, kind: 'unsupported' }
    : route === 'paste-refusal'
      ? { ...target, sharedPasteToken: 'synthetic-token' }
      : target;
  native.invoke.mockImplementation(async (command: string) => {
    if (command === 'delivery_validate_target') return intended;
    if (command === 'delivery_insert_text' || command === 'delivery_paste_target') {
      throw 'delivery-safe-refusal:synthetic pre-dispatch refusal';
    }
    throw new Error(`unexpected command ${command}`);
  });
  const { createClipboardAdapter } = await import('../../../src/services/clipboard');
  const { createTauriDeliveryAdapter } = await import('../../../src/services/delivery/tauriAdapter');
  const { deliverTranscript } = await import('../../../src/services/delivery/deliver');
  const clipboard = createClipboardAdapter();
  const platform = createTauriDeliveryAdapter(clipboard);
  const start = (text = 'old synthetic dictation') => {
    const session = state.session;
    return deliverTranscript({
      clipboardFallback: true, intended, platform,
      isCurrent: () => state.current && session === state.session, text,
    });
  };
  return { clipboard, loading, release, start, state, writeText, readText };
}

describe('automatic Copy owns its session through lazy plugin loading', () => {
  beforeEach(() => {
    vi.resetModules();
    native.invoke.mockReset();
  });

  it.each<Route>(['copy-plan', 'ax-refusal', 'paste-refusal'])(
    '%s does not dispatch an old write after supersession', async (route) => {
      const test = await setup(route);
      const pending = test.start();
      await test.loading.promise;
      expect(test.writeText).not.toHaveBeenCalled();
      test.state.current = false;
      test.state.clipboard = 'newer synthetic user copy';
      test.release.resolve();
      const outcome = await pending;
      expect(test.writeText).not.toHaveBeenCalled();
      expect(test.state.clipboard).toBe('newer synthetic user copy');
      expect(outcome.status).toBe('failed');
      expect(outcome.detail).toContain('session cancelled or superseded');
      expect(outcome.text).toBe('old synthetic dictation');
    },
  );

  it.each<Route>(['copy-plan', 'ax-refusal', 'paste-refusal'])(
    '%s still copies for the current session after lazy loading', async (route) => {
      const test = await setup(route);
      const pending = test.start();
      await test.loading.promise;
      test.release.resolve();
      const outcome = await pending;
      expect(outcome.status).toBe('copied');
      expect(test.writeText).toHaveBeenCalledExactlyOnceWith('old synthetic dictation');
      expect(test.state.clipboard).toBe('old synthetic dictation');
      expect(test.readText).toHaveBeenCalledOnce();
    },
  );

  it('manual Copy remains explicit and works even when an automatic lease is stale', async () => {
    const test = await setup('copy-plan');
    test.state.current = false;
    const pending = test.clipboard.copy('explicit manual recovery');
    await test.loading.promise;
    test.release.resolve();
    await pending;
    expect(test.writeText).toHaveBeenCalledExactlyOnceWith('explicit manual recovery');
    expect(test.state.clipboard).toBe('explicit manual recovery');
  });

  it('a successor sharing the delayed plugin can copy without reviving the old lease', async () => {
    const test = await setup('paste-refusal');
    const old = test.start();
    await test.loading.promise;
    test.state.session += 1;
    const successor = test.start('successor synthetic dictation');
    test.release.resolve();
    const [oldResult, successorResult] = await Promise.all([old, successor]);
    expect(oldResult.status).toBe('failed');
    expect(successorResult.status).toBe('copied');
    expect(test.writeText).toHaveBeenCalledExactlyOnceWith('successor synthetic dictation');
    expect(test.state.clipboard).toBe('successor synthetic dictation');
  });

  it('cannot undo a plugin write already dispatched and does not retry it', async () => {
    const test = await setup('ax-refusal');
    const writing = deferred();
    const finish = deferred();
    test.writeText.mockImplementationOnce(async (text: string) => {
      test.state.clipboard = text;
      writing.resolve();
      await finish.promise;
    });
    const pending = test.start();
    await test.loading.promise;
    test.release.resolve();
    await writing.promise;
    test.state.current = false;
    finish.resolve();
    const outcome = await pending;
    expect(outcome.status).toBe('copied');
    expect(test.writeText).toHaveBeenCalledExactlyOnceWith('old synthetic dictation');
    expect(test.state.clipboard).toBe('old synthetic dictation');
  });

  it.each([true, false])('possible AX dispatch remains Unverified, not Copy (current=%s)', async (current) => {
    const test = await setup('ax-refusal');
    native.invoke.mockImplementation(async (command: string) => {
      if (command === 'delivery_validate_target') return target;
      if (command === 'delivery_insert_text') {
        test.state.current = current;
        return { typed: false, unverified: true, detail: 'selection evidence unavailable' };
      }
      throw new Error(`unexpected command ${command}`);
    });
    const outcome = await test.start();
    expect(outcome.status).toBe('unverified');
    expect(outcome.mayHaveInserted).toBe(true);
    expect(test.writeText).not.toHaveBeenCalled();
    expect(test.readText).not.toHaveBeenCalled();
    expect(native.invoke).toHaveBeenCalledTimes(2);
  });
});
