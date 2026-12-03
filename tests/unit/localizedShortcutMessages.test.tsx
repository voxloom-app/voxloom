import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toast } from '../../src/components/Toast';
import { ShortcutRecorder } from '../../src/features/settings/ShortcutRecorder';
import { resetRecorderStore, setRecorderStatus } from '../../src/features/settings/recorderStore';
import {
  addAKey, bootRefusedText, cardInUseText, inUseText, invalidText, loneRefusedText, noneActiveText,
  pendingText, resetLinkText, resetText, savedText, successText, timeoutText, usingInsteadText,
} from '../../src/features/settings/shortcutCopy';
import { t } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';

const DEFAULT = 'Ctrl + Shift + Space';
afterEach(() => { setLanguage('en'); resetRecorderStore(); vi.restoreAllMocks(); });

function Card({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState(DEFAULT);
  return <ShortcutRecorder defaultValue={DEFAULT} value={value} variant="card" onChange={next => { setValue(next); onChange(next); }} />;
}

describe('key vocabulary inside canonical shortcut copy', () => {
  it.each([
    ['AltRight', 'Right Option (⌥)', 'Option droite (⌥)', 'Opción derecha (⌥)'],
    ['ShiftRight', 'Right Shift (⇧)', 'Majuscule droite (⇧)', 'Mayús derecha (⇧)'],
    ['F15', 'F15', 'F15', 'F15'],
    [DEFAULT, '⌃⇧Space', '⌃⇧Espace', '⌃⇧Espacio'],
    ['Ctrl + Enter', '⌃Return', '⌃Retour', '⌃Intro'],
  ])('localizes guided saved/collision messages live, never their stored tokens: %s', (combo, en, fr, es) => {
    const onChange = vi.fn();
    render(<ShortcutRecorder defaultValue={DEFAULT} value={combo} variant="card" onChange={onChange} />);
    const status = { text: successText(combo, true), kind: 'saved', combo, tone: 'ok' } as const;
    act(() => setRecorderStatus(status));
    const line = screen.getByRole('status');
    const cap = document.querySelector('kbd');
    const canonical = savedText(combo, true);
    for (const [locale, keys] of [['en', en], ['fr', fr], ['es', es], ['en', en]] as const) {
      act(() => setLanguage(locale));
      const frame = combo === 'ShiftRight'
        ? 'Saved. On the next step, hold {keys} to try it. Right {key} is also used for typing, so it may start dictation by accident.'
        : 'Saved. On the next step, hold {keys} to try it.';
      expect(line.textContent).toBe(`✓${t(frame, { keys, key: '⇧' })}`);
      expect(document.querySelector('kbd')).toBe(cap);
      expect(savedText(combo, true)).toBe(canonical);
      expect(status).toEqual({ text: successText(combo, true), kind: 'saved', combo, tone: 'ok' });
      expect(onChange).not.toHaveBeenCalled();
    }
    act(() => setRecorderStatus({ text: inUseText(combo, DEFAULT, true), kind: 'in-use', combo, kept: DEFAULT, tone: 'error' }));
    for (const [locale, keys, kept] of [['en', en, '⌃⇧Space'], ['fr', fr, '⌃⇧Espace'], ['es', es, '⌃⇧Espacio']] as const) {
      act(() => setLanguage(locale));
      expect(line.textContent).toBe(`!${t('Another app already uses {keys}, so we kept your current shortcut, {kept}. Try different keys.', { keys, kept })}`);
      expect(line).toHaveAttribute('data-tone', 'error');
      expect(cardInUseText(combo, DEFAULT, true)).toBe(`Another app already uses ${en}, so we kept your current shortcut, ⌃⇧Space. Try different keys.`);
      expect(onChange).not.toHaveBeenCalled();
    }
  });

  it('captures a real lone key through the recorder then translates the saved guidance', () => {
    const onChange = vi.fn();
    render(<Card onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    fireEvent.keyDown(window, { code: 'AltRight', key: 'Alt', altKey: true });
    fireEvent.keyUp(window, { code: 'AltRight', key: 'Alt' });
    expect(onChange).toHaveBeenCalledExactlyOnceWith('AltRight');
    for (const [locale, name] of [['en', 'Right Option'], ['fr', 'Option droite'], ['es', 'Opción derecha']] as const) {
      act(() => setLanguage(locale));
      expect(screen.getByRole('status').textContent).toBe(`✓${t('Saved. On the next step, hold {keys} to try it.', { keys: `${name} (⌥)` })}`);
    }
  });

  it.each([true, false])('translates only proven shortcut-key slots, including composite status families (mac=%s)', mac => {
    const cap = mac ? '⌥ (right)' : 'Alt (right)';
    const space = mac ? '⌃⇧Space' : 'Ctrl+Shift+Space';
    const enter = mac ? '⌃Return' : 'Ctrl+Enter';
    const messages = [
      pendingText('AltRight', mac), successText(DEFAULT, mac), successText('ShiftRight', mac), resetText('Ctrl + Enter', mac),
      timeoutText(DEFAULT, mac), inUseText(DEFAULT, 'Ctrl + Enter', mac), noneActiveText(DEFAULT, 'Ctrl + Enter', mac),
      loneRefusedText('AltRight', DEFAULT, mac), usingInsteadText('AltRight', DEFAULT, mac), bootRefusedText('AltRight', DEFAULT, mac),
      resetLinkText(DEFAULT, mac), addAKey(mac),
      invalidText({ code: 'AltLeft', reason: 'left-modifier', suggest: 'AltRight' }, mac),
      invalidText({ code: 'ArrowUp', key: 'ArrowUp', reason: 'unsupported' }, mac),
    ];
    const canonical = [...messages];
    const { container } = render(<><ShortcutRecorder defaultValue={DEFAULT} value={DEFAULT} onChange={vi.fn()} /><Toast message={messages[5]} /></>);
    for (const locale of ['en', 'fr', 'es'] as const) {
      act(() => setLanguage(locale));
      const suffix = locale === 'fr' ? '(droite)' : locale === 'es' ? '(derecha)' : '(right)';
      const localizedCap = cap.replace('(right)', suffix);
      const localizedSpace = mac ? `⌃⇧${t('Space')}` : `Ctrl+${t('Shift')}+${t('Space')}`;
      const localizedEnter = mac ? `⌃${t('Return')}` : `Ctrl+${t('Enter')}`;
      expect(t(messages[0])).toBe(t('Setting {keys}…', { keys: localizedCap }));
      expect(t(messages[1])).toBe(t('Shortcut set to {keys}.', { keys: localizedSpace }));
      expect(t(messages[3])).toBe(t('Shortcut reset to {keys}.', { keys: localizedEnter }));
      expect(t(messages[6])).toBe(t('Couldn\'t set {keys} or restore {previous}. No shortcut is active. Record one.', { keys: localizedSpace, previous: localizedEnter }));
      act(() => setRecorderStatus({ text: messages[5], kind: 'in-use', combo: DEFAULT, kept: 'Ctrl + Enter', tone: 'error' }));
      const expected = t('{keys} is in use by another app. Kept {kept}.', { keys: localizedSpace, kept: localizedEnter });
      expect(screen.getByRole('status').textContent).toBe(expected);
      expect(container.querySelector('.toast')?.textContent).toBe(`${t('Error: ')}${expected}`);
      for (const message of messages) {
        const display = t(message);
        if (locale === 'en') expect(display).toBe(message);
        else {
          expect(display).not.toMatch(/\(right\)|\bSpace\b|\bReturn\b|\bShift\b|\bUp Arrow\b/);
        }
      }
      expect(messages).toEqual(canonical);
      expect(space).toBe(mac ? '⌃⇧Space' : 'Ctrl+Shift+Space');
      expect(enter).toBe(mac ? '⌃Return' : 'Ctrl+Enter');
    }
  });

  it('does not apply key vocabulary to opaque detail/word or explicit interpolation values', () => {
    const opaque = 'Space Right Option Return {keys} {constructor} __proto__ $&';
    for (const locale of ['fr', 'es', 'en']) {
      setLanguage(locale);
      expect(t('Technical detail: {detail}', { detail: opaque })).toBe(`${locale === 'fr' ? 'Détail technique : ' : locale === 'es' ? 'Detalle técnico: ' : 'Technical detail: '}${opaque}`);
      expect(t(`Already in your dictionary: ${opaque}`)).toBe(t('Already in your dictionary: {word}', { word: opaque }));
      expect(t('Setting {keys}…', { keys: opaque })).toBe(`${locale === 'fr' ? 'Configuration de ' : locale === 'es' ? 'Configurando ' : 'Setting '}${opaque}…`);
    }
  });
});
