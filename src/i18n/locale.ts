export const supportedLocales = ['en', 'fr', 'es'] as const;
export type UiLocale = typeof supportedLocales[number];
export const languageNames: Record<UiLocale, string> = { en: 'English', fr: 'Français', es: 'Español' };
export const LOCALE_HINT_KEY = 'voxloom.ui-language.v1';

export function validLanguage(value: unknown): string {
  if (value === 'system') return value;
  if (typeof value !== 'string' || value.length > 100) return 'system';
  try { return Intl.getCanonicalLocales(value).length === 1 ? value : 'system'; }
  catch { return 'system'; }
}

export function systemLanguages(): readonly string[] {
  return typeof navigator === 'undefined' ? ['en-US'] : navigator.languages?.length ? navigator.languages : [navigator.language];
}

export function resolveLocale(choice: string, languages: readonly string[] = systemLanguages()): UiLocale {
  for (const language of choice === 'system' ? languages : [choice]) {
    const base = language.toLowerCase().split('-')[0];
    if (supportedLocales.includes(base as UiLocale)) return base as UiLocale;
  }
  return 'en';
}

export function readLanguageHint(): string {
  try { return validLanguage(localStorage.getItem(LOCALE_HINT_KEY) ?? 'system'); }
  catch { return 'system'; }
}

let choice = readLanguageHint();
let locale = resolveLocale(choice);
const listeners = new Set<() => void>();
export const getLocale = () => locale;
export const getLanguageChoice = () => choice;
/** Listen-only HUD metadata must never overwrite the saved System preference. */
export function setResolvedLocale(value: unknown) {
  if (!supportedLocales.includes(value as UiLocale)) return;
  if (locale === value) return;
  locale = value as UiLocale;
  updateDocument();
  listeners.forEach(listener => listener());
}
export const subscribeLocale = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function formattingLocale(): string {
  return systemLanguages().find(language => language.toLowerCase().split('-')[0] === locale) ?? (locale === 'en' ? 'en-US' : locale);
}

function updateDocument() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.documentElement.dir = 'ltr';
}

/** Settings is authoritative; storage is only a validated first-paint hint. */
export function setLanguage(value: string, cache = true) {
  choice = validLanguage(value);
  const next = resolveLocale(choice);
  if (cache) { try { localStorage.setItem(LOCALE_HINT_KEY, choice); } catch { /* Storage may be disabled. */ } }
  updateDocument();
  if (locale === next) return;
  locale = next;
  updateDocument();
  listeners.forEach(listener => listener());
}

if (typeof window !== 'undefined') {
  // OS preference changes refresh presentation only, never the saved hint.
  window.addEventListener('languagechange', () => setLanguage(choice, false));
  // The authoritative settings event also reaches renderers; this is a hint for
  // idle secondary roots (including the listen-only HUD), not a store write.
  window.addEventListener('storage', event => {
    if (event.key === LOCALE_HINT_KEY) setLanguage(readLanguageHint(), false);
  });
}
updateDocument();
