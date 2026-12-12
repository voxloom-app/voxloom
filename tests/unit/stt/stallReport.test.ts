// @vitest-environment node
import { expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

it('prints only the bounded timing schema, not arbitrary cache contents', () => {
  const home = mkdtempSync(join(tmpdir(), 'trace-test-'));
  const cache = join(home, 'Library', 'Caches');
  const file = join(cache, 'voxloom-stall-v1.json');
  const read = () => spawnSync(process.execPath, ['scripts/stall-report.mjs'], {
    env: { HOME: home, USERPROFILE: home }, encoding: 'utf8', timeout: 5000,
  });
  try {
    mkdirSync(cache, { recursive: true });
    const example = { v: 1, now: 30000, main: 29000, ui: 28000, events: [[500, 'Target']] };
    writeFileSync(file, JSON.stringify(example), { mode: 0o600 });
    const ok = read();
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('Target');
    expect(ok.stdout).toContain('29500');
    for (const bad of [{ events: [[0, 'private']] }, { main: ['private'] }, { now: -1 },
      { events: Array(200).fill([1, 'Target']) }, { extra: 'private' }]) {
      writeFileSync(file, JSON.stringify({ ...example, ...bad }));
      const result = read();
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).not.toContain('private');
    }
    if (process.platform === 'darwin') {
      rmSync(file);
      writeFileSync(join(cache, 'private'), JSON.stringify(example), { mode: 0o600 });
      symlinkSync('private', file);
      expect(read().status).toBe(1);
    }
  } finally {
    rmSync(home, { force: true, recursive: true });
  }
});
