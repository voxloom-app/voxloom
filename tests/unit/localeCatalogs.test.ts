import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { fr } from '../../src/i18n/locales/fr';
import { es } from '../../src/i18n/locales/es';

const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
const walk = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(join(directory, entry.name)) : [join(directory, entry.name)]);
const literalAllowlist = new Set([
  // Stable keyboard/unit tokens, product/sample content and development-only reset dialog.
  'Alt+', 'Shift+Enter', 's', 'A–Z', '{p0}{p1}', '({p0})', ', {p0}', '{p0} …',
  'Reset session', 'Durable history is on. Choose whether to keep', 'history.json',
  'or wipe it. Fixture seed data is never written without an explicit wipe.',
  'Keep durable history', 'Wipe durable history', 'Developer',
]);

describe('UI catalogs', () => {
  it('has a nonempty French and Spanish translation with identical placeholders for every message', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(fr).sort());
    for (const [source, french] of Object.entries(fr)) {
      expect(french.trim(), source).not.toBe('');
      expect(es[source as keyof typeof fr].trim(), source).not.toBe('');
      expect(placeholders(french), source).toEqual(placeholders(source));
      expect(placeholders(es[source as keyof typeof fr]), source).toEqual(placeholders(source));
    }
  });
  it('does not silently leave extracted production copy without translations', () => {
    const missing: string[] = [];
    for (const file of walk('src').filter(path => /\.tsx?$/.test(path) && !path.includes('/i18n/') && !path.includes('/dev/'))) {
      const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && node.expression.getText(sf) === 't' && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
          const key = node.arguments[0].text.trim();
          if (!Object.hasOwn(fr, key) && !literalAllowlist.has(key)) missing.push(`${file}: ${key}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(missing).toEqual([]);
  });
});
