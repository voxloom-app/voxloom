import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const privacy = readFileSync('PRIVACY.md', 'utf8');

describe('persisted microphone privacy disclosure', () => {
  it('discloses the selected microphone OS identifier in plaintext settings and backups', () => {
    const paragraphs = privacy.split(/\n\s*\n/).map((paragraph) => paragraph.replace(/\s+/g, ' '));
    const disclosure = paragraphs.find((paragraph) => paragraph.includes('selected microphone'));
    expect(disclosure).toBeDefined();
    expect(disclosure).toMatch(/host-qualified OS device identifier/);
    expect(disclosure).toMatch(/settings\.json/);
    expect(disclosure).toMatch(/backups/);
    expect(disclosure).toMatch(/plaintext/);
    expect(disclosure).not.toMatch(/hardware address|MAC address|keyed.hash/i);
  });
});
