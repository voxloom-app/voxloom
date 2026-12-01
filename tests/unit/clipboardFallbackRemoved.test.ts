// @vitest-environment node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deliverTranscript } from '../../src/services/delivery/deliver';
import type { TargetSnapshot } from '../../src/services/delivery/types';
import { createMemorySettingsIo, createSettingsStore } from '../../src/services/settings';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }));
const { createTauriDeliveryAdapter } = await import('../../src/services/delivery/tauriAdapter');

/** A v0.6.0 settings file saved with the retired Clipboard fallback switch off. */
const savedOff = readFileSync(new URL('../fixtures/settings-v2-clipboard-fallback-off.json', import.meta.url), 'utf8');

beforeEach(() => invoke.mockReset());

describe('settings saved with Clipboard fallback off (setting removed)', () => {
  it('loads without the key and keeps it on disk as an unknown extra', async () => {
    const io = createMemorySettingsIo(savedOff);
    const store = createSettingsStore(io);
    const loaded = await store.load();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.file.settings).not.toHaveProperty('clipboardFallback');
    expect(loaded.file.settings.style).toBe('formal');

    await store.save({ ...loaded.file.settings, style: 'casual' }, true);
    const written = JSON.parse(io.snapshot()!) as { settings: Record<string, unknown> };
    expect(written.settings.clipboardFallback).toBe(false);
    expect(written.settings.style).toBe('casual');
  });

  it('still pastes into a completion target with a shared-paste token', async () => {
    const intended = {
      appName: 'Word processor', appPid: 91, capturedAt: 3, elementId: null,
      elementRole: 'AXGroup', insertable: false, kind: 'unsupported',
      reason: 'generic web/container role — insert unverified', sharedPasteToken: 'completion-window-W',
    } as TargetSnapshot;
    invoke.mockImplementation(async (command: string) => command === 'delivery_validate_target'
      ? intended
      : { clipboardRestored: true, restoreSkippedReason: null });
    const copy = vi.fn();
    const outcome = await deliverTranscript({
      platform: createTauriDeliveryAdapter({ copy }), intended, text: 'dictated words',
    });
    expect(invoke.mock.calls.map(([command]) => command))
      .toEqual(['delivery_validate_target', 'delivery_paste_target']);
    expect(outcome.status).toBe('pasted');
    expect(copy).not.toHaveBeenCalled();
  });
});
