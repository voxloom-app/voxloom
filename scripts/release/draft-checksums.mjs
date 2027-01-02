// Bind draft assets to the verified macOS build, not just to a checksum file
// downloaded alongside them. No secrets, network calls or npm dependencies.
import { createHash } from 'node:crypto';
import { createReadStream, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { SEMVER } from './versions.mjs';

const mode = process.argv[2];
const { VERSION, SIGNED, VOXLOOM_UPDATER, GITHUB_REF_NAME, EXPECTED_SHA256 } = process.env;
const flag = value => value === 'true' || value === 'false';
if (!['record', 'verify'].includes(mode) || !flag(SIGNED) || !flag(VOXLOOM_UPDATER) ||
    !SEMVER.test(VERSION) || GITHUB_REF_NAME !== `v${VERSION}`) {
  throw new Error('Expected a release tag matching the build, signing and updater modes');
}
const dir = 'dist-release';
const base = `Voxloom_${VERSION}_macos_universal${SIGNED === 'true' ? '' : '-unsigned'}`;
const files = [`${base}.dmg`, `${base}.app.zip`];
if (VOXLOOM_UPDATER === 'true') {
  if (SIGNED !== 'true' || /[-+]/.test(VERSION)) throw new Error('Expected a stable signed build');
  files.push(`${base}.app.tar.gz`, `${base}.app.tar.gz.sig`);
}
const manifest = 'SHA256SUMS';
if (!lstatSync(dir).isDirectory() || readdirSync(dir).length !== files.length + 1) {
  throw new Error('Unexpected release asset set');
}
for (const name of [...files, manifest]) {
  const stat = lstatSync(join(dir, name));
  if (!stat.isFile() || !stat.size) throw new Error(`Expected a nonempty regular file: ${name}`);
}

// Reconstruct package-macos.sh's exact list and order. Never treat text from
// the downloaded manifest as a file path or an argument to a shell command.
let sums = '';
for (const file of files) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(join(dir, file))) hash.update(chunk);
  sums += `${hash.digest('hex')}  ${file}\n`;
}
if (readFileSync(join(dir, manifest), 'utf8') !== sums) throw new Error('Release checksum mismatch');
const digest = createHash('sha256').update(sums).digest('hex');
if (mode === 'record') process.stdout.write(`sha256=${digest}\n`);
else if (digest !== EXPECTED_SHA256) throw new Error('Downloaded files differ from the verified build');
