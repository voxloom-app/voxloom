// Browser-only, synthetic delivery boundaries; no native invocation or clipboard.
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider, useApp } from '../../src/app/AppContext';
import { Toast } from '../../src/components/Toast';
import { HomeHero } from '../../src/features/home/HomeHero';
import { copyFallback, failOutcome } from '../../src/services/delivery/fallback';
import type { DeliveryPlatformAdapter } from '../../src/services/delivery/types';
import { setActiveShortcut } from '../../src/services/shortcut/activeShortcut';
import type { UseDogfoodCaptureResult } from '../../src/services/stt/useDogfoodCapture';
import '../../src/styles/index.css';

const params = new URLSearchParams(location.search);
const shortcut = params.get('shortcut') ?? 'AltRight';
const unavailable = async (): Promise<never> => { throw new Error('Unexpected synthetic delivery operation'); };
const platform: DeliveryPlatformAdapter = {
  clipboardWrite: async () => {},
  clipboardRead: async () => ({ ok: true, text: 'Synthetic newer copy' }),
  clipboardRestore: unavailable, insertText: unavailable, snapshotTarget: unavailable, validateTarget: unavailable,
};
const outcome = params.get('conflict') === '1'
  ? await copyFallback(platform, 'Synthetic transcript', 'Synthetic conflict')
  : failOutcome('Synthetic transcript', 'insert failed: AXError -25200');
const dogfood: UseDogfoodCaptureResult = {
  cancel: () => {}, captureState: { kind: 'idle' }, intendedTarget: null,
  hudResult: null, message: outcome.message, origin: null, phase: 'error',
  scopeReady: false, hudReady: false, start: async () => {}, stop: async () => {}, transcript: null,
};
function Preview() {
  const { state, settings } = useApp();
  useEffect(() => {
    settings.update({ key: 'shortcut', value: shortcut });
    setActiveShortcut(shortcut);
  }, [settings]);
  if (state.settings.shortcut !== shortcut) return null;
  // The production app/main/home/stage wrappers preserve the actual minimum
  // Home content width, including the rail column. No component styles change.
  return <><div className="app" id="app-shell"><aside aria-hidden="true" />
    <main className="main"><div className="home"><div className="stage" data-phase="error">
      <HomeHero capture={{ dogfood, isNative: false, onCopy: () => {} }} />
    </div></div></main></div>{params.get('toast') !== '0' && <Toast message={outcome.message} />}</>;
}
createRoot(document.getElementById('root')!).render(<AppProvider><Preview /></AppProvider>);
