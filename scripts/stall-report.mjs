// Read just the diagnostic build's private snapshot. Never echo arbitrary input.
import { Buffer } from 'node:buffer';
import console from 'node:console';
import process from 'node:process';
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import marks from './stall-marks.json' with { type: 'json' };

const incident = process.argv[2] === '--incident';
function report() {
  const file = join(homedir(), 'Library', 'Caches', incident ? 'voxloom-incident-v1.json' : 'voxloom-stall-v1.json');
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > 8192 || stat.nlink !== 1) return;
    if (process.platform === 'darwin' && (stat.uid !== process.getuid() || (stat.mode & 0o077))) return;
    const data = Buffer.alloc(stat.size);
    if (readSync(fd, data) !== data.length) return;
    const snapshot = JSON.parse(data.toString());
    const { v, now, main, ui, events } = snapshot;
    if (v !== 1 || Object.keys(snapshot).length !== 5 || !Number.isSafeInteger(now) || now < 0) return;
    const valid = ms => Number.isSafeInteger(ms) && ms >= 0 && ms <= now;
    if (![main, ui].every(ms => ms === null || valid(ms))) return;
    if (!Array.isArray(events) || !events.length || events.length > 96) return;
    const allowed = new Set([...marks.native, ...marks.ui]);
    if (!events.every(row => Array.isArray(row) && row.length === 2 && valid(row[0]) && allowed.has(row[1]))) return;
    const age = ms => ms === null ? 'none' : `${now - ms}ms`;
    const stale = Math.max(0, Math.floor((Date.now() - stat.mtimeMs) / 1000));
    return [
      `Voxloom ${incident ? 'incident' : 'stall'} v1 | snapshot ${stale}s ago | main lag ${age(main)} | UI lag ${age(ui)}`,
      `Last mark ${age(events.at(-1)[0])} before snapshot. Relative ms, not delivery receipts:`,
      ...events.map(([ms, name]) => `${ms - events[0][0]} ${name}`),
    ].join('\n');
  } finally { closeSync(fd); }
}

let output;
try { output = report(); } catch { /* no paths or parse errors */ }
if (output) console.log(output);
else {
  console.error(incident ? 'No valid saved incident. Check the live trace instead.'
    : 'No valid trace. Launch the packaged macOS diagnostic build and wait a few seconds.');
  process.exitCode = 1;
}
