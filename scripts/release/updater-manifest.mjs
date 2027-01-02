// Offline candidate only. No network, signing key or publication credentials.
// Checking the envelope catches packaging mistakes, NOT signature validity.
// Promotion must verify the public bytes and signature with the pinned key.
import { Buffer } from 'node:buffer';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { SEMVER } from './versions.mjs';

const [dir, version, source] = process.argv.slice(2);
if (!dir || !source || !SEMVER.test(version) || /[-+]/.test(version)) {
  throw new Error('Expected asset directory, stable version and versioned HTTPS package URL');
}
const name = `Voxloom_${version}_macos_universal.app.tar.gz`;
const url = new URL(source);
if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
    !url.pathname.endsWith(`/v${version}/${name}`)) {
  throw new Error('Expected a public, versioned HTTPS URL for the universal archive');
}
const path = join(dir, name);
const archive = statSync(path);
// The offline verifier checks the final file, including any added notes.
const maxFeed = 256 * 1024;
if (!archive.isFile() || !archive.size || archive.size > 256 * 1024 * 1024) {
  throw new Error('Missing or oversized updater archive');
}
const sidecar = statSync(`${path}.sig`);
if (!sidecar.isFile() || !sidecar.size || sidecar.size > maxFeed) {
  throw new Error('Missing or oversized signature');
}
const signature = readFileSync(`${path}.sig`, 'utf8').trim();
const bytes = Buffer.from(signature, 'base64');
const lines = bytes.toString('utf8').trimEnd().split(/\r?\n/);
if (bytes.toString('base64') !== signature || lines.length !== 4 ||
    !lines[0].startsWith('untrusted comment: ') || !lines[1] || !lines[3] ||
    !lines[2].startsWith('trusted comment: ') ||
    !lines[2].endsWith(`\tfile:Voxloom.app.tar.gz\tversion:${version}`)) {
  throw new Error('Expected a Tauri signature labeled for this archive and version');
}
const asset = { url: url.href, signature };
const manifest = `${JSON.stringify({
  version,
  platforms: { 'darwin-aarch64': asset, 'darwin-x86_64': asset },
}, null, 2)}\n`;
if (Buffer.byteLength(manifest) > maxFeed) throw new Error('Updater feed exceeds 256 KiB');
process.stdout.write(manifest);
