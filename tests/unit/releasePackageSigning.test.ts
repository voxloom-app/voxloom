import { spawnSync } from 'child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// scripts/release/package-macos.sh must hold only signed builds to the
// Developer ID / Team ID checks (BUS-96). The real script is copied into a
// temp tree next to a stub macos-assert-entitlements.sh that records the
// signing env it sees and exits 3, so packaging stops right after it.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const ASSERT_STUB = `#!/usr/bin/env bash
{
  echo "identity=\${APPLE_SIGNING_IDENTITY-<unset>}"
  echo "team=\${APPLE_TEAM_ID-<unset>}"
} > "$STUB_OUT"
exit 3
`;

const SIGNING_ENV = {
  APPLE_SIGNING_IDENTITY: 'Developer ID Application: Example Dev (ABCDE12345)',
  APPLE_TEAM_ID: 'ABCDE12345',
};

let dir: string;

function runPackage(
  signed: 'true' | 'false',
  signingEnv: Record<string, string> = SIGNING_ENV,
) {
  const out = join(dir, 'assert-env');
  const result = spawnSync(
    'bash',
    [
      join(dir, 'scripts/release/package-macos.sh'),
      'universal-apple-darwin',
      '0.1.0',
      signed,
    ],
    {
      encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', STUB_OUT: out, ...signingEnv },
    },
  );
  const seen = existsSync(out) ? readFileSync(out, 'utf8') : null;
  return { status: result.status, stderr: result.stderr, seen };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vx-package-'));
  mkdirSync(join(dir, 'scripts/release'), { recursive: true });
  copyFileSync(
    resolve(root, 'scripts/release/package-macos.sh'),
    join(dir, 'scripts/release/package-macos.sh'),
  );
  const stub = join(dir, 'scripts/macos-assert-entitlements.sh');
  writeFileSync(stub, ASSERT_STUB);
  chmodSync(stub, 0o755);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('package-macos.sh entitlements check env', () => {
  it('never collects updater packages from ad-hoc builds', () => {
    const r = runPackage('false', { VOXLOOM_UPDATER: 'true' });
    expect(r.status).toBe(1);
    expect(r.seen).toBeNull();
    expect(r.stderr).toContain('signed universal');
  });

  it('requires both updater files and includes them in the universal checksums only on opt-in', () => {
    const bundle = join(dir, 'src-tauri/target/universal-apple-darwin/release/bundle');
    const archive = join(bundle, 'macos/Voxloom.app.tar.gz');
    const out = join(dir, 'dist-release');
    const base = 'Voxloom_0.1.0_macos_universal';
    const env = {
      ...SIGNING_ENV, PATH: `${dir}:/usr/bin:/bin`, APPLE_API_KEY: 'test',
      APPLE_API_KEY_PATH: 'test', APPLE_API_ISSUER: 'test', VOXLOOM_UPDATER: 'true',
    };
    for (const name of ['macos/Voxloom.app', 'dmg']) mkdirSync(join(bundle, name), { recursive: true });
    writeFileSync(join(bundle, 'dmg/test.dmg'), 'test dmg');
    for (const command of ['scripts/macos-assert-entitlements.sh', 'scripts/release/check-sidecar.sh',
      'xcrun', 'spctl', 'ditto']) {
      const script = command === 'ditto' ? 'touch "$5"' : 'exit 0';
      writeFileSync(join(dir, command), `#!/usr/bin/env bash\n${script}\n`, { mode: 0o755 });
    }
    writeFileSync(archive, 'synthetic update');
    expect(runPackage('true', env).status).not.toBe(0);
    writeFileSync(`${archive}.sig`, 'synthetic signature');
    const r = runPackage('true', env);
    expect(r.status, r.stderr).toBe(0);
    const checksums = readFileSync(join(out, 'SHA256SUMS'), 'utf8');
    for (const suffix of ['.dmg', '.app.zip', '.app.tar.gz', '.app.tar.gz.sig']) {
      expect(checksums).toContain(`  ${base}${suffix}\n`);
    }
    expect(readFileSync(join(out, `${base}.app.tar.gz.sig`), 'utf8')).toBe('synthetic signature');
    expect(runPackage('true', { ...env, VOXLOOM_UPDATER: 'false' }).status).toBe(0);
    expect(readdirSync(out).sort()).toEqual(['SHA256SUMS', `${base}.app.zip`, `${base}.dmg`]);
  });
  it('strips the signing identity and Team ID for unsigned builds', () => {
    const r = runPackage('false');
    expect(r.status).toBe(3);
    expect(r.seen).toBe('identity=<unset>\nteam=<unset>\n');
  });

  it('keeps the signing identity and Team ID for signed builds', () => {
    const r = runPackage('true');
    expect(r.status).toBe(3);
    expect(r.seen).toBe(
      `identity=${SIGNING_ENV.APPLE_SIGNING_IDENTITY}\n` +
        `team=${SIGNING_ENV.APPLE_TEAM_ID}\n`,
    );
  });

  it('fails a signed build without APPLE_TEAM_ID before any check', () => {
    const r = runPackage('true', {
      APPLE_SIGNING_IDENTITY: SIGNING_ENV.APPLE_SIGNING_IDENTITY,
    });
    expect(r.status).toBe(1);
    expect(r.seen).toBeNull();
    expect(r.stderr).toContain('APPLE_TEAM_ID is required for signed builds');
  });
});
