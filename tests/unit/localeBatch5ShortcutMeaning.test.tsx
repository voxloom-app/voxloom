import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { comboLabel, spokenCombo } from '../../src/components/KeyCombo';
import { ShortcutRecorder } from '../../src/features/settings/ShortcutRecorder';
import { resetRecorderStore, setRecorderStatus } from '../../src/features/settings/recorderStore';
import { cardInUseText, invalidText, loneRefusedText, savedText } from '../../src/features/settings/shortcutCopy';
import { shortcutLabel, t, uiError } from '../../src/i18n';
import { keyVocabulary } from '../../src/i18n/keyVocabulary';
import { setLanguage } from '../../src/i18n/locale';
import { RESERVED, captureShortcut } from '../../src/services/shortcut/shortcutCapture';

const DEFAULT = 'Ctrl + Shift + Space';
const locales = ['id', 'hi', 'bn', 'pa-Guru'] as const;
// This is the pre-batch-5 contract, not every language added in the future.
const legacyLocales = ['en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru'] as const;
// Independently specified accepted leaves, not read from production vocabulary.
const features = {
  'Finder search': ['pencarian Finder', 'Finder में खोज करने', 'Finder-এ অনুসন্ধানের', 'Finder ਵਿੱਚ ਖੋਜ'],
  'Lock Screen': ['mengunci layar', 'स्क्रीन लॉक करने', 'স্ক্রিন লক করার', 'ਸਕ੍ਰੀਨ ਲੌਕ ਕਰਨ'],
  'the Character Viewer': ['Penampil Karakter', 'कैरेक्टर व्यूअर', 'অক্ষর প্রদর্শকের', 'ਅੱਖਰ ਦਰਸ਼ਕ'],
  'switching input sources': ['beralih sumber input', 'इनपुट स्रोत बदलने', 'ইনপুট উৎস বদলানোর', 'ਇਨਪੁੱਟ ਸਰੋਤ ਬਦਲਣ'],
  'hiding apps': ['menyembunyikan aplikasi', 'ऐप छिपाने', 'অ্যাপ লুকানোর', 'ਐਪਾਂ ਲੁਕਾਉਣ'],
  'minimizing windows': ['meminimalkan jendela', 'विंडो छोटी करने', 'উইন্ডো ছোট করার', 'ਵਿੰਡੋਆਂ ਛੋਟੀਆਂ ਕਰਨ'],
  'quitting apps': ['menutup aplikasi', 'ऐप बंद करने', 'অ্যাপ বন্ধ করার', 'ਐਪਾਂ ਬੰਦ ਕਰਨ'],
  'the app switcher': ['pengalih aplikasi', 'ऐप बदलने', 'অ্যাপ পরিবর্তকের', 'ਐਪ ਬਦਲਣ'],
  'closing windows': ['menutup jendela', 'विंडो बंद करने', 'উইন্ডো বন্ধ করার', 'ਵਿੰਡੋਆਂ ਬੰਦ ਕਰਨ'],
  'screenshots': ['tangkapan layar', 'स्क्रीनशॉट लेने', 'স্ক্রিনশটের', 'ਸਕ੍ਰੀਨਸ਼ਾਟ ਲੈਣ'],
  'Spotlight': ['Spotlight', 'Spotlight', 'Spotlight-এর', 'Spotlight'],
} as const;
function reservedEvent(combo: string): KeyboardEventInit {
  const parts = combo.split(' + ');
  const key = parts.at(-1)!;
  return { code: /^[A-Z]$/.test(key) ? `Key${key}` : /^\d$/.test(key) ? `Digit${key}` : key,
    key: key === 'Space' ? ' ' : key, ctrlKey: parts.includes('Ctrl'), altKey: parts.includes('Alt'),
    shiftKey: parts.includes('Shift'), metaKey: parts.includes('Meta') };
}
afterEach(() => { setLanguage('en'); resetRecorderStore(); vi.restoreAllMocks(); });

function Card({ onChange }: { onChange: (combo: string) => void }) {
  const [value, setValue] = useState(DEFAULT);
  return <ShortcutRecorder defaultValue={DEFAULT} value={value} variant="card" onChange={combo => { setValue(combo); onChange(combo); }} />;
}

