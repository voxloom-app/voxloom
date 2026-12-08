import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PracticeStep } from '../../src/features/onboarding/PracticeStep';
import { t } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';

afterEach(() => { setLanguage('en'); });

describe('localized sentence composition', () => {
  it.each([
    ['pl', 'hold', 'Inserted. Hold to talk works.', 'Wstawiono. Tryb „Przytrzymaj i mów” działa.'],
    ['pl', 'tap', 'Inserted. Hands-free works.', 'Wstawiono. Tryb „Bez trzymania” działa.'],
    ['uk', 'hold', 'Inserted. Hold to talk works.', 'Вставлено. Режим «Утримуйте, щоб говорити» працює.'],
    ['uk', 'tap', 'Inserted. Hands-free works.', 'Вставлено. Режим «Без утримування» працює.'],
  ] as const)('renders the complete %s %s insertion confirmation in PracticeStep', (locale, mode, status, expected) => {
    setLanguage(locale);
    // Canonical status strings from Onboarding's successful guided-practice path.
    // PracticeStep must translate both the full frame and the named mode itself.
    render(<PracticeStep heading={createRef()} field={createRef()} mode={mode} holdDone tapDone={mode === 'tap'}
      ready look="done" status={status} busy={false} attempted shortcut="Ctrl + Space"
      onRetry={() => {}} onCheck={() => {}} />);
    expect(screen.getByRole('status').textContent).toBe(expected);
  });

  it('composes the complete Dutch hold instruction with its leading-space continuation', () => {
    setLanguage('nl');
    // Keep the same inline composition as Onboarding's guided completion list.
    render(<ul><li><b>{t('Hold')}</b>{t(' for a quick thought.')}</li></ul>);
    expect(screen.getByRole('listitem').textContent).toBe('Houd ingedrukt voor een korte gedachte.');
    expect(t(' for a quick thought.')).toBe(' ingedrukt voor een korte gedachte.');
    expect(t('for a quick thought.')).toBe('ingedrukt voor een korte gedachte.');
  });

  it('renders complete Russian Escape permission guidance with the retry instruction intact', () => {
    setLanguage('ru');
    const status = 'Escape cancellation could not connect. Check that Voxloom is allowed in Accessibility, then try again.';
    render(<PracticeStep heading={createRef()} field={createRef()} mode="hold" holdDone={false} tapDone={false}
      ready look="trouble" status={status} busy={false} attempted shortcut="Ctrl + Space"
      onRetry={() => {}} onCheck={() => {}} />);
    expect(screen.getByRole('status').textContent).toBe('Не удалось подключить отмену по Esc. Проверьте, что для Voxloom разрешён универсальный доступ, и повторите попытку.');
    expect(screen.getByRole('button', { name: 'Повторить попытку' })).toBeEnabled();
  });

  it('renders complete Russian microphone guidance with both connection and mute checks', () => {
    setLanguage('ru');
    const status = 'No audio came from the microphone. Check that it is connected and not muted.';
    render(<PracticeStep heading={createRef()} field={createRef()} mode="hold" holdDone={false} tapDone={false}
      ready look="trouble" status={status} busy={false} attempted shortcut="Ctrl + Space"
      onRetry={() => {}} onCheck={() => {}} />);
    expect(screen.getByRole('status').textContent).toBe('С микрофона не поступил звук. Убедитесь, что он подключён и звук на нём не выключен.');
    expect(screen.getByRole('button', { name: 'Повторить попытку' })).toBeEnabled();
  });
});
