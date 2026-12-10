import { count, countMessage, dateTime, number } from '../../i18n/format';

import { t, useT } from '../../i18n';
import { type FocusEvent, type KeyboardEvent, type RefObject, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../../components/Icon';
import { comboLabel, isMacPlatform } from '../../components/KeyCombo';
import type { DictationRecord, Screen } from '../../domain/types';
import { dayKey } from '../../features/history/historyLoom';
import { formatTime } from '../../features/history/HistoryRow';
import { RecallLeaf } from './RecallLeaf';
import { recallMatches, recallSnippet, recallTerms } from './recallSearch';
import { navScreens } from './screens';

type Page = { combo: string; icon: IconName; label: string; screen: Screen };
const pages: Page[] = [
  ...navScreens.map((s, i) => ({ combo: `Alt+${i + 1}`, icon: s.icon, label: s.label, screen: s.value })),
  { combo: 'Alt+4', icon: 'gear', label: 'Settings', screen: 'settings' },
];

type Option = { kind: 'words'; record: DictationRecord } | { kind: 'page'; page: Page };
const optionKey = (option: Option) => option.kind === 'words' ? `record:${option.record.id}` : `page:${option.page.screen}`;

const plural = (n: number, word: string) => count(n, word, `${word}s`);

function when(timestamp: number, now: number): string {
  if (dayKey(timestamp) === dayKey(now)) return formatTime(timestamp);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  return dayKey(timestamp) === dayKey(yesterday.getTime()) ? t('Yesterday') : dateTime(timestamp, { day: 'numeric', month: 'short' });
}

export interface RecallHandle {
  open: () => void;
  blur: () => void;
}

type Props = {
  records: readonly DictationRecord[];
  now: () => number;
  ref?: RefObject<RecallHandle | null>;
  onCopy: (text: string) => void;
  onShow: (recordId: string) => void;
  onNavigate: (screen: Screen) => void;
};

/**
 * Recall pairs the search index with a reading leaf. Selecting a passage doesn't write
 * to the clipboard. Enter still copies immediately; Shift+Enter opens its History row.
 */
export function Recall({ records, now, ref, onCopy, onShow, onNavigate }: Props) {
  useT();
  const base = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  // undefined picks the first new search result; null means a selection was lost.
  const [activeKey, setActiveKey] = useState<string | null>();
  const [openedAt, setOpenedAt] = useState(0);
  // Where focus was before Recall, so closing it hands focus straight back.
  const opener = useRef<HTMLElement | null>(null);

  const terms = recallTerms(query);
  const { shown, total } = recallMatches(records, terms);
  const phrase = query.trim().toLowerCase();
  const goTo = pages.filter((page) => !phrase || t(page.label).toLowerCase().includes(phrase));
  const options: Option[] = [
    ...shown.map((record) => ({ kind: 'words', record }) as const),
    ...goTo.map((page) => ({ kind: 'page', page }) as const),
  ];
  const firstKey = options[0] && optionKey(options[0]);
  const current = options.findIndex((option) => optionKey(option) === (activeKey === undefined ? firstKey : activeKey));
  const listId = `${base}-list`;
  const optionId = (index: number) => `${base}-opt-${index}`;
  const expanded = open && options.length > 0;
  const selected = options[current];
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    if (activeKey === undefined && firstKey) setActiveKey(firstKey);
    else if (activeKey != null && current < 0) {
      setActiveKey(null);
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [activeKey, current, firstKey, inputRef, open]);
  // The drawer opens level with the field, wherever the rail's brand left it (ui-iter-27).
  const tab = useRef<HTMLLabelElement>(null);
  useLayoutEffect(() => {
    const field = tab.current;
    if (open && field) field.parentElement?.style.setProperty('--recall-top', `${Math.max(0, Math.round(field.getBoundingClientRect().top))}px`);
  }, [open]);
  useLayoutEffect(() => {
    const pane = list.current;
    const row = pane?.querySelector('[aria-selected="true"]');
    if (!pane || !row) return;
    const bounds = pane.getBoundingClientRect();
    const option = row.getBoundingClientRect();
    // Keep the list's 6px inset around a keyboard landing, including fractional rows.
    if (option.top < bounds.top) pane.scrollTop += option.top - bounds.top - 6;
    else if (option.bottom > bounds.bottom) pane.scrollTop += option.bottom - bounds.bottom + 6;
  }, [current, query, open]);

  const wordsLabel = !terms.length ? t('Recent')
    : total > shown.length ? t('{shown} of {total} matches', { shown: number(shown.length), total: number(total) }) : count(total, 'match', 'matches');
  const summary = !open ? ''
    : !terms.length ? `${plural(shown.length, 'recent dictation')}.`
    : total ? countMessage(total, '{count} dictation found.', '{count} dictations found.') : t('No dictations match.');

  const close = (restore: boolean) => {
    setOpen(false);
    setQuery('');
    setActiveKey(undefined);
    const back = opener.current;
    opener.current = null;
    if (!restore) return;
    if (back?.isConnected && back !== document.body) back.focus();
    else inputRef.current?.blur();
  };

  const choose = (option: Option, show: boolean) => {
    if (option.kind === 'page') {
      close(false);
      onNavigate(option.page.screen);
    } else if (show) {
      close(false);
      onShow(option.record.id);
    } else if (option.record.text.trim()) {
      onCopy(option.record.text);
      close(true);
    }
  };

  const openPanel = () => {
    setOpenedAt(now());
    setOpen(true);
  };
  useImperativeHandle(ref, () => ({
    blur: () => inputRef.current?.blur(),
    open: () => {
      inputRef.current?.focus();
      inputRef.current?.select();
      if (!open) openPanel();
    },
  }));

  const onFocus = (event: FocusEvent<HTMLInputElement>) => {
    const from = event.relatedTarget;
    if (from instanceof HTMLElement && !from.closest('.recall')) opener.current = from;
    openPanel();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openPanel();
      } else if (options.length) {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const next = current < 0 ? (step === 1 ? 0 : options.length - 1)
          : (current + step + options.length) % options.length;
        setActiveKey(optionKey(options[next]));
      }
      return;
    }
    if (event.key === 'Enter' && open && current >= 0) {
      event.preventDefault();
      choose(options[current], event.shiftKey);
    }
  };

  const renderOption = (option: Option, index: number) => {
    const selected = index === current;
    const common = {
      'aria-selected': selected,
      id: optionId(index),
      onClick: (event: { shiftKey: boolean }) => {
        if (option.kind === 'page' || event.shiftKey) choose(option, event.shiftKey);
        else {
          setActiveKey(optionKey(option));
          inputRef.current?.focus({ preventScroll: true });
        }
      },
      role: 'option',
    } as const;
    if (option.kind === 'page') {
      return (
        <div {...common} className="recall__opt recall__opt--page" key={option.page.screen}>
          <Icon name={option.page.icon} size={14} />
          <span className="recall__words">{t(option.page.label)}</span>
          <span aria-hidden="true" className="recall__when" dir="ltr">{comboLabel(option.page.combo)}</span>
        </div>
      );
    }
    const { record } = option;
    return (
      <div {...common} className="recall__opt" data-status={record.status} key={record.id}>
        <i aria-hidden="true" className="knot recall__knot" data-status={record.status} />
        <span className="recall__words" dir="auto">
          {recallSnippet(record.text, terms).map((piece, at) => piece.hit
            ? <mark key={at}>{piece.text}</mark>
            : <span key={at}>{piece.text}</span>)}
        </span>
        <span className="recall__when">
          <time dateTime={new Date(record.createdAt).toISOString()}>{when(record.createdAt, openedAt)}</time>
          <span className="sr-only">, {t(record.status)}</span>
        </span>
      </div>
    );
  };

  const mac = isMacPlatform();
  return (
    <div
      className="recall"
      data-open={open || undefined}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          close(true);
        }
      }}
    >
      {open && <div aria-hidden="true" className="recall__scrim" />}
      <label className="recall__tab" ref={tab}>
        <Icon name="search" size={16} />
        <input
          aria-activedescendant={expanded && current >= 0 ? optionId(current) : undefined}
          aria-autocomplete="list"
          aria-controls={expanded ? listId : undefined}
          aria-describedby={`${base}-hint`}
          aria-expanded={expanded}
          aria-keyshortcuts={`${mac ? 'Meta' : 'Control'}+K /`}
          aria-label={t('Recall what you said')}
          autoComplete="off"
          className="recall__field"
          dir="auto"
          onClick={() => { if (!open) openPanel(); }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveKey(undefined);
            if (!open) setOpenedAt(now());
            setOpen(true);
          }}
          onFocus={onFocus}
          onKeyDown={onKeyDown}
          placeholder={open ? t('Find words…') : t('Recall a dictation')}
          ref={inputRef}
          role="combobox"
          spellCheck={false}
          type="text"
          value={query}
        />
        <kbd aria-hidden="true" className="recall__key">{comboLabel('CommandOrControl+K')}</kbd>
      </label>
      <span className="sr-only" id={`${base}-hint`}>{t('Enter copies a dictation. Shift+Enter shows it in History.')}</span>
      <span aria-live="polite" className="sr-only">{summary}</span>
      {open && (
        <div className="recall__sheet" data-spread={shown.length > 0 || undefined} onMouseDown={(event) => {
          // Keep the field focused through a pointer action. On macOS a button needn't
          // take focus on mousedown; a blur there would dismiss the sheet before click.
          if ((event.target as Element).closest('button, [role="option"]')) event.preventDefault();
        }}>
          {shown.length === 0 && (
            <p className="recall__empty">
              {records.length ? <>{t('Nothing you said matches “')}<bdi>{query.trim()}</bdi>”.</> : t('Nothing to recall yet. Dictate something first.')}
            </p>
          )}
          {expanded && (
            <div aria-label={t('Recall results')} className="recall__list" id={listId} ref={list} role="listbox">
              {shown.length > 0 && (
                <div aria-label={terms.length ? t('Dictations') : t('Recent dictations')} className="recall__group" role="group">
                  <div aria-hidden="true" className="recall__label">{wordsLabel}</div>
                  {options.slice(0, shown.length).map((option, index) => renderOption(option, index))}
                </div>
              )}
              {goTo.length > 0 && (
                <div aria-label={t('Go to')} className="recall__group recall__group--pages" role="group">
                  <div aria-hidden="true" className="recall__label">{t('Go to')}</div>
                  {options.slice(shown.length).map((option, index) => renderOption(option, shown.length + index))}
                </div>
              )}
            </div>
          )}
          {selected?.kind === 'words' && (
            <RecallLeaf count={shown.length} index={current} onCopy={() => choose(selected, false)}
              onShow={() => choose(selected, true)} query={query} record={selected.record} terms={terms} />
          )}
          {selected?.kind === 'page' && shown.length > 0 && (
            <div className="recall-leaf recall-leaf--page">
              <Icon name={selected.page.icon} size={26} />
              <span>{t(selected.page.label)}</span>
              <button className="link-button" onClick={() => choose(selected, false)} type="button">{t('Open page ↵')}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
