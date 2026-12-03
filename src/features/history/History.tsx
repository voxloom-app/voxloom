import { t, useT } from '../../i18n';
import { Fragment, useEffect, useLayoutEffect, useState } from 'react';
import { useApp } from '../../app/AppContext';
import { canStartDictation } from '../../app/state';
import { EmptyState } from '../../components/EmptyState';
import { SearchField } from '../../components/SearchField';
import { canRetry } from '../../domain/records';
import type { DictationRecord, Settings } from '../../domain/types';
import { isTauriEnv } from '../../services/capture/captureService';
import { SettingsStopLink } from '../settings/SettingsStopLink';
import { focusHistoryRecord } from './focusHistoryRecord';
import { hourRuns } from './hourRuns';
import { HistoryRow } from './HistoryRow';
import { groupByDay } from './historyLoom';
import { HistoryDayHead } from './HistoryDayHead';

interface HistoryProps {
  onToast: (message: string) => void;
  onDeleted?: (recordId: string) => void;
  recalledId?: string | null;
  onRecalled?: () => void;
}

const retentionCopy: Record<Settings['transcriptRetention'], string> = {
  '30-days': 'Kept for 30 days',
  forever: 'Kept until you delete them',
  off: 'Transcript retention is off',
};

/** History opens on the words (ui-iter-39): one header line with the search, then each
 * day's words on one thread with their hours in the time margin. There is no status
 * filter and no key line: every outcome stays on the page, told row by row by its knot, and
 * an unverified row's caution appears beside its actions. Search is the only way to
 * narrow the list. */
export function History({ onToast, recalledId, onRecalled, onDeleted }: HistoryProps) {
  useT();
  const { clipboard, dictation, history, now, state } = useApp();
  const isNative = isTauriEnv();
  const [currentTime, setCurrentTime] = useState(now);
  const [query, setQuery] = useState('');
  const sorted = [...state.records].sort((a, b) => b.createdAt - a.createdAt);
  const matches = (record: DictationRecord) => record.text.toLowerCase().includes(query.toLowerCase());
  const records = sorted.filter(matches);
  const target = recalledId ? sorted.find((record) => record.id === recalledId) : null;
  const excluded = Boolean(target && !matches(target));
  const groups = groupByDay(records, currentTime);

  useLayoutEffect(() => {
    if (recalledId == null) return;
    if (excluded) {
      setQuery('');
      return;
    }
    focusHistoryRecord(recalledId);
    onRecalled?.();
  }, [excluded, onRecalled, recalledId]);

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(now()), 1_000);
    return () => window.clearInterval(timer);
  }, [now]);

  async function copy(text: string) {
    try {
      await clipboard.copy(text);
      onToast('Copied to clipboard');
    } catch {
      onToast('Copy failed');
    }
  }

  function retry(record: DictationRecord) {
    if (!canStartDictation(state.dictation)) {
      onToast('Finish the current dictation before retrying');
      return;
    }
    if (!canRetry(record, now())) {
      setCurrentTime(now());
      onToast('Recovery buffer expired');
      return;
    }
    dictation.retry(record.id);
  }

  return (
    <section aria-labelledby="history-title" className="history">
      <header className="stage history-stage">
        <div className="history-stage__title">
          <h1 id="history-title">{t('History')}</h1>
          <p className="history-stage__lede">
            {t(retentionCopy[state.settings.transcriptRetention])}{t(' · Settings › ')}<SettingsStopLink tab="transcripts">{t('Transcripts')}</SettingsStopLink>
          </p>
        </div>
        <SearchField label={t('Search history')} onChange={setQuery} placeholder={t('Search transcripts')} value={query} />
      </header>
      <div className="page-body">
        <div className="history-timeline">
          {groups.map((group) => (
            <div className="history-day" key={group.key}>
              <HistoryDayHead group={group} />
              <div className="history-list">
                {hourRuns(group.records).map((run, i, runs) => (
                  <Fragment key={run.key}>
                    {/* One hour needs no mark; two or more get one each, in the time margin. */}
                    {runs.length > 1 && <p className="history-hour" data-first={i === 0 || undefined}><span>{run.label}</span></p>}
                    {run.records.map((record) => (
                      <HistoryRow
                        canStart={canStartDictation(state.dictation)}
                        currentTime={currentTime}
                        isNative={isNative}
                        key={record.id}
                        onCopy={(text) => { void copy(text); }}
                        onDelete={(id) => { history.delete(id); onDeleted?.(id); }}
                        onRetry={retry}
                        record={record}
                      />
                    ))}
                  </Fragment>
                ))}
              </div>
            </div>
          ))}
          {!state.records.length && (
            <EmptyState icon="clock" title={t('No dictations yet')}>{t('Hold the shortcut in any app to dictate. Transcripts appear here.')}</EmptyState>
          )}
          {state.records.length > 0 && !records.length && (
            <EmptyState icon="search" title={t('No history matches this search')}>{t('Clear the search to see every dictation.')}</EmptyState>
          )}
        </div>
      </div>
    </section>
  );
}
