import { readFileSync } from 'node:fs';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialWords } from '../../src/domain/fixtures';
import { Dictionary } from '../../src/features/dictionary/Dictionary';
import { formsByWord, restoredForms } from '../../src/features/dictionary/spellingForms';
import { replaceDictionaryTerms } from '../../src/services/dictionary/replace';
import { renderWithApp } from './testUtils';

// Public synthetic vocabulary (the same sample the Dictionary E2E uses).
const vocabulary = [
  'API', 'async', 'AST', 'backoff', 'bytecode', 'cache', 'CLI', 'codec', 'daemon', 'debounce',
  'endpoint', 'event loop', 'fallback', 'Git', 'gRPC', 'hash', 'HTTP', 'idempotent', 'JSON',
  'kernel', 'latency', 'Markdown', 'mutex', 'Node.js', 'OAuth', 'pipeline', 'query', 'Rust',
  'SDK', 'TypeScript', 'Unicode', 'WebSocket', 'YAML', 'zero-copy', 'TanStack Query', 'Postgres',
];

const list = () => screen.getByRole('list', { name: 'Dictionary words, alphabetical' });
const row = (word: string) => within(list()).getAllByRole('listitem').find((item) => item.querySelector('strong')?.textContent === word)!;
const guide = () => screen.getByText('What adding a word does').closest('details')!;
/** Text a screen reader gets: aria-hidden decoration removed. */
const spoken = (element: Element) => {
  const copy = element.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());
  return copy.textContent;
};

/** setup.ts answers every media query with false; say how wide the window is. */
const windowWidth = (wide: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({
  addEventListener: () => {}, matches: wide && query === '(min-width: 960px)', media: query, removeEventListener: () => {},
}));

afterEach(() => { vi.unstubAllGlobals(); });

/** Revisit the page in the same app state, as a fresh mount. */
function Revisit() {
  const [visit, setVisit] = useState(0);
  return (
    <>
      <button onClick={() => setVisit((count) => count + 1)} type="button">Revisit</button>
      <Dictionary key={visit} />
    </>
  );
}

describe('restored forms (ui-iter-05; shown as "replaces" on each row since ui-iter-35)', () => {
  it('lists split, lowercase and hyphenated forms the real matcher writes back as the spelling', () => {
    expect(restoredForms('TanStack Query', initialWords)).toEqual(['tan stack query', 'tanstack query', 'tan-stack query']);
    expect(restoredForms('TypeScript', initialWords)).toEqual(['type script', 'typescript', 'type-script']);
    expect(restoredForms('JSON', initialWords)).toEqual(['json']);
    expect(restoredForms('zero-copy', vocabulary)).toEqual(['zero copy', 'zerocopy']);
    // "g rpc" and "o auth" are not joined by the matcher, so they are never shown.
    expect(restoredForms('gRPC', vocabulary)).toEqual(['grpc']);
    expect(restoredForms('OAuth', vocabulary)).toEqual(['oauth']);
    // Already as heard: nothing to restore.
    expect(restoredForms('async', vocabulary)).toEqual([]);
    expect(restoredForms('A'.repeat(41), ['A'.repeat(41)])).toEqual([]);
  });

  it('does not repeatedly scan the saved terms to build the row previews', () => {
    // The read budget, not the size, proves one pass: a per-row rescan reads n² entries.
    // 500 keeps the matcher work quick on slower CI runners.
    const terms = Array.from({ length: 500 }, (_, index) => `SyntheticTerm${index}`);
    let reads = 0;
    const observed = new Proxy(terms, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key) && ++reads > 3 * terms.length) {
          throw new Error('Preview generation rescanned the dictionary');
        }
        return Reflect.get(target, key, receiver);
      },
    });
    const forms = formsByWord(observed);
    expect(forms.size).toBe(terms.length);
    expect(forms.get('SyntheticTerm499')).toEqual(['synthetic term499', 'syntheticterm499', 'synthetic-term499']);
  });

  it('keeps the same shown forms and respects competing saved spellings', () => {
    expect([...formsByWord(['TanStack Query', 'JSON', 'FooBar', 'Foo Bar', 'async'])]).toEqual([
      ['TanStack Query', ['tan stack query', 'tanstack query', 'tan-stack query']],
      ['JSON', ['json']],
      ['FooBar', ['foo bar', 'foobar', 'foo-bar']],
      ['Foo Bar', []],
      ['async', []],
    ]);
  });

  it('never shows a form the dictation path would not restore', () => {
    const forms = formsByWord(vocabulary);
    for (const [word, list] of forms) {
      expect(list.length).toBeLessThanOrEqual(3);
      for (const form of list) expect(replaceDictionaryTerms(form, vocabulary), `${form} → ${word}`).toBe(word);
    }
    expect([...forms.values()].flat().length).toBeGreaterThanOrEqual(20);
  });
});

