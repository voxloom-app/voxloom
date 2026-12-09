import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { fr } from '../../src/i18n/locales/fr';
import { es } from '../../src/i18n/locales/es';
import { de } from '../../src/i18n/locales/de';
import { it as italian } from '../../src/i18n/locales/it';
import { ptBR } from '../../src/i18n/locales/pt-BR';
import { ja } from '../../src/i18n/locales/ja';
import { ko } from '../../src/i18n/locales/ko';
import { zhHans } from '../../src/i18n/locales/zh-Hans';
import { zhHant } from '../../src/i18n/locales/zh-Hant';
import { pl } from '../../src/i18n/locales/pl';
import { nl } from '../../src/i18n/locales/nl';
import { uk } from '../../src/i18n/locales/uk';
import { ru } from '../../src/i18n/locales/ru';
import { id } from '../../src/i18n/locales/id';
import { hi } from '../../src/i18n/locales/hi';
import { bn } from '../../src/i18n/locales/bn';
import { paGuru } from '../../src/i18n/locales/pa-Guru';
import { ar } from '../../src/i18n/locales/ar';
import { ur } from '../../src/i18n/locales/ur';
import { paArab } from '../../src/i18n/locales/pa-Arab';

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
  it.each(Object.entries({ fr, es, de, it: italian, 'pt-BR': ptBR, ja, ko, 'zh-Hans': zhHans, 'zh-Hant': zhHant, pl, nl, uk, ru, id, hi, bn, 'pa-Guru': paGuru, ar, ur, 'pa-Arab': paArab }))('has a nonempty %s translation with identical placeholders for every message', (_locale, catalog) => {
    expect(Object.keys(catalog)).toHaveLength(725);
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(fr).sort());
    for (const source of Object.keys(fr) as (keyof typeof fr)[]) {
      expect(catalog[source].trim(), source).not.toBe('');
      expect(placeholders(catalog[source]), source).toEqual(placeholders(source));
    }
  });
  it.each(['pl', 'nl', 'uk', 'ru', 'id', 'hi', 'bn', 'pa-Guru', 'ar', 'ur', 'pa-Arab'])('keeps %s a flat, duplicate-free catalog with exactly the source inventory', (locale) => {
    const path = `src/i18n/locales/${locale}.ts`;
    const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const entries: string[] = [];
    const visit = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && node.name.getText(sf) === (locale === 'pa-Guru' ? 'paGuru' : locale === 'pa-Arab' ? 'paArab' : locale)) {
        const initializer = node.initializer;
        const object = initializer && ts.isSatisfiesExpression(initializer) ? initializer.expression : initializer;
        expect(object && ts.isObjectLiteralExpression(object), 'flat object literal').toBe(true);
        if (object && ts.isObjectLiteralExpression(object)) {
          for (const property of object.properties) {
            expect(ts.isPropertyAssignment(property), 'no spreads or computed behavior').toBe(true);
            if (!ts.isPropertyAssignment(property)) continue;
            expect(ts.isStringLiteral(property.name) || ts.isIdentifier(property.name)).toBe(true);
            expect(ts.isStringLiteral(property.initializer), 'literal translated value').toBe(true);
            entries.push(ts.isStringLiteral(property.name) || ts.isIdentifier(property.name) ? property.name.text : property.name.getText(sf));
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(entries).toHaveLength(725);
    expect(new Set(entries).size).toBe(entries.length);
    expect(entries.sort()).toEqual(Object.keys(fr).sort());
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
