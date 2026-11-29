import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HistoryRow } from '../../src/features/history/HistoryRow';
import type { DictationRecord } from '../../src/domain/types';

const base: DictationRecord = {
  createdAt: 1_000, durationSeconds: 1, id: 'p', model: null,
  recoveryExpiresAt: null, status: 'pasted', style: 'formal', text: 'hi',
};

function row(record: DictationRecord) {
  render(<HistoryRow canStart currentTime={2_000} isNative onCopy={() => {}} onDelete={() => {}} onRetry={() => {}} record={record} />);
  return screen.getByRole('article');
}

/** History rows carry no pill (ui-iter-39): the status is named by the time button and shown
 * as a badge in the Recording details slip it opens. */
function openSlip(article: HTMLElement) {
  fireEvent.click(within(article).getByRole('button', { name: /^Recording details/ }));
  return within(article).getByRole('region', { name: /Recording details/ });
}

describe('History Pasted rows', () => {
  it('shows a neutral Pasted badge with no warning note', () => {
    const article = row(base);
    expect(article).toHaveAttribute('data-status', 'pasted');
    expect(within(article).queryByText(/Unverified|not verified/)).toBeNull();
    const badge = within(openSlip(article)).getByText('Pasted');
    expect(badge.className).toBe('badge badge--pasted');
    expect(article.querySelector('.recovery-state')).toBeNull();
    expect(within(article).queryByText(/Unverified|not verified/)).toBeNull();
  });

  it('keeps the warning on a legacy unflagged Unverified row', () => {
    const article = row({ ...base, status: 'unverified' });
    expect(within(article).getByRole('button', { name: /^Recording details.*, Unverified$/ })).toBeInTheDocument();
    // Said once for screen readers while the slip is closed, then in the slip.
    expect(within(article).getByText(/Input not verified\. Inspect before copying or retrying\./))
      .toBeInTheDocument();
    const slip = openSlip(article);
    expect(within(slip).getByText('Unverified')).toBeInTheDocument();
    expect(within(slip).getByText(/Input not verified\. Inspect before copying or retrying\./))
      .toBeInTheDocument();
  });
});
