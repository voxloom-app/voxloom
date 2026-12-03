import {
  createContext,
  type Dispatch,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { initialSettings } from '../domain/fixtures';
import { getLocale, LOCALE_HINT_KEY, readLanguageHint, setLanguage } from '../i18n/locale';
import { useT } from '../i18n';
import { isTauri, invoke } from '@tauri-apps/api/core';
import { createClipboardAdapter, type ClipboardAdapter } from
  '../services/clipboard';
import type {
  DictationLifecycle,
  DictionaryCrud,
  HistoryDeletion,
  SettingsStore,
  SetupLifecycle,
} from '../services/contracts';
import {
  createDefaultDictionaryStore,
  type DurableDictionaryStore,
} from '../services/dictionary';
import {
  createDefaultHistoryStore,
  type HistoryStore,
} from '../services/history';
import {
  createDefaultSettingsStore,
  type DurableSettingsStore,
  type SettingsFile,
} from '../services/settings';
import { useSettingsPersist } from './useSettingsPersist';
import { useSettingsSync } from './useSettingsSync';
import {
  createDictionaryService,
  createHistoryService,
  createSettingsService,
  createSetupService,
} from '../services/mock/appServices';
import { createMockDictationService } from
  '../services/mock/dictationService';
import { appReducer, createInitialState, type AppAction, type AppState } from
  './state';

interface AppContextValue {
  /**
   * True after settings/history/dictionary initial load attempts settle
   * (success or fail-safe). False only while durable boot hydrate is in
   * flight — gates Settings/History/Dictionary so fixture defaults never
   * flash.
   */
  bootReady: boolean;
  clipboard: ClipboardAdapter;
  dictation: DictationLifecycle;
  dictionary: DictionaryCrud;
  /** True when Tauri (or test) durable dictionary.json persistence is on. */
  dictionaryDurable: boolean;
  dispatch: Dispatch<AppAction>;
  history: HistoryDeletion;
  /** True when Tauri (or test) durable history.json persistence is on. */
  historyDurable: boolean;
  now: () => number;
  settings: SettingsStore;
  /** True when Tauri (or test) durable settings.json persistence is on. */
  settingsDurable: boolean;
  setup: SetupLifecycle;
  state: AppState;
}

const AppContext = createContext<AppContextValue | null>(null);

interface AppProviderProps {
  children: ReactNode;
  clock?: () => number;
  /**
   * Injectable dictionary persistence (tests). When omitted, Tauri enables
   * durable app-data IO; browser / jsdom stay memory-only and disabled.
   */
  dictionaryPersistence?: {
    enabled: boolean;
    store: DurableDictionaryStore;
  };
  /**
   * Injectable history persistence (tests). When omitted, Tauri enables
   * durable app-data IO; browser / jsdom stay memory-only and disabled.
   */
  historyPersistence?: { enabled: boolean; store: HistoryStore };
  /**
   * Injectable settings persistence (tests). When omitted, Tauri enables
   * durable app-data IO; browser / jsdom stay memory-only and disabled.
   */
  settingsPersistence?: { enabled: boolean; store: DurableSettingsStore };
}

export function AppProvider({
  children,
  clock = Date.now,
  dictionaryPersistence,
  historyPersistence,
  settingsPersistence,
}: AppProviderProps) {
  const dictionaryPers = useMemo(
    () => dictionaryPersistence ?? createDefaultDictionaryStore(),
    [dictionaryPersistence],
  );
  const historyPers = useMemo(
    () => historyPersistence ?? createDefaultHistoryStore(),
    [historyPersistence],
  );
  const settingsPers = useMemo(
    () => settingsPersistence ?? createDefaultSettingsStore(),
    [settingsPersistence],
  );
  const [state, dispatch] = useReducer(
    appReducer,
    clock(),
    (now) => {
      const initial = createInitialState(now, {
        persistDictionary: dictionaryPers.enabled,
        persistHistory: historyPers.enabled,
        persistSettings: settingsPers.enabled,
      });
      if (!settingsPers.enabled) initial.settings.uiLanguage = readLanguageHint();
      return initial;
    },
  );
  const clipboard = useMemo(
    () => createClipboardAdapter(() => state.clipboardFailure),
    [state.clipboardFailure],
  );
  const dictation = useMemo(
    () => createMockDictationService({ dispatch, now: clock }),
    [clock],
  );
  const dictionary = useMemo(() => createDictionaryService(dispatch), []);
  const history = useMemo(() => createHistoryService(dispatch), []);
  const settings = useMemo(() => createSettingsService(dispatch), []);
  const setup = useMemo(() => createSetupService(dispatch), []);

  const settingsHydratedRef = useRef(!settingsPers.enabled);
  useT();
  const locale = getLocale();
  useEffect(() => {
    if (settingsPers.enabled) return;
    // Browser previews have no durable settings bus. Keep only the interface
    // preference coherent across preview roots; native uses settings:changed.
    const update = (event: StorageEvent) => {
      if (event.key === LOCALE_HINT_KEY) dispatch({ type: 'set-setting', key: 'uiLanguage', value: readLanguageHint() });
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [settingsPers.enabled]);
  useLayoutEffect(() => {
    if (settingsHydratedRef.current) setLanguage(state.settings.uiLanguage);
  }, [state.settings.uiLanguage]);
  useEffect(() => {
    if (!isTauri()) return;
    void invoke('app_menu_set_locale', { locale }).catch(() => {});
    void import('@tauri-apps/api/event').then(({ emit }) => emit('ui:locale', { locale })).catch(() => {});
  }, [locale]);
  const allowSettingsPersistRef = useRef(!settingsPers.enabled);
  const settingsPersistGenRef = useRef(0);
  /** Last successfully saved snapshot — used to roll back UI on save failure. */
  const lastSavedSettingsRef = useRef<SettingsFile | null>(null);
  /** Last value handed to save() (not yet necessarily on disk). */
  const lastRequestedSettingsRef = useRef<SettingsFile | null>(null);

  const historyHydratedRef = useRef(!historyPers.enabled);
  /** False after a corrupt-load so we never overwrite the broken file. */
  const allowHistoryPersistRef = useRef(!historyPers.enabled);
  const historyPersistGenRef = useRef(0);
  /** One active write plus the newest not-yet-started snapshot. */
  const historySaveRef = useRef<Promise<void> | null>(null);
  const pendingHistorySaveRef = useRef<(() => Promise<void>) | null>(null);

  const dictionaryHydratedRef = useRef(!dictionaryPers.enabled);
  const allowDictionaryPersistRef = useRef(!dictionaryPers.enabled);
  const dictionaryPersistGenRef = useRef(0);
  /** Last successfully saved words — roll back UI on save failure. */
  const lastSavedWordsRef = useRef<string[] | null>(null);
  /** Compare requested snapshots, not acknowledgments: A→B→A still saves A. */
  const lastRequestedWordsRef = useRef<string[] | null>(null);
  const dictionarySaveRef = useRef<Promise<void> | null>(null);
  const pendingDictionarySaveRef = useRef<(() => Promise<void>) | null>(null);

  const needsBootHydrate = settingsPers.enabled
    || historyPers.enabled
    || dictionaryPers.enabled;
  const [bootReady, setBootReady] = useState(!needsBootHydrate);
  const [durableRetention, setDurableRetention] = useState(initialSettings.transcriptRetention);
  const historyRetention = settingsPers.enabled ? durableRetention : state.settings.transcriptRetention;

  // Boot: load durable settings first, then dictionary + history (retention
  // hydrated settings). Corrupt settings → defaults + toast; never touch
  // history.json from the settings path. Mark bootReady after every path
  // settles so gated screens never flash fixture defaults / empty lists.
  useEffect(() => {
    let cancelled = false;
    // A changed persistence identity starts a new hydration owner. Never hand
    // the replacement store pre-hydration state or leave old pending writes.
    historyPersistGenRef.current += 1;
    historyHydratedRef.current = false;
    allowHistoryPersistRef.current = false;
    pendingHistorySaveRef.current = null;
    dictionaryPersistGenRef.current += 1;
    dictionaryHydratedRef.current = false;
    allowDictionaryPersistRef.current = false;
    pendingDictionarySaveRef.current = null;
    setBootReady(!needsBootHydrate);

    // BUS-42: a migrated (older-version) or backed-up corrupt settings.json
    // is rewritten as the current version during boot, so every later reader
    // (including other windows) sees a current file.
    const rewriteSettings = async (file: SettingsFile) => {
      try {
        await settingsPers.store.save(file.settings, file.onboardingComplete);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        dispatch({
          message: `Failed to save settings: ${message}`,
          type: 'set-settings-error',
        });
      }
    };

    void (async () => {
      let retention = initialSettings.transcriptRetention;
      // Settings unreadable and not backed up: retention is unknown, so an
      // older history.json must not be migrated (rewritten) yet. BUS-42.
      let settingsBlocked = false;
      // Settings were unreadable, backed up and reset: retention fell back to
      // the default, so history.json must be backed up before any prune.
      let settingsReset = false;

      if (settingsPers.enabled) {
        const result = await settingsPers.store.load();
        if (cancelled) return;
        if (result.ok) {
          setLanguage(result.file.settings.uiLanguage);
          dispatch({
            onboardingComplete: result.file.onboardingComplete,
            settings: result.file.settings,
            type: 'hydrate-settings',
          });
          lastSavedSettingsRef.current = result.file;
          lastRequestedSettingsRef.current = result.file;
          allowSettingsPersistRef.current = true;
          retention = result.file.settings.transcriptRetention;
          if (result.needsRewrite) {
            await rewriteSettings(result.file);
            if (cancelled) return;
          }
        } else {
          setLanguage(result.file.settings.uiLanguage);
          // Safe defaults already in state; surface error. Writing defaults
          // is allowed only once the unreadable file was backed up.
          allowSettingsPersistRef.current = !result.writeBlocked;
          settingsBlocked = result.writeBlocked;
          settingsReset = !result.writeBlocked;
          // Defaults, or the parsed values of a file this window may not
          // migrate (Settings window, BUS-42) so it shows the real values.
          dispatch({
            onboardingComplete: result.file.onboardingComplete,
            settings: result.file.settings,
            type: 'hydrate-settings',
          });
          lastSavedSettingsRef.current = result.file;
          lastRequestedSettingsRef.current = result.file;
          dispatch({
            message: result.error,
            type: 'set-settings-error',
          });
          if (!result.writeBlocked) {
            // Corrupt file already backed up: replace it with defaults now.
            await rewriteSettings(result.file);
            if (cancelled) return;
          }
        }
        setDurableRetention(retention);
        settingsHydratedRef.current = true;
        settingsPersistGenRef.current += 1;
      } else {
        settingsHydratedRef.current = true;
        allowSettingsPersistRef.current = false;
      }

      if (dictionaryPers.enabled) {
        // An issued write may still commit after retirement. Hydrate only
        // after it settles; discard unsent snapshots rather than flushing.
        if (dictionarySaveRef.current) await dictionarySaveRef.current;
        if (cancelled) return;
        const dictResult = await dictionaryPers.store.load();
        if (cancelled) return;
        if (dictResult.ok) {
          dispatch({ type: 'hydrate-words', words: dictResult.file.words });
          lastSavedWordsRef.current = dictResult.file.words;
          lastRequestedWordsRef.current = dictResult.file.words;
          allowDictionaryPersistRef.current = true;
        } else {
          // Safe empty already in state; surface error; still allow first
          // successful write so the user can recover without touching
          // settings.json / history.json.
          allowDictionaryPersistRef.current = !dictResult.writeBlocked;
          lastSavedWordsRef.current = dictResult.file.words;
          lastRequestedWordsRef.current = dictResult.file.words;
          dispatch({
            message: dictResult.error,
            type: 'set-dictionary-error',
          });
          if (!dictResult.writeBlocked) {
            // Unreadable file already backed up: replace it with a valid
            // empty file now so the error does not recur every launch.
            try {
              await dictionaryPers.store.save(dictResult.file.words);
            } catch {
              // Original is backed up; the next edit retries the write.
            }
            if (cancelled) return;
          }
        }
        dictionaryHydratedRef.current = true;
        dictionaryPersistGenRef.current += 1;
      } else {
        dictionaryHydratedRef.current = true;
        allowDictionaryPersistRef.current = false;
      }

      if (!historyPers.enabled) {
        historyHydratedRef.current = true;
        allowHistoryPersistRef.current = false;
        if (!cancelled) setBootReady(true);
        return;
      }

      // A prior owner may already have issued a native write. Wait for it,
      // even when replacing the store: loading first could read stale bytes
      // and later save them over that write. Do not retry or cancel it.
      if (historySaveRef.current) await historySaveRef.current;
      if (cancelled) return;
      const historyResult = await historyPers.store.load(retention, clock());
      if (cancelled) return;
      let historyBackupFailed = false;
      if (historyResult.ok && settingsReset && !settingsBlocked) {
        const outcome = historyPers.store.backup
          ? await historyPers.store.backup()
          : 'failed';
        if (cancelled) return;
        historyBackupFailed = outcome === 'failed';
      }
      if (historyResult.ok && (settingsBlocked || historyBackupFailed)) {
        // Any history version: show it, but never rewrite or prune it on
        // default retention while settings writes are blocked.
        dispatch({ records: historyResult.records, type: 'hydrate-records' });
        allowHistoryPersistRef.current = false;
        dispatch({
          message: settingsBlocked
            ? 'History is read-only until settings can be read. Your history file was left untouched.'
            : 'History is read-only because it couldn\'t be backed up after settings were reset. Your history file was left untouched.',
          sticky: true,
          type: 'set-history-error',
        });
      } else if (historyResult.ok) {
        dispatch({ records: historyResult.records, type: 'hydrate-records' });
        allowHistoryPersistRef.current = true;
      } else {
        // Unreadable / unknown-version history.json: never write over it
        // (the store already tried to back it up). BUS-42. Dictations made
        // before this load stay visible in memory but are never written.
        dispatch({ records: [], type: 'hydrate-records' });
        allowHistoryPersistRef.current = false;
        dispatch({
          message: historyResult.error,
          sticky: true,
          type: 'set-history-error',
        });
      }
      historyHydratedRef.current = true;
      historyPersistGenRef.current += 1;
      if (!cancelled) setBootReady(true);
    })();

    return () => {
      cancelled = true;
      historyPersistGenRef.current += 1;
      historyHydratedRef.current = false;
      allowHistoryPersistRef.current = false;
      pendingHistorySaveRef.current = null;
      dictionaryPersistGenRef.current += 1;
      dictionaryHydratedRef.current = false;
      allowDictionaryPersistRef.current = false;
      pendingDictionarySaveRef.current = null;
    };
    // Production persistence identity is stable; replacement rehydrates only
    // after any already-issued dictionary/history write settles.
  }, [clock, dictionaryPers, historyPers, settingsPers]);

  useSettingsSync({
    allowRef: allowSettingsPersistRef,
    current: { onboardingComplete: state.onboarding.complete, settings: state.settings },
    dispatch,
    enabled: settingsPers.enabled,
    onRetentionSaved: setDurableRetention,
    lastRequestedRef: lastRequestedSettingsRef,
    lastSavedRef: lastSavedSettingsRef,
    persistGenRef: settingsPersistGenRef,
  });

  useSettingsPersist({
    allowRef: allowSettingsPersistRef,
    dispatch,
    hydratedRef: settingsHydratedRef,
    lastRequestedRef: lastRequestedSettingsRef,
    lastSavedRef: lastSavedSettingsRef,
    onboardingComplete: state.onboarding.complete,
    onRetentionSaved: setDurableRetention,
    persistence: settingsPers,
    persistGenRef: settingsPersistGenRef,
    settings: state.settings,
  });

  // One active dictionary write plus the newest pending requested snapshot.
  // Returning to the last acknowledged words must not skip a required write.
  useEffect(() => {
    if (
      !dictionaryPers.enabled
      || !dictionaryHydratedRef.current
      || !allowDictionaryPersistRef.current
    ) {
      return;
    }
    const last = lastRequestedWordsRef.current;
    if (last && JSON.stringify(last) === JSON.stringify(state.words)) {
      return;
    }
    const snapshot = [...state.words];
    lastRequestedWordsRef.current = snapshot;
    const gen = dictionaryPersistGenRef.current;
    pendingDictionarySaveRef.current = async () => {
      if (gen !== dictionaryPersistGenRef.current) return;
      try {
        await dictionaryPers.store.save(snapshot);
        if (gen !== dictionaryPersistGenRef.current) return;
        lastSavedWordsRef.current = snapshot;
        if (lastRequestedWordsRef.current === snapshot) {
          dispatch({ message: null, type: 'set-dictionary-error' });
        }
      } catch (error: unknown) {
        // A newer requested snapshot owns the UI and will be written next.
        if (gen !== dictionaryPersistGenRef.current || lastRequestedWordsRef.current !== snapshot) return;
        const message = error instanceof Error ? error.message : String(error);
        const rollback = lastSavedWordsRef.current;
        if (rollback) {
          lastRequestedWordsRef.current = rollback;
          dispatch({ type: 'hydrate-words', words: rollback });
        }
        dispatch({
          message: `Failed to save dictionary: ${message}`,
          type: 'set-dictionary-error',
        });
      }
    };
    if (dictionarySaveRef.current) return;
    // Assign ownership before custom stores can resolve or throw synchronously.
    dictionarySaveRef.current = Promise.resolve().then(async () => {
      try {
        while (pendingDictionarySaveRef.current) {
          const save = pendingDictionarySaveRef.current;
          pendingDictionarySaveRef.current = null;
          await save();
        }
      } finally {
        dictionarySaveRef.current = null;
      }
    });
  }, [dictionaryPers, state.words]);

  // Serialize at the provider boundary, including injected stores. Keep only
  // the newest pending snapshot; a native write already sent cannot be cancelled
  // or safely raced by a retry.
  useEffect(() => {
    if (
      !historyPers.enabled
      || !historyHydratedRef.current
      || !allowHistoryPersistRef.current
    ) {
      return;
    }
    const gen = historyPersistGenRef.current;
    pendingHistorySaveRef.current = async () => {
      if (gen !== historyPersistGenRef.current) return;
      try {
        await historyPers.store.save(
          state.records,
          historyRetention,
          clock(),
        );
        if (gen !== historyPersistGenRef.current || pendingHistorySaveRef.current) return;
        dispatch({ message: null, type: 'set-history-error' });
      } catch (error: unknown) {
        if (gen !== historyPersistGenRef.current || pendingHistorySaveRef.current) return;
        const message = error instanceof Error ? error.message : String(error);
        dispatch({
          message: `Failed to save history: ${message}`,
          type: 'set-history-error',
        });
      }
    };
    if (historySaveRef.current) return;
    // Start in a microtask so even a synchronously throwing custom save cannot
    // finish the drain before its ownership promise has been assigned.
    historySaveRef.current = Promise.resolve().then(async () => {
      try {
        while (pendingHistorySaveRef.current) {
          const save = pendingHistorySaveRef.current;
          pendingHistorySaveRef.current = null;
          await save();
        }
      } finally {
        historySaveRef.current = null;
      }
    });
  }, [
    clock,
    historyPers,
    historyRetention,
    state.records,
  ]);

  const value = {
    bootReady,
    clipboard,
    dictation,
    dictionary,
    dictionaryDurable: dictionaryPers.enabled,
    dispatch,
    history,
    historyDurable: historyPers.enabled,
    now: clock,
    settings,
    settingsDurable: settingsPers.enabled,
    setup,
    state,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
