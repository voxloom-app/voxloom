import { useSyncExternalStore } from 'react';
import { getLocale, subscribeLocale } from './locale';
import { fr } from './locales/fr';
import { es } from './locales/es';

export type Message = keyof typeof fr;
// Legacy controllers retain canonical English messages for compatibility. Only
// this presentation boundary interprets their known interpolation frames. Opaque
// values (user spellings, model ids, native diagnostics) are never translated.
const frames = Object.keys(fr).filter(key => key.includes('{') && key.replace(/\{\w+\}/g, '').replace(/[^a-z]/gi, '').length >= 6)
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
  const catalog = getLocale() === 'fr' ? fr : getLocale() === 'es' ? es : null;
  const key = source.trim();
  let translated: string | undefined = catalog && Object.hasOwn(catalog, key) ? catalog[key as Message] : undefined;
  if (catalog && translated === undefined && Object.keys(values).length === 0) {
    for (const frame of frames) {
      const match = frame.pattern.exec(key);
      if (!match) continue;
      const captures = Object.fromEntries(frame.names.map((name, index) => {
        const raw = match[index + 1];
        // These slots contain canonical UI submessages, never user text.
        return [name, ['reason', 'default', 'mode', 'state', 'hint'].includes(name) && raw !== key ? t(raw) : raw];
      }));
      translated = catalog[frame.key as Message].replace(/\{(\w+)\}/g, (token, name: string) => captures[name] ?? token);
      break;
    }
  }
  const message = translated === undefined ? source : source.replace(key, () => translated);
  return message.replace(/\{(\w+)\}/g, (token, name: string) => Object.hasOwn(values, name) ? String(values[name] ?? token) : token);
}
export function useT() {
  useSyncExternalStore(subscribeLocale, getLocale, getLocale);
  return t;
}

/** Unknown native prose remains verbatim, visibly identified as a diagnostic. */
export function uiError(source: string): string {
  const message = t(source);
  return getLocale() === 'en' || message !== source ? message : t('Technical detail: {detail}', { detail: source });
}