describe('Dictionary rows say what each word replaces (ui-iter-35)', () => {
  it('lists the forms the real matcher replaces, and nothing for a word already written as heard', () => {
    renderWithApp(<Dictionary />);
    expect(row('TanStack Query')).toHaveTextContent('TanStack Queryreplaces tan stack query, tanstack query, tan-stack query');
    expect(row('JSON')).toHaveTextContent(/^JJSONreplaces json$/);
    expect(within(row('TypeScript')).getAllByRole('button').map((button) => button.getAttribute('aria-label')))
      .toEqual(['Edit TypeScript', 'Delete TypeScript']);
    expect(screen.queryByRole('button', { name: /^(Inspect|Test) / })).toBeNull();
  });

  it('finds a word by what it replaces, keeping focus in the search', async () => {
    const user = userEvent.setup();
    renderWithApp(<Dictionary />);
    const search = screen.getByRole('searchbox', { name: 'Search dictionary' });
    expect(search).toHaveAttribute('placeholder', 'Search your words');
    await user.type(search, 'TYPE SCR');
    expect(within(list()).getAllByRole('listitem')).toHaveLength(1);
    expect(row('TypeScript')).toHaveTextContent('replaces type script');
    expect(search).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(within(list()).getAllByRole('listitem')).toHaveLength(4);
  });

  it('marks the word you just saved, and a new word with nothing to replace shows none', async () => {
    const user = userEvent.setup();
    renderWithApp(<Dictionary />);
    expect(document.querySelector('.term-row[data-saved]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add a word' }));
    await user.type(screen.getByRole('textbox', { name: 'Word' }), 'async');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(row('async')).toHaveAttribute('data-saved');
    expect(row('async').querySelector('.term-row__replaces')).toBeNull();
    expect(document.querySelectorAll('.term-row[data-saved]')).toHaveLength(1);
  });
});

