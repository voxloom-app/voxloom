import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RecordingSlip } from '../../src/features/history/RecordingSlip';
import { RecallLeaf } from '../../src/app/shell/RecallLeaf';
import { setLanguage } from '../../src/i18n/locale';
import type { DictationRecord } from '../../src/domain/types';

it('original transcripts and model identities retain their own bidi boundary', () => {
  setLanguage('ar');
  const rawText = 'العربية — Home {count} $&';
  const { container } = render(<RecordingSlip cleanup={null} record={{ ...record, model: 'Home-model (v1.2)', rawText,
    cleanup: { status: 'cleaned', reason: null, modelId: null, modelDigest: null, dictionaryDigest: null, dictionaryVersion: 1, promptVersion: 'synthetic' } }} />);
  expect(container.querySelector('.history-row__original p')).toHaveAttribute('dir', 'auto');
  expect(container.querySelector('.history-row__original p')?.textContent).toBe(rawText);
  expect(container.querySelector('bdi')?.textContent).toBe('Home-model (v1.2)');
});

const record: DictationRecord = { id: 'synthetic-rtl', createdAt: 1_800_000_000_000, durationSeconds: 3,
  model: null, recoveryExpiresAt: null, status: 'copied', style: 'casual', text: 'Home 123 — العربية {count} $&' };
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage('en'); });
it.each(['ar-EG-u-nu-arab', 'ur-PK-u-nu-arabext', 'pa-Arab-PK-u-nu-latn', 'en-US'])('%s formats Recall folios but leaves transcript bytes and direction independent', system => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue([system]);
  setLanguage(system);
  const { container } = render(<RecallLeaf count={3} index={1} onCopy={() => {}} onShow={() => {}} query="" record={record} terms={[]} />);
  const folio = new Intl.NumberFormat(system, { minimumIntegerDigits: 2, useGrouping: false });
  expect(container.querySelector('.recall-leaf__dateline > :last-child')).toHaveTextContent(`${folio.format(2)} / ${folio.format(3)}`);
  const words = screen.getByRole('blockquote');
  expect(words.textContent).toBe(record.text);
  expect(words).toHaveAttribute('dir', 'auto');
});
