import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Only exercise candidate generation. This is not proof of a valid signature.
const tool = resolve('scripts/release/updater-manifest.mjs');
const name = 'Voxloom_1.2.3_macos_universal.app.tar.gz';
const url = `https://github.com/voxloom-app/voxloom/releases/download/v1.2.3/${name}`;
function signatureFor(version: string) {
  return Buffer.from([
    'untrusted comment: synthetic fixture', 'c3ludGhldGlj',
    `trusted comment: timestamp:123\tfile:Voxloom.app.tar.gz\tversion:${version}`,
    'c3ludGhldGlj', '',
  ].join('\n')).toString('base64');
}
const signature = signatureFor('1.2.3');
let dir: string;
function generate(version = '1.2.3', source = url) {
  return spawnSync(process.execPath, [tool, dir, version, source], { encoding: 'utf8' });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vx-feed-'));
  writeFileSync(join(dir, name), 'synthetic package');
  writeFileSync(join(dir, `${name}.sig`), `${signature}\n`);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('universal macOS update candidate', () => {
  it('enforces the archive limit before producing a candidate', () => {
    const archive = join(dir, name);
    truncateSync(archive, 256 * 1024 * 1024);
    expect(generate().status).toBe(0);
    truncateSync(archive, 256 * 1024 * 1024 + 1);
    const result = generate();
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
  });
  it('rejects large sidecars and feeds that would exceed the client limit', () => {
    const file = join(dir, `${name}.sig`);
    const large = (n: number) => Buffer.from(Buffer.from(signature, 'base64').toString()
      .replace('synthetic fixture', 'x'.repeat(n))).toString('base64');
    for (const n of [100_000, 210_000]) {
      writeFileSync(file, large(n));
      const result = generate();
      expect(result.status).not.toBe(0);
      expect(result.stdout).toBe('');
    }
  });
  it('never uses the interactive installer from deferred Quit', () => {
    const source = readFileSync('src-tauri/src/updates/mod.rs', 'utf8');
    const quit = source.slice(source.indexOf('pub(crate) fn on_exit'));
    expect(quit).not.toContain('update.install(');
    expect(quit).toContain('quiet::install(');
    expect(source.match(/update\.install\(/g)).toHaveLength(1);
  });
  it.each([url, `https://downloads.example.org/releases/v1.2.3/${name}`])(
    'uses the same signature contents on both architectures: %s', (source) => {
      const r = generate('1.2.3', source);
      expect(r.status, r.stderr).toBe(0);
      const asset = { signature, url: source };
      expect(JSON.parse(r.stdout)).toEqual({ version: '1.2.3', platforms: {
        'darwin-aarch64': asset, 'darwin-x86_64': asset,
      } });
    },
  );
  it.each(['http://example.org/v1.2.3/', 'https://user@example.org/v1.2.3/', 'https://example.org/latest/',
    'https://example.org/v1.2.2/', 'https://example.org/v1.2.3/other-'])(
    'rejects unsafe or mismatched package URLs: %s', (base) => {
      const r = generate('1.2.3', base + name);
      expect(r.status).not.toBe(0);
      expect(r.stdout).toBe('');
    },
  );
  it('does not accept prereleases or re-label another version', () => {
    for (const version of ['1.2.3-rc.1', '1.2.3+one', '1.2.4', '../1.2.3']) {
      expect(generate(version).status).not.toBe(0);
    }
  });
  it('refuses missing or empty packages, signature URLs and missing or wrong version labels', () => {
    for (const bad of ['', 'https://example.org/asset.sig', signatureFor('1.2.2'),
      signatureFor(''), Buffer.from('not a signature').toString('base64')]) {
      writeFileSync(join(dir, `${name}.sig`), bad);
      expect(generate().status).not.toBe(0);
    }
    writeFileSync(join(dir, `${name}.sig`), signature);
    writeFileSync(join(dir, name), '');
    expect(generate().status).not.toBe(0);
    rmSync(join(dir, name));
    expect(generate().status).not.toBe(0);
  });
  it('does not grant direct updater commands to any webview', () => {
    for (const role of ['main', 'settings', 'overlay']) {
      expect(readFileSync(`src-tauri/capabilities/${role}.json`, 'utf8')).not.toContain('updater:');
    }
  });
  it('requires signed versions only in the opt-in release overlay', () => {
    const base = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
    expect(base.plugins?.updater).toBeUndefined();
    expect(base.bundle.createUpdaterArtifacts).not.toBe(true);
    const extra = JSON.parse(readFileSync('src-tauri/tauri.updater.conf.json', 'utf8'));
    expect(extra.bundle.createUpdaterArtifacts).toBe(true);
    expect(extra.plugins.updater).toEqual({
      endpoints: ['https://voxloom.app/updates/latest.json'],
      pubkey: expect.any(String), requireSignedVersion: true, allowDowngrades: false,
    });
  });
});