describe('The guide says what adding a word does, in plain words (ui-iter-35)', () => {
  it('names the always-on fix and the two helpers, with one of your own words as the example', () => {
    windowWidth(true);
    renderWithApp(<Dictionary />);
    expect(guide()).toHaveAttribute('open');
    const steps = within(guide()).getAllByRole('listitem');
    expect(steps.map((step) => step.querySelector('strong')?.textContent))
      .toEqual(['Writes it your way', 'Helps Whisper hear it', 'Guides cleanup']);
    expect(steps[1]).toHaveTextContent('If you use Whisper');
    expect(steps[2]).toHaveTextContent('When cleanup is on');
    // The newest saved word with a form to replace.
    expect(spoken(steps[0].querySelector('.guide-fix')!)).toBe('For example, type script becomes TypeScript');
    // The Add sheet has one field, so the guide sends nobody there to check a mistake.
    expect(guide().querySelector('.dictionary-guide__foot'))
      .toHaveTextContent(/^Words that only sound alike aren’t swapped automatically\. Your words stay on this Mac\.$/);
    expect(screen.getByRole('heading', { level: 1, name: 'Dictionary' })).toBeInTheDocument();
    expect(screen.getByText('Words and names you want Voxloom to spell your way.')).toBeInTheDocument();
  });

  it('uses none of the old jargon on the page', () => {
    renderWithApp(<Dictionary />);
    const page = document.querySelector('.dictionary')!;
    expect(page.textContent).not.toMatch(/specimen|proof|heard form|\bleaf|\bleaves|restore/i);
    for (const control of page.querySelectorAll('button, input, summary')) {
      const name = `${control.getAttribute('aria-label') ?? ''} ${control.textContent} ${control.getAttribute('placeholder') ?? ''}`;
      expect(name).not.toMatch(/specimen|proof|heard|inspect|term\b/i);
    }
  });

  it('starts closed under the list in narrow windows, unless there are no words yet', async () => {
    windowWidth(false);
    const user = userEvent.setup();
    renderWithApp(<Revisit />);
    expect(guide()).not.toHaveAttribute('open');
    await user.click(screen.getByText('What adding a word does'));
    expect(guide()).toHaveAttribute('open');
    for (const word of ['JSON', 'Postgres', 'TanStack Query', 'TypeScript']) {
      await user.click(screen.getByRole('button', { name: `Delete ${word}` }));
    }
    await user.click(screen.getByRole('button', { name: 'Revisit' }));
    expect(guide()).toHaveAttribute('open');
    expect(spoken(guide().querySelector('.guide-fix')!)).toBe('For example, vox loom becomes Voxloom');
    expect(screen.getByText('No words yet')).toBeInTheDocument();
  });
});

describe('The list, the guide and the word sheet stay readable (ui-iter-35)', () => {
  it('keeps them at AA in both themes', () => {
    const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const lum = (rgb: number[]) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    const ratio = (a: string, b: string) => {
      const [x, y] = [lum(hex(a)), lum(hex(b))].sort((m, n) => n - m);
      return (x + 0.05) / (y + 0.05);
    };
    const mix = (a: string, b: string, t: number) => '#' + hex(a).map((v, i) => Math.round(v * t + hex(b)[i] * (1 - t)).toString(16).padStart(2, '0')).join('');
    // The list and guide lie open on the page (ui-iter-31): the night page over the frame's stops,
    // and the daylight page on linen with the daylight tokens. The Word field sits on the sheet.
    const tokens = readFileSync('src/styles/tokens.css', 'utf8');
    const night = tokens.slice(0, tokens.indexOf('[data-appearance-resolved="light"] {'));
    const lightRoot = tokens.slice(tokens.indexOf('[data-appearance-resolved="light"] {'));
    const daylight = readFileSync('src/styles/daylight.css', 'utf8');
    const day = daylight.slice(daylight.indexOf('.main .page-body, .settings-window > .settings-panel'));
    const indexCss = readFileSync('src/styles/dictionary.css', 'utf8');
    expect(indexCss).not.toMatch(/\.word-index \{[^}]*background/);
    expect(indexCss).toContain('var(--accfg) 8%, var(--bg)');
    expect(indexCss).toMatch(/\.term-row__replaces \{[^}]*color: var\(--mut\);/);
    const themes = [
      { block: night, sheetBlock: night, paper: '#121219', ground: ['#17171f', '#0a0a0e'] },
      { block: day, sheetBlock: lightRoot, paper: '#f7f9fb', ground: ['#eef1f5'] },
    ];
    for (const { block, sheetBlock, paper, ground } of themes) {
      const token = (name: string, from = block) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(from)![1];
      for (const surface of [paper, ...ground, mix(token('accfg'), paper, .08)]) {
        for (const ink of ['mut', 'fg', 'accfg']) {
          expect(ratio(token(ink), surface), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      const sheet = token('sheet', sheetBlock);
      for (const ink of ['mut', 'fg', 'accfg']) expect(ratio(token(ink, sheetBlock), sheet), `${ink} on the sheet`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
