// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deliverTranscript } from '../../../src/services/delivery/deliver';
import type { TargetSnapshot } from '../../../src/services/delivery/types';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }));
const { createTauriDeliveryAdapter } = await import('../../../src/services/delivery/tauriAdapter');

/** Apple Terminal as native reports it: an insertable AXTextArea with a paste token. */
const appleTerminal = {
  appName: 'Terminal', appPid: 51, capturedAt: 1, elementId: '51:AXTextArea:#1',
  elementRole: 'AXTextArea', insertable: true, kind: 'insertable', knownTerminal: true,
  reason: null, sharedPasteToken: 'completion-terminal',
} as TargetSnapshot;
const cleanPaste = { clipboardRestored: true, restoreSkippedReason: null };
const clipboard = { copy: vi.fn().mockResolvedValue(undefined) };
const commands = () => invoke.mock.calls.map(([command]) => command);
const MULTI = 'first line\nsecond line\tthird';

beforeEach(() => { invoke.mockReset(); clipboard.copy.mockClear(); });

describe('terminal delivery keeps the original text; native flattens it', () => {
  it('Apple Terminal takes the shared paste route and History keeps the line breaks', async () => {
    invoke.mockImplementation(async (command) => command === 'delivery_paste_target' ? cleanPaste : appleTerminal);
    const outcome = await deliverTranscript({
      platform: createTauriDeliveryAdapter(clipboard), intended: appleTerminal, text: MULTI,
    });
    expect(commands()).toEqual(['delivery_validate_target', 'delivery_paste_target']);
    expect(invoke).toHaveBeenLastCalledWith('delivery_paste_target', { text: MULTI, intended: appleTerminal });
    expect(outcome).toMatchObject({ status: 'pasted', message: '', text: MULTI });
    expect(clipboard.copy).not.toHaveBeenCalled();
  });

  it('an unsaved clipboard falls back to the Unicode route with the original text', async () => {
    const unsaved = 'delivery-safe-refusal:clipboard-unsaved:prior clipboard could not be saved';
    invoke.mockImplementation(async (command) => {
      if (command === 'delivery_paste_target') throw unsaved;
      if (command === 'delivery_insert_text') return { typed: true, unverified: true, detail: null };
      return appleTerminal;
    });
    const outcome = await deliverTranscript({
      platform: createTauriDeliveryAdapter(clipboard), intended: appleTerminal, text: MULTI,
    });
    expect(commands()).toEqual(['delivery_validate_target', 'delivery_paste_target', 'delivery_insert_text']);
    expect(invoke).toHaveBeenLastCalledWith('delivery_insert_text', expect.objectContaining({ text: MULTI }));
    expect(outcome.text).toBe(MULTI);
    expect(clipboard.copy).not.toHaveBeenCalled();
  });

  it.each(['delivery_validate_target', 'delivery_paste_target', 'delivery_insert_text'])(
    'never copies when %s observes focus move to a password field', async (stage) => {
      invoke.mockImplementation(async (command) => {
        if (command === stage) throw 'delivery-safe-refusal:secure-field';
        if (command === 'delivery_paste_target') throw 'delivery-safe-refusal:clipboard-unsaved:not saved';
        return appleTerminal;
      });
      const outcome = await deliverTranscript({
        platform: createTauriDeliveryAdapter(clipboard), intended: appleTerminal, text: MULTI,
      });
      expect(outcome).toMatchObject({ status: 'failed', detail: 'Password field: not pasted or copied' });
      expect(commands().at(-1)).toBe(stage);
      expect(clipboard.copy).not.toHaveBeenCalled();
    },
  );

  it('a password field seen during completion still forbids Copy when validation is unavailable', async () => {
    const intended = { ...appleTerminal, insertable: false, kind: 'secure' as const, sharedPasteToken: null };
    invoke.mockRejectedValue(new Error('no current focus'));
    const outcome = await deliverTranscript({ platform: createTauriDeliveryAdapter(clipboard), intended, text: MULTI });
    expect(outcome.status).toBe('failed');
    expect(clipboard.copy).not.toHaveBeenCalled();
  });

  it('a password refusal with uncertain clipboard cleanup is not a safe failure', async () => {
    invoke.mockImplementation(async (command) => {
      if (command === 'delivery_paste_target') throw 'paste refused: secure-field; clipboard cleanup incomplete';
      return appleTerminal;
    });
    const outcome = await deliverTranscript({
      platform: createTauriDeliveryAdapter(clipboard), intended: appleTerminal, text: MULTI,
    });
    expect(outcome).toMatchObject({ status: 'unverified', mayHaveInserted: true });
    expect(clipboard.copy).not.toHaveBeenCalled();
  });

  it('a terminal refusal still copies the original multi-line text, not a flattened one', async () => {
    invoke.mockImplementation(async (command) => {
      if (command === 'delivery_paste_target') throw 'delivery-safe-refusal:Transcript contains control or line separator — nothing sent';
      return appleTerminal;
    });
    const outcome = await deliverTranscript({
      platform: createTauriDeliveryAdapter(clipboard), intended: appleTerminal, text: MULTI,
    });
    expect(outcome.status).toBe('copied');
    expect(clipboard.copy).toHaveBeenCalledWith(MULTI);
  });
});
