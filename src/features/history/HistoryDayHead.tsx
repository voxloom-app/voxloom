import { count } from '../../i18n/format';
import { t, useT } from '../../i18n';
import { formatSpoken, type DayGroup } from './historyLoom';

/** The date and how much was said that day. Outcomes are told row by row, by each row's knot
 * and its screen-reader name; the day has no key line (2026-11-29). */
export function HistoryDayHead({ group }: { group: DayGroup }) {
  useT();
  const dictations = group.records.length;
  const seconds = group.records.reduce((sum, record) => sum + record.durationSeconds, 0);
  return (
    <header className="history-day__head">
      <div className="ledger-dateline">
        <h2>{group.label}</h2>
        <span>{count(dictations, 'dictation', 'dictations')} · {formatSpoken(seconds)}{t(' spoken')}</span>
      </div>
    </header>
  );
}
