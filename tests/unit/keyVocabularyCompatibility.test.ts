import { readFileSync } from 'node:fs';
import { RegExpValidator } from '@eslint-community/regexpp';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { keyVocabulary } from '../../src/i18n/keyVocabulary';

it('keeps shortcut vocabulary patterns in the lookahead-only compatibility subset', () => {
  // Safari 16.2 is the documented minimum; lookbehind requires Safari 16.4.
  // This is a static subset guard, not a claim of executing that WebView.
  const source = ts.createSourceFile('keyVocabulary.ts', readFileSync('src/i18n/keyVocabulary.ts', 'utf8'), ts.ScriptTarget.Latest, true);
  const literals: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isRegularExpressionLiteral(node)) literals.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  expect(literals).toHaveLength(1);
  for (const literal of literals) {
    expect(() => new RegExpValidator({ ecmaVersion: 2017 }).validateLiteral(literal)).not.toThrow();
  }
  const translate = (word: string) => `[${word}]`;
  expect(keyVocabulary('⌥ (right)+Space+Return or F15', translate)).toBe('⌥ [(right)]+[Space]+[Return] [or] F15');
  expect(keyVocabulary('SpaceReturn MySpace Spacebar', translate)).toBe('SpaceReturn MySpace Spacebar');
});
