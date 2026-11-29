import { prepareDictionaryReplacement } from '../../services/dictionary/replace';

/**
 * What the Dictionary page shows about each word: the forms a row "replaces"
 * and the guide's example. Everything here is read back through
 * `replaceDictionaryTerms`, the deterministic match every dictation runs, so
 * the page never claims a fix the pipeline would not make.
 */

/** Longer entries get no examples: the row stays one line and the work small. */
const MAX_TERM = 40;
const MAX_FORMS = 3;

const splitAt = (term: string, joiner: string) => term.replace(/(\p{Ll})(\p{Lu})/gu, `$1${joiner}$2`);

/** Ways a saved spelling may come out of the engine: split, lowercase, hyphenated. */
function candidateForms(term: string): string[] {
  const lower = term.toLowerCase();
  const forms = [splitAt(term, ' ').toLowerCase()];
  if (term.includes('-')) forms.push(lower.replaceAll('-', ' '));
  forms.push(lower, splitAt(term, '-').toLowerCase());
  if (term.includes('-')) forms.push(lower.replaceAll('-', ''));
  if (term.includes(' ')) forms.push(lower.replaceAll(' ', '-'));
  return forms;
}

/**
 * Up to three forms of `term` that the real matcher, given the whole
 * dictionary, writes back as `term`. Entries the matcher would not restore
 * (or anything over 40 characters) get none.
 */
export function restoredForms(term: string, words: readonly string[]): string[] {
  return restoredFormsWith(term, prepareDictionaryReplacement(words));
}

function restoredFormsWith(term: string, replace: (text: string) => string): string[] {
  if (term.length > MAX_TERM) return [];
  const seen = new Set<string>([term]);
  const forms: string[] = [];
  for (const form of candidateForms(term)) {
    if (seen.has(form)) continue;
    seen.add(form);
    if (replace(form) === term) forms.push(form);
    if (forms.length === MAX_FORMS) break;
  }
  return forms;
}

/** Restored forms for every saved spelling, keyed by the spelling. */
export function formsByWord(words: readonly string[]): Map<string, string[]> {
  const replace = prepareDictionaryReplacement(words);
  return new Map(words.map((word) => [word, restoredFormsWith(word, replace)]));
}
