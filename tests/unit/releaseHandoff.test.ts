import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';

// Execute the actual tag-only build and draft shell steps with synthetic files.
const { jobs } = parse(readFileSync('.github/workflows/release.yml', 'utf8'));
const shell = (job: string, name: string) => jobs[job].steps.find(
  (step: { name?: string }) => step.name === name,
)?.run;
const seal = shell('build-macos', 'Record release checksums');
const verify = shell('publish', 'Verify downloaded release files');
const digest = (data: string) => createHash('sha256').update(data).digest('hex');
const base = 'Voxloom_1.2.3_macos_universal';
let dir: string;
let assets: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'voxloom-handoff-'));
  assets = join(dir, 'dist-release');
  mkdirSync(assets);
  mkdirSync(join(dir, 'scripts/release'), { recursive: true });
  for (const file of ['draft-checksums.mjs', 'versions.mjs']) {
    copyFileSync(resolve('scripts/release', file), join(dir, 'scripts/release', file));
  }
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function fixture(signed = true, updater = true, payload = 'fixture') {
  const name = signed ? base : `${base}-unsigned`;
  const files = [`${name}.dmg`, `${name}.app.zip`];
  if (updater) files.push(`${name}.app.tar.gz`, `${name}.app.tar.gz.sig`);
  let sums = '';
  for (const file of files) {
    writeFileSync(join(assets, file), payload + file);
    sums += `${digest(payload + file)}  ${file}\n`;
  }
  writeFileSync(join(assets, 'SHA256SUMS'), sums);
  return digest(sums);
}

function run(script: string, extra: NodeJS.ProcessEnv = {}) {
  expect(script).toBeTruthy();
  return spawnSync('bash', ['-e', '-c', script], {
    cwd: dir, encoding: 'utf8', env: {
      PATH: process.env.PATH, GITHUB_OUTPUT: join(dir, 'output'), GITHUB_REF_NAME: 'v1.2.3',
      VERSION: '1.2.3', SIGNED: 'true', VOXLOOM_UPDATER: 'true', ...extra,
    },
  });
}

describe('tag release file handoff', () => {
  it.each([[true, true], [true, false], [false, false]])('accepts only matching files: signed=%s updater=%s', (signed, updater) => {
    const expected = fixture(signed, updater);
    const env = { SIGNED: String(signed), VOXLOOM_UPDATER: String(updater) };
    const built = run(seal, env);
    expect(built.status, built.stderr).toBe(0);
    expect(readFileSync(join(dir, 'output'), 'utf8')).toBe(`sha256=${expected}\n`);
    const draft = run(verify, { ...env, EXPECTED_SHA256: expected });
    expect(draft.status, draft.stderr).toBe(0);
  });
  it('rejects a replaced set even when its own checksums agree', () => {
    const expected = fixture();
    const changed = fixture(true, true, 'replacement');
    expect(changed).not.toBe(expected);
    for (const value of ['', expected]) expect(run(verify, { EXPECTED_SHA256: value }).status).toBe(1);
  });
  it.each(['missing', 'tampered', 'extra', 'symlink', 'hidden', 'checksums'])('rejects %s assets on both sides', (kind) => {
    if (kind === 'symlink' && process.platform === 'win32') return; // Needs Developer Mode.
    const expected = fixture();
    const archive = join(assets, `${base}.app.tar.gz`);
    if (kind === 'missing') rmSync(`${archive}.sig`);
    if (kind === 'tampered') writeFileSync(archive, 'changed');
    if (kind === 'extra') writeFileSync(join(assets, 'candidate.json'), '{}');
    if (kind === 'hidden') writeFileSync(join(assets, '.hidden'), 'unexpected');
    if (kind === 'checksums') writeFileSync(join(assets, 'SHA256SUMS'), '');
    if (kind === 'symlink') {
      const other = join(dir, 'other');
      writeFileSync(other, readFileSync(archive));
      rmSync(archive);
      symlinkSync(other, archive);
    }
    expect(run(seal).status).toBe(1);
    expect(run(verify, { EXPECTED_SHA256: expected }).status).toBe(1);
  });
  it('rejects unsigned updates, mode changes and the wrong tag', () => {
    const expected = fixture();
    for (const env of [{ SIGNED: 'false' }, { SIGNED: '' }, { VOXLOOM_UPDATER: 'false' },
      { VOXLOOM_UPDATER: '' }, { GITHUB_REF_NAME: 'v1.2.4' }]) {
      expect(run(verify, { ...env, EXPECTED_SHA256: expected }).status).toBe(1);
    }
  });
});
