// History v3 adds the "pasted" status (PR #204). Builds that read only v1/v2
// skip rows with an unknown status, so their next save would drop Pasted rows.
// Bumping the file version makes those builds refuse the file instead: they
// back it up, show no history and never overwrite it (BUS-42 rule 6).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { initialSettings } from '../../src/domain/fixtures';
import type { DictationRecord } from '../../src/domain/types';
import {
  HISTORY_FILE_VERSION,
  createHistoryStore,
  createMemoryHistoryIo,
  parseHistoryJson,
  serializeHistoryFile,
} from '../../src/services/history';
import {
  createMemorySettingsIo,
  createSettingsStore,
  serializeSettingsFile,
} from '../../src/services/settings';

const fixture = (name: string) => readFileSync(join(__dirname, '../fixtures', name), 'utf8');
const V1 = fixture('history-v1.json');
const V2 = fixture('history-v2.json');
const NOW = 1_800_000_000_000;

const pastedRow: DictationRecord = {
  createdAt: NOW - 10, durationSeconds: 1, id: 'pasted-after-upgrade',
  model: 'whisper-tiny.en', recoveryExpiresAt: null, status: 'pasted',
  style: 'formal', text: 'pasted',
};

type Disk = { records: DictationRecord[]; version: number };

let api: ReturnType<typeof useApp> | null = null;
function Probe() {
  api = useApp();
  return null;
}

async function boot(historyIo: ReturnType<typeof createMemoryHistoryIo>) {
  api = null;
  render(
    <AppProvider
      clock={() => NOW}
      historyPersistence={{ enabled: true, store: createHistoryStore(historyIo) }}
      settingsPersistence={{
        enabled: true,
        store: createSettingsStore(
          createMemorySettingsIo(serializeSettingsFile(initialSettings, true)),
        ),
      }}
    >
      <Probe />
    </AppProvider>,
  );
  await waitFor(() => expect(api?.bootReady).toBe(true));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe('history v3', () => {
  it('reads v1, v2 and v3 and writes v3', () => {
    expect(HISTORY_FILE_VERSION).toBe(3);
    for (const [raw, version] of [[V1, 1], [V2, 2]] as const) {
      expect(parseHistoryJson(raw)).toMatchObject({ ok: true, sourceVersion: version });
    }
    const v3 = serializeHistoryFile([pastedRow]);
    expect((JSON.parse(v3) as Disk).version).toBe(3);
    expect(parseHistoryJson(v3)).toMatchObject({
      file: { records: [{ id: 'pasted-after-upgrade', status: 'pasted' }] },
      ok: true,
      sourceVersion: 3,
    });
  });

  it.each([['v1', V1], ['v2', V2]])(
    'upgrades a %s file unchanged, then saves v3 with Pasted rows intact',
    async (_name, raw) => {
      const io = createMemoryHistoryIo(raw);
      const original = (JSON.parse(raw) as Disk).records;
      await boot(io);
      expect(api!.state.historyError).toBeNull();
      // The original bytes are kept before the v3 rewrite.
      expect(io.backups()).toEqual([raw]);
      expect(api!.state.records.map((r) => [r.id, r.status, r.mayHaveInserted]))
        .toEqual(original.map((r) => [r.id, r.status, r.mayHaveInserted]));

      act(() => api!.dispatch({ record: pastedRow, type: 'append-record' }));
      await waitFor(() => expect(io.snapshot() ?? '').toContain('pasted-after-upgrade'));
      const disk = JSON.parse(io.snapshot()!) as Disk;
      expect(disk.version).toBe(3);
      expect(disk.records.find((r) => r.id === 'pasted-after-upgrade')?.status).toBe('pasted');
      for (const row of original) {
        expect(disk.records.find((r) => r.id === row.id)).toMatchObject({
          status: row.status,
          text: row.text,
        });
      }
      // Legacy Unverified rows are never relabeled Pasted.
      expect(disk.records.filter((r) => r.status === 'pasted').map((r) => r.id))
        .toEqual(['pasted-after-upgrade']);
    },
  );

  it('a build one version behind refuses the file and never overwrites it', async () => {
    // Same guard an older max-v2 build applies to v3: an unreadable version
    // is backed up, surfaced, and every later write stays blocked.
    const newer = JSON.stringify({
      records: [{ ...pastedRow, status: 'pasted' }],
      version: HISTORY_FILE_VERSION + 1,
    });
    const io = createMemoryHistoryIo(newer);
    expect(await createHistoryStore(io).load('forever', NOW)).toMatchObject({
      error: expect.stringMatching(`Unsupported history file version: ${HISTORY_FILE_VERSION + 1}`),
      ok: false,
    });

    await boot(io);
    expect(api!.state.records).toEqual([]);
    expect(api!.state.historyError).toMatch(/Unsupported history file version/);
    act(() => api!.dispatch({ record: { ...pastedRow, id: 'blocked' }, type: 'append-record' }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(io.snapshot()).toBe(newer);
    expect(io.backups()).toEqual([newer]);
  });
});
