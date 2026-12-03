/**
 * Vocabulary inside app-produced shortcut labels (not stored key tokens).
 * The caller must establish that this is a shortcut-label slot, never a native
 * diagnostic or a user spelling. Inject translation to keep this leaf module
 * independent of both the translator and KeyCombo.
 */
export function keyVocabulary(source: string, translate: (label: string) => string): string {
  return source.replace(/(^|[^A-Za-z])(\(right\)|Right (?:Option|Command|Control|Shift)|Forward Delete|Down Arrow|Left Arrow|Right Arrow|Up Arrow|Backspace|Control|Command|Option|Shift|Space|Return|Enter|Delete|Tab|or)(?![A-Za-z])/g, (_match, prefix: string, label: string) => prefix + translate(label));
}
