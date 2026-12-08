import { act, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DictationRecord } from '../../src/domain/types';
import { DictationReader } from '../../src/features/home/DictationReader';
import { ConnectionStep } from '../../src/features/onboarding/ConnectionStep';
import type { GuidedState } from '../../src/features/onboarding/guidedSetup';
import { Settings } from '../../src/features/settings/Settings';
import { t } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';
import { renderWithApp } from './testUtils';

// The numeral extension is a matching System formatting preference; selecting
// an interface catalog must not change it or reinterpret opaque model text.
const cases = [
  ['bn', 'bn-BD', '২', '৩', '০২', '০৩'],
  ['bn', 'bn-BD-u-nu-latn', '2', '3', '02', '03'],
  ['hi', 'hi-IN-u-nu-deva', '२', '३', '०२', '०३'],
  ['pa-Guru', 'pa-IN-u-nu-guru', '੨', '੩', '੦੨', '੦੩'],
  ['en', 'en-US', '2', '3', '02', '03'],
] as const;
const guided: GuidedState = {
  step: 1, permissions: { microphone: 'authorized', accessibility: 'authorized' }, ready: false,
  modelReady: false, modelState: 'missing', checking: false, error: null, downloading: null,
  progress: null, holdDone: false, tapDone: false, mode: 'hold',
};
const opaqueModel = 'model-123 {count} $&';
const record: DictationRecord = {
  id: 'reader-123', createdAt: new Date(2026, 11, 8, 12).getTime(), durationSeconds: 3,
  model: null, recoveryExpiresAt: null, status: 'copied', style: 'casual', text: '123 Home {count} $&',
};
afterEach(() => { vi.restoreAllMocks(); setLanguage('en'); });

describe('batch 5 app-produced numerals', () => {
  it.each(cases)('formats the ConnectionStep completed count in %s / %s', (locale, system, two) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([system]);
    setLanguage(locale);
    const { container } = render(<ConnectionStep guided={guided} native={false} connected={false}
      heading={createRef()} modelLabel={opaqueModel} size="123 MB" error={null}
      permission={() => {}} refresh={() => {}} download={() => {}} cancelDownload={() => {}} />);
    // The source message's fixed total stays catalog text; only its existing
    // count slot is number-formatted (no digit replacement of catalog/data).
    const expected = locale === 'bn' ? `৩টির মধ্যে ${two}টি` : locale === 'hi' ? `3 में से ${two}` : locale === 'pa-Guru' ? `${two} / 3` : '2 of 3';
    expect(container.querySelector('.connection__caption span')?.textContent).toBe(expected);
    expect(container.querySelector('.connection__receipt small')?.textContent).toBe(`${opaqueModel} · 123 MB`);
  });

  it.each(cases)('formats both Settings path quantities in %s / %s', (locale, system, two) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([system]);
    const { container } = renderWithApp(<Settings initialTab="microphone" onSetup={() => {}} />);
    act(() => setLanguage(locale));
    const five = new Intl.NumberFormat(system).format(5);
    const expected = locale === 'bn' ? `${five}টি ধাপের মধ্যে ${two} নম্বর` : locale === 'hi' ? `कुल ${five} में से पड़ाव ${two}` : locale === 'pa-Guru' ? `${five} ਵਿੱਚੋਂ ਪੜਾਅ ${two}` : 'Stop 2 of 5';
    expect(container.querySelector('.settings-pane__where')?.textContent).toBe(expected);
    expect(container.querySelector('[role="tabpanel"]')).toHaveAttribute('data-pane', 'microphone');
    expect(container.querySelector('[role="tabpanel"]')).toHaveAttribute('id', 'settings-panel-microphone');
  });

  it.each(cases)('formats unpadded spoken reader counts in %s / %s', (locale, system, two, three) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([system]);
    renderWithApp(<DictationReader record={record} index={1} count={3} onTurn={() => {}}
      opener={document.createElement('button')} onClose={() => {}} />);
    act(() => setLanguage(locale));
    expect(document.querySelector('#reader-position')?.textContent).toBe(`${t('Dictation ')}${two}${t(' of ')}${three}`);
    expect(document.querySelector('.reader__words')?.textContent).toBe(record.text);
  });

  it.each(cases)('formats zero-padded visible reader folios in %s / %s', (locale, system, _two, _three, paddedTwo, paddedThree) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([system]);
    renderWithApp(<DictationReader record={record} index={1} count={3} onTurn={() => {}}
      opener={document.createElement('button')} onClose={() => {}} />);
    act(() => setLanguage(locale));
    expect(document.querySelector('.reader__folio b')?.textContent).toBe(paddedTwo);
    expect(document.querySelector('.reader__folio span[aria-hidden]')?.textContent).toBe(`${t('of ')}${paddedThree}`);
  });
});
