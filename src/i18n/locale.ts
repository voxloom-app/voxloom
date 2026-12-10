export const supportedLocales = ['en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab'] as const;
export type UiLocale = typeof supportedLocales[number];
export const languageNames: Record<UiLocale, string> = {
  en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch', it: 'Italiano', 'pt-BR': 'Português (Brasil)',
  ja: '日本語', ko: '한국어', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文',
  pl: 'Polski', nl: 'Nederlands', uk: 'Українська', ru: 'Русский',
  id: 'Bahasa Indonesia', hi: 'हिन्दी', bn: 'বাংলা', 'pa-Guru': 'ਪੰਜਾਬੀ (ਗੁਰਮੁਖੀ)',
  ar: 'العربية', ur: 'اردو', 'pa-Arab': 'پنجابی (شاہ مکھی)',
};
// These language-only catalogs cover one writing system. Unsupported explicit
// scripts remain valid saved preferences, but must never select the wrong copy.
const catalogScripts: Partial<Record<UiLocale, string>> = { pl: 'Latn', nl: 'Latn', uk: 'Cyrl', ru: 'Cyrl', id: 'Latn', hi: 'Deva', bn: 'Beng', ar: 'Arab', ur: 'Arab' };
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
    const candidate = new Intl.Locale(canonical);
    const base = candidate.language;
    const script = catalogScripts[base as UiLocale];
    if (script && candidate.script && candidate.script !== script) continue;
    if (base === 'zh') {
      // maximize preserves an explicit script, including unsupported scripts.
      // Bare zh follows CLDR likely subtags (Hans); regional tags infer script.
      const script = candidate.maximize().script;
      if (script === 'Hans') return 'zh-Hans';
      if (script === 'Hant') return 'zh-Hant';
      continue;
    }
    if (base === 'pa') {
      // Explicit script wins over region; reject unknown scripts before ICU
      // maximize, which can treat an unknown script as absent on some engines.
      if (candidate.script && !['Guru', 'Arab'].includes(candidate.script)) continue;
      const script = candidate.script ?? candidate.maximize().script;
      if (script === 'Guru') return 'pa-Guru';
      if (script === 'Arab') return 'pa-Arab';
      continue;
    }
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
  const catalog = new Intl.Locale(locale);
  return systemLanguages().map(canonicalLocale).find(language => {
    if (!language) return false;
    const candidate = new Intl.Locale(language);
    if (candidate.language !== catalog.language) return false;
    const script = catalog.script ?? catalogScripts[locale];
    if (script) {
      if ((candidate.script ?? candidate.maximize().script) !== script) return false;
    }
    // Regional catalogs retain their own region: pt-BR never borrows pt-PT.
    return !catalog.region || candidate.region === catalog.region;
  }) ?? (locale === 'en' ? 'en-US' : locale);
}

function updateDocument() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.documentElement.dir = ['ar', 'ur', 'pa-Arab'].includes(locale) ? 'rtl' : 'ltr';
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
