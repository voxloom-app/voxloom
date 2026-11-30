import { formatSpoken, type DayGroup } from './historyLoom';

/** The date and how much was said that day. Outcomes are told row by row, by each row's knot
 * and its screen-reader name; the day has no key line (2026-11-29). */
export function HistoryDayHead({ group }: { group: DayGroup }) {
  const dictations = group.records.length;
  const seconds = group.records.reduce((sum, record) => sum + record.durationSeconds, 0);
  return (
    <header className="history-day__head">
      <div className="ledger-dateline">
        <h2>{group.label}</h2>
        <span>{dictations} {dictations === 1 ? 'dictation' : 'dictations'} · {formatSpoken(seconds)} spoken</span>
      </div>
    </header>
  );
}
