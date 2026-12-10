import { useSyncExternalStore } from 'react';
import { getLocale, subscribeLocale, type UiLocale } from './locale';
import { fr } from './locales/fr';
import { es } from './locales/es';
import { de } from './locales/de';
import { it } from './locales/it';
import { ptBR } from './locales/pt-BR';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { zhHans } from './locales/zh-Hans';
import { zhHant } from './locales/zh-Hant';
import { pl } from './locales/pl';
import { nl } from './locales/nl';
import { uk } from './locales/uk';
import { ru } from './locales/ru';
import { id } from './locales/id';
import { hi } from './locales/hi';
import { bn } from './locales/bn';
import { paGuru } from './locales/pa-Guru';
import { ar } from './locales/ar';
import { ur } from './locales/ur';
import { paArab } from './locales/pa-Arab';
import { shortcutsFr } from './locales/shortcuts';
import { keyVocabulary } from './keyVocabulary';
import { shortcutFeature, shortcutKeyLabel, shortcutKeySlot } from './shortcutVocabulary';

export type Message = keyof typeof fr;
const catalogs: Record<UiLocale, Record<Message, string> | null> = { en: null, fr, es, de, it, 'pt-BR': ptBR, ja, ko, 'zh-Hans': zhHans, 'zh-Hant': zhHant, pl, nl, uk, ru, id, hi, bn, 'pa-Guru': paGuru, ar, ur, 'pa-Arab': paArab };
// These captures in shortcutCopy are produced by comboLabel/shortcutName,
// displayKey and the fixed modifier/key lists. Do not apply by slot name in
// other catalogs: e.g. path details and dictionary words are opaque data.
const shortcutKeySlots = new Set(['keys', 'kept', 'previous', 'key', 'other', 'mods', 'named']);
// Legacy controllers retain canonical English messages for compatibility. Only
// this presentation boundary interprets their known interpolation frames. Opaque
// values (user spellings, model ids, native diagnostics) are never translated.
const frames = Object.keys(fr).filter(key => key.includes('{') && (Object.hasOwn(shortcutsFr, key) || key.replace(/\{\w+\}/g, '').replace(/[^a-z]/gi, '').length >= 6))
  .sort((a, b) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length)
  .map(key => {
    const names: string[] = [];
    const parts = key.split(/(\{\w+\})/g).map(part => {
      if (/^\{\w+\}$/.test(part)) { names.push(part.slice(1, -1)); return '([\\s\\S]*?)'; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    });
    return { key, names, pattern: new RegExp(`^${parts.join('')}$`) };
  });
/** English source messages are stable keys, so English wording is unchanged. */
export function t(source: string, values: Record<string, string | number> = {}): string {
  const catalog = catalogs[getLocale()];
  // Isolate display values once; never modify stored/transmitted opaque data.
  const isolate = (value: string, ltr = false) => ['ar', 'ur', 'pa-Arab'].includes(getLocale()) ? `${ltr ? '\u2066' : '\u2068'}${value}\u2069` : value;
  const key = source.trim();
  let translated: string | undefined = catalog && Object.hasOwn(catalog, key) ? catalog[key as Message] : undefined;
  if (catalog && translated === undefined && Object.keys(values).length === 0) {
    for (const frame of frames) {
      const match = frame.pattern.exec(key);
      if (!match) continue;
      const captures = Object.fromEntries(frame.names.map((name, index) => {
        const raw = match[index + 1];
        if (frame.key === 'macOS uses {keys} for {feature}. Choose another.' && name === 'feature') {
          return [name, shortcutFeature(raw, getLocale())];
        }
        if (Object.hasOwn(shortcutsFr, frame.key) && shortcutKeySlots.has(name)) {
          return [name, shortcutKeySlot(raw, getLocale(), frame.key, name, t) ?? keyVocabulary(raw, t)];
        }
        // These slots contain canonical UI submessages, never user text.
        return [name, ['reason', 'default', 'mode', 'state', 'hint'].includes(name) && raw !== key ? t(raw) : raw];
      }));
      translated = catalog[frame.key as Message].replace(/\{(\w+)\}/g, (token, name: string) => Object.hasOwn(captures, name)
        ? isolate(captures[name], Object.hasOwn(shortcutsFr, frame.key) && shortcutKeySlots.has(name)) : token);
      break;
    }
  }
  const message = translated === undefined ? source : source.replace(key, () => translated);
  // The recorder's exact preview frame is a physical key sequence, not an
  // arbitrary p0 slot. Other explicit interpolation values remain auto-isolated.
  return message.replace(/\{(\w+)\}/g, (token, name: string) => Object.hasOwn(values, name)
    ? isolate(String(values[name] ?? token), key === '{p0} …' && name === 'p0') : token);
}
export function useT() {
  useSyncExternalStore(subscribeLocale, getLocale, getLocale);
  return t;
}

/** Presentation for a label produced by spokenLoneKey, not stored key identity. */
export function shortcutLabel(source: string): string {
  return shortcutKeyLabel(source, getLocale()) ?? t(source);
}

/** Unknown native prose remains verbatim, visibly identified as a diagnostic. */
export function uiError(source: string): string {
  const message = t(source);
  return getLocale() === 'en' || message !== source ? message : t('Technical detail: {detail}', { detail: source });
}
