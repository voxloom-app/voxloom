import type { DictationRecord } from '../../domain/types';
import { t } from '../../i18n';
import { dateTime, duration } from '../../i18n/format';

const DAY = 86_400_000;

/** Local calendar day, e.g. "2026-11-26". */
export function dayKey(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function startOfDay(timestamp: number): number {
  const d = new Date(timestamp);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "Today", "Yesterday", or a weekday and date for older days. */
export function dayLabel(timestamp: number, now: number): string {
  // Rounded, so 23- and 25-hour DST days still count as one day.
  const days = Math.round((startOfDay(now) - startOfDay(timestamp)) / DAY);
  if (days === 0) return t('Today');
  if (days === 1) return t('Yesterday');
  return dateTime(timestamp, { day: 'numeric', month: 'short', weekday: 'long' });
}

export interface DayGroup {
  key: string;
  label: string;
  records: DictationRecord[];
}

/** Newest-first records grouped by local day; the input order is kept. */
export function groupByDay(records: readonly DictationRecord[], now: number): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const record of records) {
    const key = dayKey(record.createdAt);
    const last = groups.at(-1);
    if (last?.key === key) last.records.push(record);
    else groups.push({ key, label: dayLabel(record.createdAt, now), records: [record] });
  }
  return groups;
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** "42s", "1m 57s", "1h 4m". */
export function formatSpoken(seconds: number): string {
  return duration(seconds);
}

export interface Tally {
  dictations: number;
  seconds: number;
  words: number;
}

export function tally(records: readonly DictationRecord[]): Tally {
  return records.reduce<Tally>((sum, record) => ({
    dictations: sum.dictations + 1,
    seconds: sum.seconds + record.durationSeconds,
    words: sum.words + wordCount(record.text),
  }), { dictations: 0, seconds: 0, words: 0 });
}

/** Records that didn't land cleanly: failed, or delivery couldn't be verified. A clean
 * paste (Pasted) and a copy landed, so neither is loose. */
export function looseThreads(records: readonly DictationRecord[]): Record<'failed' | 'unverified', number> {
  return {
    failed: records.filter((record) => record.status === 'failed').length,
    unverified: records.filter((record) => record.status === 'unverified').length,
  };
}