describe('batch 5 shortcut meaning through capture, canonical copy and real recorder', () => {
  it.each(locales)('keeps opaque diagnostics, unknown producer values and explicit slots intact in %s', locale => {
    const onChange = vi.fn();
    render(<ShortcutRecorder defaultValue={DEFAULT} value={DEFAULT} onChange={onChange} />);
    fireEvent.click(document.querySelector('.shortcut-recorder__field')!);
    act(() => setLanguage(locale));
    const status = screen.getByRole('status');
    for (const opaque of ['hiding apps', 'hiding apps {feature} $&', 'Spotlight', 'Spotlight {feature} $&', 'Spotlight extra', 'spotlight', 'constructor', 'Right Alt (Super)', 'Keypad Home {key} $&', 'Keypad 7 extra']) {
      const text = `macOS uses ⌘H for ${opaque}. Choose another.`;
      act(() => setRecorderStatus({ text, kind: 'invalid', tone: 'error' }));
      // Exact known features are localized only when interpreted as producer
      // output. Explicit caller data and native/user detail stay opaque.
      if (!['hiding apps', 'Spotlight'].includes(opaque)) expect(status.textContent).toBe(t('macOS uses {keys} for {feature}. Choose another.', { keys: '⌘H', feature: opaque }));
      expect(t('Technical detail: {detail}', { detail: opaque })).toContain(opaque);
      expect(t(`Already in your dictionary: ${opaque}`)).toBe(t('Already in your dictionary: {word}', { word: opaque }));
      expect(t('Setting {keys}…', { keys: opaque })).toContain(opaque);
      if (!opaque.startsWith('Keypad ')) expect(uiError(opaque)).toBe(t('Technical detail: {detail}', { detail: opaque }));
    }
    for (const key of ['Keypad Home {key} $&', 'Keypad 7 extra', 'Right Alt diagnostic {feature} $&', 'Right Alt', 'Right Super']) {
      const event = { code: 'Unknown', key };
      const result = captureShortcut(new KeyboardEvent('keydown', event));
      expect(result).toEqual({ kind: 'invalid', invalid: { reason: 'unsupported', ...event } });
      fireEvent.keyDown(window, event);
      expect(status.textContent).toBe(t('{key} can\'t be used. Use a letter, number, {named} or Tab.', {
        key, named: ['Space', 'Return', 'Delete'].map(label => t(label)).join(', '),
      }));
    }
    // Main/keypad descriptions are not recognized merely because another
    // shortcut frame happens to have a key/keys slot.
    for (const raw of ['the main Enter key', 'Keypad 7', 'Right Alt', 'Right Super', 'Spotlight']) {
      expect(t(`Setting ${raw}…`)).toBe(t('Setting {keys}…', { keys: keyVocabulary(raw, t) }));
    }
    expect(shortcutLabel('Spotlight')).toBe('Spotlight');
    if (locale === 'bn') expect(t('macOS uses {keys} for {feature}. Choose another.', { keys: '⌘H', feature: 'Spotlight' }))
      .toBe('macOS Spotlight জন্য ⌘H ব্যবহার করে। অন্যটি বেছে নিন।');
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(legacyLocales)('preserves %s legacy shortcut output, including inherited English leaves', locale => {
    setLanguage(locale);
    const { container } = render(<ShortcutRecorder defaultValue={DEFAULT} value="AltRight" variant="card" onChange={vi.fn()} />);
    expect(container.querySelector('.shortcut-card__keyname')?.textContent).toBe(t('Right Option'));
    for (const raw of ['Right Alt', 'Right Super']) expect(shortcutLabel(raw)).toBe(raw);
    const reserved = invalidText({ reason: 'reserved', combo: 'Meta + H', feature: 'hiding apps' }, true);
    expect(t(reserved)).toBe(t('macOS uses {keys} for {feature}. Choose another.', { keys: '⌘H', feature: 'hiding apps' }));
    const main = invalidText({ reason: 'numpad-enter' }, false);
    expect(t(main)).toBe(t('Keypad Enter can\'t be used. Use {key} instead.', { key: keyVocabulary('the main Enter key', t) }));
    const keypad = invalidText({ reason: 'unsupported', code: 'Numpad7', key: '7' }, true);
    expect(t(keypad)).toBe(t('{key} can\'t be used. Use a letter, number, {named} or Tab.', {
      key: 'Keypad 7', named: keyVocabulary('Space, Return, Delete', t),
    }));
    if (locale === 'en') expect([t(reserved), t(main), t(keypad)]).toEqual([reserved, main, keypad]);
  });

  it.each(locales.flatMap(locale => ['AltRight', 'MetaRight'].map(code => ({ locale, code }))))('localizes non-Mac $code descriptions after real capture ($locale)', ({ locale, code }) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Linux x86_64');
    const onChange = vi.fn();
    const { container } = render(<Card onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    const isAlt = code === 'AltRight';
    fireEvent.keyDown(window, { code, key: isAlt ? 'Alt' : 'Meta', altKey: isAlt, metaKey: !isAlt });
    fireEvent.keyUp(window, { code, key: isAlt ? 'Alt' : 'Meta' });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(code);
    const canonical = savedText(code);
    const cap = container.querySelector('kbd');
    const expectedName = (isAlt ? ['Alt kanan', 'दायाँ Alt', 'ডান Alt', 'ਸੱਜੀ Alt'] : ['Super kanan', 'दायाँ Super', 'ডান Super', 'ਸੱਜੀ Super'])[locales.indexOf(locale)];
    act(() => setLanguage(locale));
    expect(container.querySelector('.shortcut-card__keyname')?.textContent).toBe(expectedName);
    expect(spokenCombo(code)).toBe(expectedName);
    expect(screen.getByRole('status').textContent).toBe(`✓${t('Saved. On the next step, hold {keys} to try it.', { keys: `${expectedName} (${isAlt ? 'Alt' : 'Super'})` })}`);
    expect(savedText(code)).toBe(canonical);
    act(() => setRecorderStatus({ text: cardInUseText(code, DEFAULT), kind: 'in-use', combo: code, kept: DEFAULT, tone: 'error' }));
    expect(screen.getByRole('status').textContent).toContain(`${expectedName} (${isAlt ? 'Alt' : 'Super'})`);
    act(() => setRecorderStatus({ text: loneRefusedText(code, DEFAULT), kind: 'lone-refused', combo: code, kept: DEFAULT, tone: 'error' }));
    expect(screen.getByRole('status').textContent).toBe(`!${t('{reason} Kept {kept}.', {
      reason: t('{keys} on its own only works on macOS.', { keys: `${isAlt ? 'Alt' : 'Super'} ${t('(right)')}` }),
      kept: `Ctrl+${t('Shift')}+${t('Space')}`,
    })}`);
    act(() => setLanguage('en'));
    expect(container.querySelector('.shortcut-card__keyname')?.textContent).toBe(isAlt ? 'Right Alt' : 'Right Super');
    expect(container.querySelector('kbd')).toBe(cap);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(code);
  });

  it.each(locales.flatMap(locale => [true, false].flatMap(mac => ['Numpad7', 'NumpadEnter'].map(code => ({ locale, mac, code })))))('localizes $code remedies through real events ($locale, mac=$mac)', ({ locale, mac, code }) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(mac ? 'MacIntel' : 'Linux x86_64');
    const onChange = vi.fn();
    render(<ShortcutRecorder defaultValue={DEFAULT} value={DEFAULT} onChange={onChange} />);
    fireEvent.click(document.querySelector('.shortcut-recorder__field')!);
    const status = screen.getByRole('status');
    const main = ['tombol Enter utama', 'मुख्य कीबोर्ड की एंटर कुंजी', 'মূল কীবোর্ডের এন্টার কী', 'ਮੁੱਖ ਕੀਬੋਰਡ ਦੀ Enter ਕੁੰਜੀ'][locales.indexOf(locale)];
    const event = { code, key: code === 'NumpadEnter' ? 'Enter' : '7' };
    const result = captureShortcut(new KeyboardEvent('keydown', event));
    expect(result).toEqual(code === 'NumpadEnter'
      ? { kind: 'invalid', invalid: { reason: 'numpad-enter' } }
      : { kind: 'invalid', invalid: { reason: 'unsupported', ...event } });
    if (result.kind !== 'invalid') throw new Error('Expected real invalid capture');
    const canonical = invalidText(result.invalid);
    fireEvent.keyDown(window, event);
    act(() => setLanguage(locale));
    const expected = code === 'NumpadEnter'
      ? t('Keypad Enter can\'t be used. Use {key} instead.', { key: mac ? t('Return') : main })
      : t('{key} can\'t be used. Use a letter, number, {named} or Tab.', {
        key: t('Keypad {key}', { key: '7' }),
        named: (mac ? ['Space', 'Return', 'Delete'] : ['Space', 'Enter', 'Backspace']).map(label => t(label)).join(', '),
      });
    expect(status.textContent).toBe(expected);
    expect(invalidText(result.invalid)).toBe(canonical);
    act(() => setLanguage('en'));
    expect(status.textContent).toBe(canonical);
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(Object.entries(features))('uses contextual Bengali grammar for captured %s in the actual recorder', (feature, leaves) => {
    const combo = Object.entries(RESERVED).find(([, value]) => value === feature)![0];
    const event = reservedEvent(combo);
    expect(captureShortcut(new KeyboardEvent('keydown', event))).toEqual({ kind: 'invalid', invalid: { reason: 'reserved', combo, feature } });
    const onChange = vi.fn();
    render(<ShortcutRecorder defaultValue={DEFAULT} value={DEFAULT} onChange={onChange} />);
    fireEvent.click(document.querySelector('.shortcut-recorder__field')!);
    fireEvent.keyDown(window, event);
    const status = screen.getByRole('status');
    const canonical = `macOS uses ${comboLabel(combo)} for ${feature}. Choose another.`;
    expect(status.textContent).toBe(canonical);
    act(() => setLanguage('bn'));
    const keys = comboLabel(combo).replace('Space', t('Space')).replace('Tab', t('Tab'));
    expect(status.textContent).toBe(`macOS ${leaves[2]} জন্য ${keys} ব্যবহার করে। অন্যটি বেছে নিন।`);
    expect(status).toHaveAttribute('data-tone', 'error');
    expect(onChange).not.toHaveBeenCalled();
    act(() => setLanguage('en'));
    expect(status.textContent).toBe(canonical);
  });

  it.each(locales)('localizes every reserved-feature producer in %s without changing canonical warnings', locale => {
    const onChange = vi.fn();
    render(<ShortcutRecorder defaultValue={DEFAULT} value={DEFAULT} onChange={onChange} />);
    fireEvent.click(document.querySelector('.shortcut-recorder__field')!);
    const status = screen.getByRole('status');
    for (const [combo, feature] of Object.entries(RESERVED)) {
      const event = reservedEvent(combo);
      const result = captureShortcut(new KeyboardEvent('keydown', event));
      expect(result).toEqual({ kind: 'invalid', invalid: { reason: 'reserved', combo, feature } });
      if (result.kind !== 'invalid') throw new Error('Expected real reserved capture');
      const canonical = invalidText(result.invalid);
      expect(canonical).toBe(`macOS uses ${comboLabel(combo)} for ${feature}. Choose another.`);
      fireEvent.keyDown(window, event);
      expect(status.textContent).toBe(canonical);
      act(() => setLanguage(locale));
      const expectedFeature = features[feature as keyof typeof features][locales.indexOf(locale)];
      const keys = comboLabel(combo).replace('Space', t('Space')).replace('Tab', t('Tab'));
      // Full Bengali producer → recorder output pins the case-bearing leaves
      // AND the surrounding grammar independently of the production template.
      expect(status.textContent).toBe(locale === 'bn'
        ? `macOS ${expectedFeature} জন্য ${keys} ব্যবহার করে। অন্যটি বেছে নিন।`
        : t('macOS uses {keys} for {feature}. Choose another.', { keys, feature: expectedFeature }));
      expect(status).toHaveAttribute('data-tone', 'error');
      expect(invalidText(result.invalid)).toBe(canonical);
      act(() => setLanguage('en'));
      expect(status.textContent).toBe(canonical);
    }
    expect(onChange).not.toHaveBeenCalled();
  });
});
