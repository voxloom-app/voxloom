import { spokenCombo } from '../../components/KeyCombo';
import { isCleanupActive } from '../../domain/cleanup';
import type { Settings } from '../../domain/types';
import { t } from '../../i18n';
import { SYSTEM_DEFAULT_DEVICE_ID } from '../../services/capture/types';
import { resolveTranscriptionModelId } from '../../services/stt/resolveModelId';
import type { SettingsTab } from './SettingsTabs';

export interface PathStop {
  id: SettingsTab;
  label: string;
  value: string;
  detail: string;
  /** Starts with the visible label (WCAG 2.5.3). */
  name: string;
}
const styleNames = { casual: 'Casual', formal: 'Formal', 'very-casual': 'Very Casual' };
const looks = { dark: 'Dark', light: 'Light', system: 'System' };
const sizes = { default: 'Default text', large: 'Large text', small: 'Small text' };
const kept = { '30-days': 'Kept 30 days', forever: 'Kept until deleted', off: 'Not kept' };

/** Model identity, not its English display label, determines the language badge. */
export function speechModel(raw: string): { name: string; language: string | null } {
  const id = resolveTranscriptionModelId(raw);
  const names: Record<string, string> = {
    'whisper-tiny.en': 'Whisper Tiny', 'whisper-base.en': 'Whisper Base',
    'whisper-large-v3-turbo': 'Whisper Large v3 Turbo',
    'parakeet-tdt-0.6b-v2': 'Parakeet v2', 'parakeet-tdt-0.6b-v3': 'Parakeet v3',
  };
  return { name: names[id] ?? id, language: names[id] ? t(id === 'parakeet-tdt-0.6b-v3' ? 'Multilingual' : 'English') : null };
}
export function modelLabel(id: string, fallback: string): string {
  const model = speechModel(id);
  return model.language ? `${model.name} (${model.language})` : fallback;
}

export function voicePathStops(settings: Settings, shortcutActive: boolean, mac?: boolean): PathStop[] {
  const cleanupOn = isCleanupActive(settings);
  const style = t(styleNames[settings.style] ?? 'Formal');
  const speech = speechModel(settings.transcriptionModel);
  const mic = t(settings.microphone === SYSTEM_DEFAULT_DEVICE_ID ? 'System default' : 'Chosen microphone');
  const retentionKey = kept[settings.transcriptRetention] ?? 'Kept 30 days';
  const transcripts = t(retentionKey);
  const speechDetail = speech.language ? t('{language} · local', { language: speech.language }) : t('Local');
  const cleanupDetail = t(cleanupOn ? '{style} style' : '{style} when on', { style });
  const transcriptKey = settings.transcriptRetention === 'off' ? 'Last one stays on Home' : 'On this Mac';
  const transcriptDetail = t(transcriptKey);
  const shortcutDetail = t(shortcutActive ? 'Hold to dictate' : 'Not active');
  const keys = settings.shortcut ? spokenCombo(settings.shortcut, mac) : t('none');
  // English retains its original wording. Translations are complete messages;
  // lower-case source keys never transform a translated value into grammar.
  return [
    { detail: shortcutDetail, id: 'shortcut', label: t('Shortcut'), name: t('Shortcut: {keys}. {detail}', { keys, detail: shortcutDetail }), value: settings.shortcut || t('None') },
    { detail: t('Input device'), id: 'microphone', label: t('Microphone'), name: t('Microphone: {mic}', { mic }), value: mic },
    { detail: speechDetail, id: 'speech', label: t('Speech'), name: t('Speech: {model}, {detail}', { model: speech.name, detail: speechDetail }), value: speech.name },
    { detail: cleanupDetail, id: 'cleanup', label: t('Cleanup'), name: t('Cleanup: {state}, {detail}', { state: t(cleanupOn ? 'on' : 'off'), detail: cleanupDetail }), value: t(cleanupOn ? 'On' : 'Off') },
    { detail: transcriptDetail, id: 'transcripts', label: t('Transcripts'), name: t('Transcripts: {retention}, {detail}', { retention: t(retentionKey.toLowerCase()), detail: t(transcriptKey.toLowerCase()) }), value: transcripts },
  ];
}
export function appearanceStop(settings: Settings): PathStop {
  const look = t(looks[settings.appearance] ?? 'System');
  const sizeKey = sizes[settings.textSize] ?? 'Default text';
  const spokenKey = settings.appearance === 'system' ? 'follow system' : settings.appearance;
  return { detail: t(sizeKey), id: 'appearance', label: t('Appearance'),
    name: t('Appearance: {look}, {size}', { look: t(spokenKey), size: t(sizeKey.toLowerCase()) }), value: look };
}
