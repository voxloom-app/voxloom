import { t, useT } from '../i18n';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Banner } from '../components/Banner';
import { Toast } from '../components/Toast';
import { isCleanupActive } from '../domain/cleanup';
import type { Screen } from '../domain/types';
import { Dictionary } from '../features/dictionary/Dictionary';
import { History } from '../features/history/History';
import { Home } from '../features/home/Home';
import { stagePhase } from '../features/home/stagePhase';
import { clearGuidedProgress, Onboarding } from '../features/onboarding/Onboarding';
import { Settings } from '../features/settings/Settings';
import { isTauriEnv } from '../services/capture/captureService';
import { listenOnboardingOpen, listenSettingsOpen, subscribe } from '../services/settingsWindow';
import { disarmCleanupPrewarm, prewarmCleanup } from '../services/cleanup/prewarm';
import { useCleanupPrewarm } from '../services/stt/useCleanupPrewarm';
import { useDogfoodCapture } from '../services/stt/useDogfoodCapture';
import { ResetSessionDialog, ShortcutsDialog } from './AppDialogs';
import { useApp } from './AppContext';
import { BootHydratePlaceholder } from './shell/BootHydratePlaceholder';
import { RailTools } from './shell/RailTools';
import { Recall, type RecallHandle } from './shell/Recall';
import { Sidebar } from './shell/Sidebar';
import { hasOpenModal, subscribeModal } from './modalState';
import { useAppKeys } from './useAppKeys';
import { useDevSession } from './useDevSession';
import { toGestureDogfoodBridge, useShortcutGestures } from './useShortcutGestures';
import { useTextSize, useTheme } from './useTheme';
import { useToastMessages } from './useToastMessages';

