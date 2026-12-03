import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useApp } from '../../src/app/AppContext';
import { comboKeys, comboLabel, KeyCombo } from '../../src/components/KeyCombo';
import { HomeHero } from '../../src/features/home/HomeHero';
import { createGuidedSetup, type SetupBoundary } from '../../src/features/onboarding/guidedSetup';
import { SetupThread } from '../../src/features/onboarding/SetupThread';
import { ShortcutRecorder } from '../../src/features/settings/ShortcutRecorder';
import { ShortcutKeyMap } from '../../src/features/settings/ShortcutKeyMap';
import { resetRecorderStore } from '../../src/features/settings/recorderStore';
import { setLanguage } from '../../src/i18n/locale';
import { resetActiveShortcut, setActiveShortcut } from '../../src/services/shortcut/activeShortcut';
import { renderWithApp } from './testUtils';

const DEFAULT = 'Ctrl + Shift + Space';
afterEach(() => { setLanguage('en'); resetRecorderStore(); resetActiveShortcut(); });

function Home() {
  const { state, dispatch } = useApp();
  return <><button onClick={() => dispatch({ key: 'shortcut', type: 'set-setting', value: 'AltRight' })}>Use right option</button>
    <output data-testid="stored">{state.settings.shortcut}</output><HomeHero /></>;
}
function Card({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState(DEFAULT);
  return <ShortcutRecorder defaultValue={DEFAULT} value={value} variant="card" onChange={next => { setValue(next); onChange(next); }} />;
}

describe('shortcut keycap display vocabulary', () => {
  it.each([
    ['AltRight', ['⌥ (right)'], ['⌥ (droite)'], ['⌥ (derecha)']],
    ['ShiftRight', ['⇧ (right)'], ['⇧ (droite)'], ['⇧ (derecha)']],
    ['F15', ['F15'], ['F15'], ['F15']],
    [DEFAULT, ['⌃', '⇧', 'Space'], ['⌃', '⇧', 'Espace'], ['⌃', '⇧', 'Espacio']],
    ['Ctrl + Enter', ['⌃', 'Return'], ['⌃', 'Retour'], ['⌃', 'Intro']],
  ])('updates real caps without replacing canonical keyed nodes: %s', (combo, en, fr, es) => {
    const { container } = render(<KeyCombo combo={combo as string} />);
    const caps = Array.from(container.querySelectorAll('kbd'));
    const canonical = comboKeys(combo as string);
    for (const [locale, expected] of [['en', en], ['fr', fr], ['es', es], ['en', en]] as const) {
      act(() => setLanguage(locale));
      expect(Array.from(container.querySelectorAll('kbd'))).toEqual(caps);
      expect(caps.map(cap => cap.textContent)).toEqual(expected);
      expect(comboKeys(combo as string)).toEqual(canonical);
      expect(comboLabel(combo as string)).toBe(canonical.join(''));
    }
  });

  it('updates Home and the real setup thread while the saved shortcut remains AltRight', async () => {
    renderWithApp(<Home />);
    await act(async () => {});
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Use right option' })); setActiveShortcut('AltRight'); });
    await waitFor(() => expect(document.querySelector('#home-title kbd')).toHaveTextContent('⌥ (right)'));
    const guided = createGuidedSetup({ native: false } as SetupBoundary, () => 'whisper-base.en', () => 'AltRight').getSnapshot();
    const { container } = render(<SetupThread guided={guided} shortcut="AltRight" />);
    const row = container.querySelectorAll('li')[1];
    const tie = row.querySelector('em')!;
    const cap = document.querySelector('#home-title kbd');
    for (const [locale, suffix] of [['fr', '(droite)'], ['es', '(derecha)'], ['en', '(right)']] as const) {
      act(() => setLanguage(locale));
      expect(document.querySelector('#home-title kbd')).toBe(cap);
      expect(cap?.textContent).toBe(`⌥ ${suffix}`);
      expect(row.querySelector('em')).toBe(tie);
      expect(tie.querySelector('[aria-hidden]')?.textContent).toBe(`⌥ ${suffix}`);
      expect(screen.getByTestId('stored').textContent).toBe('AltRight');
    }
  });

  it.each(['AltRight', 'ShiftRight'])('localizes the held recorder preview, keeping focus and the captured token: %s', code => {
    const onChange = vi.fn();
    render(<Card onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    const recorder = screen.getByRole('button', { name: 'Dictation shortcut, recording' });
    const glyph = code === 'AltRight' ? '⌥' : '⇧';
    fireEvent.keyDown(window, { code, key: code === 'AltRight' ? 'Alt' : 'Shift', altKey: code === 'AltRight', shiftKey: code === 'ShiftRight' });
    for (const [locale, suffix] of [['en', '(right)'], ['fr', '(droite)'], ['es', '(derecha)']] as const) {
      act(() => setLanguage(locale));
      expect(recorder.textContent).toBe(`${glyph} ${suffix} …`);
      expect(recorder).toHaveFocus();
      expect(recorder).toHaveAttribute('data-recording');
      expect(onChange).not.toHaveBeenCalled();
    }
    fireEvent.keyUp(window, { code, key: code === 'AltRight' ? 'Alt' : 'Shift' });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(code);
  });

  it('retains canonical key-map identities and plotted keys across live translation', () => {
    const { container } = render(<ShortcutKeyMap active combo={DEFAULT} recording={false} />);
    const names = Array.from(container.querySelectorAll('.key-map__chord > span'));
    const keys = Array.from(container.querySelectorAll('[data-key]'));
    const plotted = keys.filter(key => key.hasAttribute('data-plotted')).map(key => key.getAttribute('data-key'));
    for (const locale of ['fr', 'es', 'en']) {
      act(() => setLanguage(locale));
      expect(Array.from(container.querySelectorAll('.key-map__chord > span'))).toEqual(names);
      expect(Array.from(container.querySelectorAll('[data-key]'))).toEqual(keys);
      expect(keys.filter(key => key.hasAttribute('data-plotted')).map(key => key.getAttribute('data-key'))).toEqual(plotted);
    }
  });
});
