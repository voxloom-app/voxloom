import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { supportedLocales } from '../../src/i18n/locale';

const root = resolve('src-tauri');
const config = JSON.parse(readFileSync(resolve(root, 'tauri.conf.json'), 'utf8'));
const plist = new DOMParser().parseFromString(readFileSync(resolve(root, 'Info.plist'), 'utf8'), 'application/xml');
const permission = {
  pl: 'Voxloom nagrywa dźwięk lokalnie na potrzeby transkrypcji. Żadne nagrania nie opuszczają Twojego urządzenia.',
  nl: 'Voxloom neemt audio lokaal op voor transcriptie. Er verlaat geen audio je apparaat.',
  uk: 'Voxloom записує аудіо локально для транскрипції. Аудіо не залишає ваш пристрій.',
  ru: 'Voxloom записывает аудио локально для транскрипции. Аудио не покидает ваше устройство.',
};

describe('shipped interface-language permission resources (no native build)', () => {
  it('declares exactly the resolved locale registry and keeps the original English fallback', () => {
    const field = (key: string) => Array.from(plist.querySelectorAll('key')).find(node => node.textContent === key)?.nextElementSibling;
    expect(Array.from(field('CFBundleLocalizations')!.children, node => node.textContent)).toEqual([...supportedLocales]);
    expect(field('CFBundleDevelopmentRegion')!.textContent).toBe('en');
    expect(field('NSMicrophoneUsageDescription')!.textContent).toBe('Voxloom captures audio locally for transcription. No audio leaves your device.');
  });

  it('maps every permission file explicitly to its root .lproj destination', () => {
    const resources: Record<string, string> = config.bundle.resources;
    expect(Object.keys(resources).filter(key => key.endsWith('.lproj/InfoPlist.strings')).sort())
      .toEqual(supportedLocales.map(locale => `locales/${locale}.lproj/InfoPlist.strings`).sort());
    for (const locale of supportedLocales) {
      const source = `locales/${locale}.lproj/InfoPlist.strings`;
      expect(resources[source]).toBe(`${locale}.lproj/InfoPlist.strings`);
      const text = readFileSync(resolve(root, source), 'utf8');
      expect(text).toMatch(/^"NSMicrophoneUsageDescription" = "[^"\r\n]+";$/m);
      expect(text.match(/^"\w+"\s*=/gm)).toHaveLength(1);
      expect(text).not.toContain('NSAccessibilityUsageDescription');
    }
  });

  it.each(Object.entries(permission))('ships the fixed %s local-only microphone disclosure', (locale, text) => {
    expect(readFileSync(resolve(root, `locales/${locale}.lproj/InfoPlist.strings`), 'utf8'))
      .toBe(`"NSMicrophoneUsageDescription" = "${text}";\n`);
  });
});
