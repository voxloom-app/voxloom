export const supportedLocales = ['en', 'fr', 'es', 'de', 'it', 'pt-BR'] as const;
export type UiLocale = typeof supportedLocales[number];
export const languageNames: Record<UiLocale, string> = {
  en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', it: 'Italiano', 'pt-BR': 'Português (Brasil)',
};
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

function canonicalLocale(language: string): string | undefined {
  try { return Intl.getCanonicalLocales(language)[0]; }
  catch { return undefined; }
}

export function resolveLocale(choice: string, languages: readonly string[] = systemLanguages()): UiLocale {
  for (const language of choice === 'system' ? languages : [choice]) {
    const canonical = canonicalLocale(language);
    if (!canonical) continue;
    // Match the whole tag before falling back so a future exact regional
    // catalog is never silently collapsed to today's language fallback.
    const exact = supportedLocales.find(locale => locale === canonical);
    if (exact) return exact;
    const base = canonical.split('-')[0];
    if (supportedLocales.includes(base as UiLocale)) return base as UiLocale;
    // Brazilian Portuguese is the available fallback for pt and other pt
    // variants. Resolution never rewrites the original saved preference.
    if (base === 'pt') return 'pt-BR';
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
  // A regional catalog must not borrow another region's formatting (pt-PT
  // must not format pt-BR). Language-only catalogs retain the system region.
  return systemLanguages().map(canonicalLocale).find(language => language && (
    locale.includes('-') ? language === locale || language.startsWith(`${locale}-`) : language.split('-')[0] === locale
  )) ?? (locale === 'en' ? 'en-US' : locale);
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
