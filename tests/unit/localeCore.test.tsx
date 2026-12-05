import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage, resolveLocale, validLanguage } from '../../src/i18n/locale';
import { dayLabel, formatSpoken } from '../../src/features/history/historyLoom';
import { formatTime } from '../../src/features/history/HistoryRow';
import { WordIndex } from '../../src/features/dictionary/WordIndex';
import { renderWithApp } from './testUtils';
import { createMemorySettingsIo, createSettingsStore } from '../../src/services/settings';
import { initialSettings } from '../../src/domain/fixtures';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { AppearanceTab } from '../../src/features/settings/AppearanceTab';

function Ready() { return <output data-testid="boot-ready">{String(useApp().bootReady)}</output>; }

afterEach(() => setLanguage('en'));
describe('locale matching and backwards compatibility', () => {
  it('matches ordered system language bases and respects explicit overrides', () => {
    expect(resolveLocale('system', ['nl-NL', 'fr-CA', 'es-MX'])).toBe('fr');
    expect(resolveLocale('system', ['nl-NL', 'es-MX'])).toBe('es');
    expect(resolveLocale('es', ['fr-CA'])).toBe('es');
    expect(resolveLocale('nl-NL', ['fr'])).toBe('en');
    expect(validLanguage('de-DE')).toBe('de-DE');
    expect(validLanguage('not a tag')).toBe('system');
    expect(validLanguage(42)).toBe('system');
  });
  it.each(['de-DE', 'nl-NL', 'ja-JP', 'ko-KR', 'zh-TW', 'ZH-hant-cn-u-nu-hanidec', 'zh-Latn-TW'])('loads the old fixture as System and preserves %s and old unknown keys on save', async (uiLanguage) => {
    const raw = readFileSync('tests/fixtures/settings-v2-pr24.json', 'utf8');
    const io = createMemorySettingsIo(raw);
    const store = createSettingsStore(io);
    const loaded = await store.load();
    expect(loaded.file.settings.uiLanguage).toBe('system');
    await store.save({ ...loaded.file.settings, uiLanguage }, true);
    const reload = await createSettingsStore(io).load();
    expect(reload.file.settings.uiLanguage).toBe(uiLanguage);
    expect(JSON.parse((await io.read())!).settings.clipboardFallback).toBe(true);
  });
  it('does not rewrite a newer schema while selecting a supported language', async () => {
    const raw = JSON.stringify({ version: 3, settings: { ...initialSettings, uiLanguage: 'fr' } });
    const io = createMemorySettingsIo(raw);
    const store = createSettingsStore(io);
    // Persistence ownership is enforced by the real provider, not the low-level
    // IO adapter (which intentionally exposes an unconditional save operation).
    render(<AppProvider settingsPersistence={{ enabled: true, store }}><Ready /><AppearanceTab /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('boot-ready')).toHaveTextContent('true'));
    fireEvent.change(screen.getByRole('combobox', { name: 'App language' }), { target: { value: 'es' } });
    await act(async () => {});
    expect(await io.read()).toBe(raw);
  });
});
describe('localized dates, durations and plural rules', () => {
  it('formats French dates and durations while preserving original English formatting', () => {
    const at = new Date(2026, 11, 3, 13, 5).getTime();
    setLanguage('fr');
    expect(dayLabel(at, at)).toBe('Aujourd’hui');
    expect(formatTime(at)).toBe('13:05');
    expect(formatSpoken(117)).toBe('1 min 57 s');
    setLanguage('en');
    expect(formatTime(at)).toBe('1:05 PM');
    expect(formatSpoken(117)).toBe('1m 57s');
  });
  it('uses the French singular at zero and updates a mounted count when the locale changes', () => {
    renderWithApp(<WordIndex words={[]} forms={new Map()} total={0} query="" onQuery={() => {}} onEdit={() => {}} onDelete={() => {}} />);
    act(() => setLanguage('fr'));
    expect(screen.getByText('0 mot')).toBeVisible();
    act(() => setLanguage('en'));
    expect(screen.getByText('0 words')).toBeVisible();
  });
});