export function App() {
  useT();
  const { bootReady, clipboard, dictation, dispatch, now, setup, state } = useApp();
  const [onboardingOpen, setOnboardingOpen] = useState(!state.onboarding.complete);
  const [setupRun, setSetupRun] = useState(0);
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const modalOpener = useRef<HTMLElement | null>(null);
  const shortcutStatusVisible = useRef(false);
  const noteShortcutStatusVisibility = useCallback((visible: boolean) => { shortcutStatusVisible.current = visible; }, []);
  useTheme(state.settings.appearance);
  useTextSize(state.settings.textSize);
  const settingsPageShown = bootReady && !onboardingOpen && state.screen === 'settings';
  const { toast, toastTone, announce, announceError } = useToastMessages([
    state.historyError, state.settingsError, state.dictionaryError,
  ], settingsPageShown);

  // Shared dogfood path: Home Start + global gesture (BUS-14).
  // Gesture start snapshots while the other app is still frontmost.
  const dogfood = useDogfoodCapture({
    clipboard,
    // BUS-16: only cleanupOptIn gates cleanup; legacy cleanupEnabled is ignored.
    cleanupActive: isCleanupActive(state.settings),
    cleanupModelId: state.settings.cleanupModelId,
    dictionary: state.words,
    modelId: state.settings.transcriptionModel,
    now,
    onHistoryRecord: (record) => dispatch({ record, type: 'append-record' }),
    onToast: announce,
    preferredDeviceId: state.settings.microphone,
    style: state.settings.style,
  });

  // Native: warm the cleanup model at launch and on switch-on (BUS-16 3c-2c),
  // and disarm that prewarm on switch-off (BUS-121).
  useCleanupPrewarm({
    active: isCleanupActive(state.settings),
    disarm: isTauriEnv() ? disarmCleanupPrewarm : undefined,
    modelId: state.settings.cleanupModelId,
    prewarm: isTauriEnv() ? prewarmCleanup : undefined,
    ready: bootReady,
  });

  // Close onboarding when durable settings hydrate with complete=true.
  useEffect(() => {
    if (state.onboarding.complete) setOnboardingOpen(false);
  }, [state.onboarding.complete]);

  const onShortcutRevert = useCallback(
    (shortcut: string) => dispatch({ key: 'shortcut', type: 'set-setting', value: shortcut }),
    [dispatch],
  );

  useShortcutGestures({
    bootReady,
    dictation,
    dogfood: toGestureDogfoodBridge(dogfood),
    now,
    onboardingOpen,
    onShortcutError: announceError,
    onShortcutRevert,
    setup,
    shortcutOpen,
    shortcutStatusVisible: () => shortcutStatusVisible.current,
    state,
  });

  const native = isTauriEnv();
  const recall = useRef<RecallHandle>(null);
  const main = useRef<HTMLElement>(null);
  const [pageLanding, setPageLanding] = useState(0);
  const [updateLanding, setUpdateLanding] = useState(0);
  const navigate = useCallback((screen: Screen) => dispatch({ screen, type: 'set-screen' }), [dispatch]);
  useEffect(() => {
    let pending: 'settings' | 'updates' | undefined;
    const openWhenUnblocked = () => {
      if (!pending || hasOpenModal()) return;
      const updates = pending === 'updates';
      pending = undefined;
      recall.current?.blur();
      if (updates) {
        setUpdateLanding(n => n + 1);
        dispatch({ type: 'set-screen', screen: 'settings', settingsTab: 'updates' });
      } else navigate('settings');
    };
    const unwatchModal = subscribeModal(openWhenUnblocked);
    const unlisten = subscribe(() => listenSettingsOpen(updates => {
      pending = updates ? 'updates' : 'settings';
      openWhenUnblocked();
    }));
    return () => { unlisten(); unwatchModal(); };
  }, [dispatch, navigate]);

  const openHelp = useCallback((opener: HTMLElement) => {
    modalOpener.current = opener;
    setShortcutOpen(true);
  }, []);

  // Recall (ui-iter-11): ⌘K or / from any screen picks up any thread you've said.
  const openRecall = useCallback(() => recall.current?.open(), []);
  const navigateFromRecall = useCallback((screen: Screen) => {
    navigate(screen);
    setPageLanding((landing) => landing + 1);
  }, [navigate]);
  useLayoutEffect(() => {
    if (pageLanding) main.current?.focus({ preventScroll: true });
  }, [pageLanding]);
  const copyText = useCallback((text: string) => {
    clipboard.copy(text).then(() => announce('Copied to clipboard'), () => announce('Copy failed'));
  }, [announce, clipboard]);
  const [recalledId, setRecalledId] = useState<string | null>(null);
  const showRecalled = useCallback((id: string) => {
    setRecalledId(id);
    navigate('history');
  }, [navigate]);
  const clearRecalled = useCallback(() => setRecalledId(null), []);
  useAppKeys({ blocked: onboardingOpen || shortcutOpen, onHelp: openHelp, onNavigate: navigate, onRecall: openRecall });

  // A dev session reset is a first run: the guided tutorial starts over too.
  const dev = useDevSession(
    () => { clearGuidedProgress(); setSetupRun((run) => run + 1); setOnboardingOpen(true); },
    () => { modalOpener.current = null; },
  );

  // Reopening setup starts the guided tutorial over (fresh instance and saved
  // progress); the Resume setup banner keeps unfinished progress instead.
  const openSetup = useCallback((opener: HTMLElement | null) => {
    modalOpener.current = opener;
    setup.reopen();
    clearGuidedProgress();
    setSetupRun((run) => run + 1);
    setOnboardingOpen(true);
  }, [setup]);
  // "Set up shortcuts…" in the Settings window opens onboarding here.
  useEffect(() => subscribe(() => listenOnboardingOpen(() => openSetup(null))), [openSetup]);

  // Completion is unknown until durable settings hydrate: a finished user must
  // not see "Setup incomplete" flash first.
  // The warp rail follows the same phase as the Home stage, on every screen.
  const phase = stagePhase(dogfood.phase, dogfood.captureState.kind === 'active', state.dictation);
  const status = dogfood.phase === 'starting' ? 'Starting…'
    : dogfood.phase === 'recording' ? 'Listening'
    : dogfood.phase === 'transcribing' ? 'Transcribing'
    : dogfood.phase === 'cleaning' ? 'Cleaning up'
    : phase === 'listening' || phase === 'speaking' ? 'Listening'
    : phase === 'processing' ? 'Transcribing'
    : !bootReady ? 'Loading…' : state.onboarding.complete ? 'Ready' : 'Setup incomplete';
  const gated = (title: string, screen: ReactNode) =>
    bootReady ? screen : <BootHydratePlaceholder title={title} />;

  // Guided setup is the window itself (BUS-216): the shell stays mounted, so
  // Home keeps its state and the opener gets focus back, but is not shown.
  return <>
    <div className="app" hidden={onboardingOpen} id="app-shell">
      {/* No toolbar (ui-iter-27): the rail carries Recall and Settings, pages start at the top. */}
      <Sidebar
        capture={{ dogfood, isNative: native, onCopy: copyText }}
        onNavigate={navigate}
        onReset={dev.requestReset}
        phase={phase}
        screen={state.screen}
        search={(
          <Recall
            now={now}
            onCopy={copyText}
            onNavigate={navigateFromRecall}
            onShow={showRecalled}
            records={state.records}
            ref={recall}
          />
        )}
        shortcut={state.settings.shortcut}
        status={status}
        tools={(
          <RailTools
            onHelp={openHelp}
            onSettings={() => navigate('settings')}
            settingsOpen={state.screen === 'settings'}
          />
        )}
      />
      <main className="main" ref={main} tabIndex={-1}>
        {bootReady && state.screen === 'home' && !onboardingOpen && !state.onboarding.complete && <div className="banner banner--info"><span className="banner__text">{t('Setup is incomplete. Connect access and try both ways to dictate.')}</span><button className="btn ghost" onClick={(event) => { modalOpener.current = event.currentTarget; setOnboardingOpen(true); }} type="button">{t('Resume setup')}</button></div>}
        {state.screen === 'home' && <Home dogfood={dogfood} onToast={announce} />}
        {state.screen === 'history' && gated('History', <History onDeleted={dogfood.clearTranscript} onRecalled={clearRecalled} onToast={announce} recalledId={recalledId} />)}
        {state.screen === 'dictionary' && gated('Dictionary', <Dictionary />)}
        {state.screen === 'settings' && gated('Settings', <>
          {state.settingsError && <Banner tone="error">{state.settingsError}</Banner>}
          <Settings key={updateLanding} focusOnOpen={state.settingsTab === 'updates' ? 'updates' : true}
            initialTab={state.settingsTab === 'updates' ? 'transcripts' : state.settingsTab}
            onSetup={openSetup} onShortcutStatusVisible={noteShortcutStatusVisibility} />
        </>)}
      </main>
    </div>
    {onboardingOpen && <Onboarding key={setupRun} onClose={() => setOnboardingOpen(false)}
      opener={modalOpener.current} />}
    {shortcutOpen && <ShortcutsDialog onClose={() => setShortcutOpen(false)}
      opener={modalOpener.current} shortcut={state.settings.shortcut} />}
    {dev.resetPromptOpen && <ResetSessionDialog onClose={dev.closeResetPrompt}
      onReset={dev.performReset} opener={modalOpener.current} />}
    <Toast message={toast} tone={toastTone} />
  </>;
}
