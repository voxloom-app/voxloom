import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toast, toastTone } from '../../src/components/Toast';
import { RunOutcome } from '../../src/features/home/RunOutcome';
import { t } from '../../src/i18n';
import { setLanguage } from '../../src/i18n/locale';
import { copyFallback, failOutcome } from '../../src/services/delivery/fallback';
import { MANUAL_RECOVERY_HINT } from '../../src/services/delivery/messages';
import type { DeliveryPlatformAdapter } from '../../src/services/delivery/types';
import type { UseDogfoodCaptureResult } from '../../src/services/stt/useDogfoodCapture';

const guidance = {
  en: MANUAL_RECOVERY_HINT,
  fr: 'Le texte peut être copié manuellement depuis la dernière transcription ci-dessous (la copie depuis l’historique fonctionne si la conservation est activée).',
  es: 'El texto se puede copiar manualmente desde la última transcripción de abajo (Copiar en el historial funciona si la conservación está activada).',
};
const prefix = { en: 'Failed — ', fr: 'Échec — ', es: 'Error — ' };
afterEach(() => setLanguage('en'));

function presentation(message: string) {
  const dogfood = { phase: 'error', message } as UseDogfoodCaptureResult;
  const view = render(<><RunOutcome dogfood={dogfood} onCopy={vi.fn()} /><Toast message={message} /></>);
  return { ...view, run: view.container.querySelector('.run-tag__words')!, toast: view.container.querySelector('.toast')! };
}

describe('production delivery recovery guidance at the presentation boundary', () => {
  it.each([
    'insert failed: AXError -25200',
    'clipboard unavailable: native clipboard error',
    'paste skipped: target changed',
    'session cancelled or superseded; delivery skipped',
    'Home',
    'constructor toString __proto__ {constructor} {toString} {__proto__} {detail} {reason} $& $` $\' $$ Space Right Option',
    'Failed — Home. Text is available for manual Copy from the last transcript below (History Copy works when retention is on).',
  ])('localizes full guidance, not opaque detail: %s', detail => {
    const outcome = failOutcome('Synthetic transcript {text}', detail);
    const canonical = `Failed — ${detail}. ${MANUAL_RECOVERY_HINT}`;
    expect(outcome.message).toBe(canonical);
    const before = structuredClone(outcome);
    const { run, toast } = presentation(outcome.message);
    for (const locale of ['en', 'fr', 'es', 'en'] as const) {
      act(() => setLanguage(locale));
      // This full-message frame must beat the shorter "Failed — {reason}"
      // frame, and its detail must never be recursively translated.
      const expected = `${prefix[locale]}${detail}. ${guidance[locale]}`;
      expect(t(outcome.message)).toBe(expected);
      expect(run.textContent).toBe(expected);
      expect(toast.textContent).toBe(`${t('Error: ')}${expected}`);
      expect(toast).toHaveClass('t-err');
      expect(run.closest('.run-tag')).toHaveAttribute('data-phase', 'error');
      expect(run.closest('.run-tag')).toHaveAttribute('data-tone', 'err');
      expect(outcome).toEqual(before);
      expect(toastTone(outcome.message)).toBe('err');
    }
  });

  it('executes copyFallback conflict and presents its complete localized guidance', async () => {
    const clipboardWrite = vi.fn(async () => {});
    const platform = {
      clipboardWrite,
      clipboardRead: vi.fn(async () => ({ ok: true, text: 'Synthetic newer copy' })),
    } as unknown as DeliveryPlatformAdapter;
    const outcome = await copyFallback(platform, 'Synthetic transcript', 'Native {reason} $& Home');
    const canonical = `Failed — clipboard changed after write — ${MANUAL_RECOVERY_HINT}`;
    expect(outcome).toEqual({ clipboardRestored: false, detail: 'Native {reason} $& Home', message: canonical,
      restoreSkippedReason: 'clipboard changed after our write', status: 'failed', text: 'Synthetic transcript' });
    expect(clipboardWrite).toHaveBeenCalledExactlyOnceWith('Synthetic transcript');
    const { run, toast } = presentation(outcome.message);
    for (const [locale, conflict] of [
      ['en', 'clipboard changed after write'], ['fr', 'presse-papiers modifié après l’écriture'], ['es', 'el portapapeles cambió después de escribir'],
    ] as const) {
      act(() => setLanguage(locale));
      const expected = `${prefix[locale]}${conflict} — ${guidance[locale]}`;
      expect(run.textContent).toBe(expected);
      expect(toast.textContent).toBe(`${t('Error: ')}${expected}`);
      expect(toast).toHaveClass('t-err');
      if (locale !== 'en') expect(run.textContent).not.toContain('Text is available');
      expect(outcome.message).toBe(canonical);
    }
  });
});
