import { afterEach, describe, expect, it } from 'vitest';
import { t, type Message } from '../../src/i18n';
import { setLanguage, supportedLocales } from '../../src/i18n/locale';

const privacy = 'Once a day, Voxloom checks voxloom.app. No dictations, analytics or device identifiers are sent.';
const messages = [
  'App updates', 'Check for updates', 'Check automatically', privacy,
  'What’s new', 'Not now', 'Update', 'Checking for updates…',
  'Voxloom is up to date.', 'Couldn’t check for updates.', 'Downloading…',
  'Download failed.', 'Try again', 'Restart now', 'Restart later',
  'Finish dictating before restarting.', 'Installs when you quit Voxloom.',
  'Installing update…', 'Couldn’t install the update.', 'Couldn’t save this change.',
] satisfies Message[];
const versionMessages = ['{version} available', '{version} ready'] satisfies Message[];

afterEach(() => setLanguage('en', false));

describe('app updates', () => {
  it.each(supportedLocales.filter(locale => locale !== 'en'))('localizes every update message in %s', locale => {
    setLanguage(locale, false);
    for (const key of [...messages, ...versionMessages]) {
      const text = t(key);
      expect(text.trim(), key).not.toBe('');
      expect(text.trim(), key).not.toBe(key);
      expect(text.match(/\{[^}]*\}/g), key).toEqual(key.match(/\{[^}]*\}/g));
    }
    expect(t(privacy)).toContain('voxloom.app');
  });

  it.each(supportedLocales)('inserts the opaque version exactly once in %s', locale => {
    setLanguage(locale, false);
    const version = '2.3.4-rc.1+$&{version}';
    const displayed = ['ar', 'ur', 'pa-Arab'].includes(locale) ? `\u2068${version}\u2069` : version;
    for (const key of versionMessages) {
      const [before, after] = t(key).split('{version}');
      expect(t(key, { version }), key).toBe(before + displayed + after);
    }
  });
});
