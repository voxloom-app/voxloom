import type { HistoryStatus } from '../../domain/types';
import { formatSpoken, type DayGroup } from './historyLoom';

const ORDER: HistoryStatus[] = ['inserted', 'pasted', 'copied', 'failed', 'unverified'];

/**
 * The date, how much was said, and the day's key (One Knot, 2026-11-29): each outcome the
 * day has, with its knot and count, in one line. Pasted is success, so it says only its
 * count; Unverified carries the day's one caution; outcomes the day lacks are left out.
 * The knots and the word "Key" are decoration.
 */
export function HistoryDayHead({ group }: { group: DayGroup }) {
  const dictations = group.records.length;
  let seconds = 0;
  const counts: Partial<Record<HistoryStatus, number>> = {};
  for (const record of group.records) {
    seconds += record.durationSeconds;
    counts[record.status] = (counts[record.status] ?? 0) + 1;
  }
  const key = ORDER.filter((status) => counts[status]);
  return (
    <header className="history-day__head">
      <div className="ledger-dateline">
        <h2>{group.label}</h2>
        <span>{dictations} {dictations === 1 ? 'dictation' : 'dictations'} · {formatSpoken(seconds)} spoken</span>
      </div>
      {key.length > 0 && (
        <div className="history-key">
          <span aria-hidden="true">Key</span>
          <ul aria-label={`Outcomes, ${group.label}`}>
            {key.map((status) => (
              <li data-status={status} key={status}>
                <i aria-hidden="true" className="knot" data-status={status} />
                <span>
                  <b>{counts[status]}</b> {status}
                  {status === 'unverified' && ` · couldn’t confirm ${counts[status] === 1 ? 'it was' : 'they were'} typed`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </header>
  );
}
