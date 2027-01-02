import { t, useT } from '../../i18n';
import { number } from '../../i18n/format';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { AppearanceTab } from './AppearanceTab';
import { CleanupPane, MicrophonePane, ShortcutPane, SpeechPane } from './CapturePanes';
import { PrivacyTab } from './PrivacyTab';
import { PATH_LENGTH, settingsPanes, type SettingsTab } from './SettingsTabs';
import { VoicePath } from './VoicePath';

interface SettingsProps {
  onSetup: (opener: HTMLElement) => void;
  initialTab?: SettingsTab;
  focusOnOpen?: boolean | 'updates';
  onShortcutStatusVisible?: (visible: boolean) => void;
  /** In the native Settings window: name the window after the open pane. */
  onTabTitle?: (title: string) => void;
  /** Standalone Settings cannot guarantee a main-window History owner. */
  transcriptRetentionEditable?: boolean;
}

/**
 * Settings, laid out as the Console Settings window. The header is the voice
 * path (ui-iter-04), and since ui-iter-13 it is also the navigation: each stop
 * a dictation passes opens its own pane, so Settings reads in the order your
 * words travel, from the key you hold to the transcript that stays.
 */
export function Settings({ onSetup, initialTab = 'shortcut', focusOnOpen, onShortcutStatusVisible, onTabTitle, transcriptRetentionEditable = true }: SettingsProps) {
  useT();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const section = useRef<HTMLElement>(null);
  const index = settingsPanes.findIndex((pane) => pane.value === tab);
  const { intro, title: titleKey } = settingsPanes[index];
  const title = t(titleKey);
  const onPath = index < PATH_LENGTH;
  useLayoutEffect(() => {
    onShortcutStatusVisible?.(tab === 'shortcut');
    return () => onShortcutStatusVisible?.(false);
  }, [onShortcutStatusVisible, tab]);
  useEffect(() => { onTabTitle?.(title); }, [title, onTabTitle]);
  useEffect(() => {
    // Only an explicit menu check should scroll to its result. Keep the
    // normal selected-tab focus when the updater isn't available.
    if (focusOnOpen === 'updates') {
      const heading = section.current?.querySelector<HTMLElement>('.update-settings > h3');
      if (heading) {
        heading.focus({ preventScroll: true });
        heading.scrollIntoView({ block: 'start' });
        return;
      }
    }
    if (focusOnOpen) section.current?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [focusOnOpen]);

  return (
    <section aria-labelledby="settings-title" className="settings-window" ref={section}>
      <header className="settings-window__bar stage">
        <div className="settings-window__head">
          <h1 id="settings-title">{t('Settings')}</h1>
          <p>{t('Every dictation follows this path. Pick a stop to change it.')}</p>
        </div>
        <VoicePath onSelect={setTab} tab={tab} />
      </header>
      <div
        aria-labelledby={`settings-tab-${tab}`}
        className="settings-panel"
        data-pane={tab}
        id={`settings-panel-${tab}`}
        role="tabpanel"
        style={{ '--stop': index } as CSSProperties}
        tabIndex={0}
      >
        <div className="settings-pane__head" key={tab}>
          <p className="settings-pane__where"><i aria-hidden="true" />{onPath ? t('Stop {p0} of {p1}', { p0: number(index + 1), p1: number(PATH_LENGTH) }) : t('Off the path')}</p>
          <h2>{title}</h2>
          <p className="settings-pane__intro">{t(intro)}</p>
        </div>
        {tab === 'shortcut' && <ShortcutPane onSetup={onSetup} />}
        {tab === 'microphone' && <MicrophonePane />}
        {tab === 'speech' && <SpeechPane />}
        {tab === 'cleanup' && <CleanupPane />}
        {tab === 'transcripts' && <PrivacyTab transcriptRetentionEditable={transcriptRetentionEditable} />}
        {tab === 'appearance' && <AppearanceTab />}
      </div>
    </section>
  );
}
