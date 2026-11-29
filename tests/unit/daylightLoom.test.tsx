import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = (name: string) => readFileSync(join(__dirname, '../../src/styles', name), 'utf8');
const sheets = readdirSync(join(__dirname, '../../src/styles')).filter((name) => name.endsWith('.css'));
const daylight = css('daylight.css');
const pages = css('daylight-pages.css');
const LIGHT = '[data-appearance-resolved="light"]';

/** Top-level rules as [selector list, body], with comments and @keyframes blocks removed. */
const rules = (source: string) => {
  const plain = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
};
/** Splits a selector list on commas outside parentheses. */
const selectors = (list: string) => {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  [...list].forEach((ch, i) => {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { out.push(list.slice(start, i).trim()); start = i + 1; }
  });
  return [...out, list.slice(start).trim()];
};
const tokenBlock = rules(daylight).find(([sel]) => sel.includes('.stage, .sidebar'))![1];
const token = (name: string, body = tokenBlock) => new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(body)![1];
/** The window-level declarations: dyed threads and the linen. */
const threads = rules(daylight).find(([sel, body]) => sel === `${LIGHT} :is(.app, .settings-window-root, .setup-window)` && body.includes('--linen:'))![1];

const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const lum = (rgb: number[]) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(hex(a)), lum(hex(b))].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const mix = (a: string, b: string, t: number) => '#' + hex(a).map((v, i) => Math.round(v * t + hex(b)[i] * (1 - t)).toString(16).padStart(2, '0')).join('');
/** The vivid colour and strength of a voice glow, read from its rule. */
const glow = (pseudo: string) => {
  const m = new RegExp(`\\.stage::${pseudo} \\{ background: radial-gradient\\([^,]+, color-mix\\(in srgb, (#[0-9a-f]{6}) (\\d+)%`).exec(pages)!;
  return [m[1], Number(m[2]) / 100] as const;
};

describe('The loom by daylight (ui-iter-10): Light gets its own material; dark keeps the night loom', () => {
  it('loads last, after the responsive sheet, so it settles every light surface', () => {
    const index = css('index.css').trim();
    expect(index.endsWith('@import "./responsive.css";\n@import "./daylight.css";\n@import "./daylight-pages.css";')).toBe(true);
  });

  it('touches only the light appearance: every rule is scoped to it, and the HUD is left alone', () => {
    for (const source of [daylight, pages]) {
      const all = rules(source).flatMap(([list]) => selectors(list));
      expect(all.length).toBeGreaterThan(20);
      for (const sel of all) expect(sel.startsWith(`${LIGHT} `), sel).toBe(true);
      // The in-app preview stays vivid; the floating window is never themed.
      expect(source).not.toMatch(/\.hud(?!-preview\b)|\.overlay/);
    }
    // Pseudo-elements are invalid inside :is() and would silently drop the whole selector.
    expect(`${daylight}\n${pages}`).not.toMatch(/:is\([^)]*::/);
    // Switching to daylight introduces no additional motion.
    expect(pages).not.toContain('@keyframes');
  });

  it('the frame is plain frost (still --linen), and the dark frame still carries the night material', () => {
    expect(threads).toMatch(/--linen: #f7f9fb;/);
    expect(threads).toMatch(/--linen-low: #eef1f5;/);
    expect(threads).toMatch(/--linen-bg: linear-gradient\(180deg, var\(--linen\), var\(--linen-low\) 100vh\)/);
    expect(daylight).toContain(`${LIGHT} :is(.app, .settings-window-root, .setup-window) { background: var(--linen-bg); }`);
    expect(css('stage.css')).toMatch(/linear-gradient\(180deg, #17171f, #0a0a0e\)/);
    expect(css('frame.css')).toMatch(/linear-gradient\(180deg, #17171f, #0a0a0e 100vh\)/);
  });

  it('lays the light frame, rail and sheets on plain linen: no weave or warp texture, while dark keeps both', () => {
    const hang = css('sheet-hang.css');
    const texture = /repeating-(linear|radial)-gradient/;
    // Every light-scoped rule that paints the frame, rail, pages or sheets is texture-free.
    const light = [daylight, pages, hang].flatMap((source) => rules(source)).filter(([list]) => selectors(list).every((sel) => sel.startsWith(`${LIGHT} `)));
    expect(light.length).toBeGreaterThan(20);
    for (const [sel, body] of light) expect(body, sel).not.toMatch(texture);
    expect(daylight).not.toContain('--weave');
    // The warm daylight fall-off stays.
    expect(threads).toContain('--linen-bg: linear-gradient(180deg, var(--linen), var(--linen-low) 100vh) var(--linen-low);');
    // The unscoped sheet weave and warp are the night's: light overrides both rather than inheriting them.
    expect(hang).toContain(`${LIGHT} .overlay__panel { background: var(--sheet); }`);
    expect(hang).toContain(`${LIGHT} .overlay::after { content: none; }`);
    const night = (sel: string) => rules(hang).find(([list]) => list === sel)![1];
    expect(night('.overlay__panel')).toMatch(/repeating-linear-gradient\(0deg, rgb\(255 255 255 \/ 1\.5%\) 0 1px, transparent 1px 3px\),\s*repeating-linear-gradient\(90deg, rgb\(255 255 255 \/ 1\.5%\) 0 1px, transparent 1px 3px\),\s*var\(--sheet\);/);
    expect(night('.overlay::after')).toContain('repeating-linear-gradient(90deg, transparent 0 23px, rgb(255 255 255 / 4%) 23px 24px)');
  });

  it('threads are dyed for linen, while the lit things keep the vivid brand', () => {
    expect(token('--brand-a', threads)).toBe('#548a00');
    expect(token('--brand-b', threads)).toBe('#008a9e');
    const lit = rules(daylight).find(([sel]) => sel.includes('.btn.primary, .app-tile, .guided-mark, .hud-preview'))!;
    expect(lit[0].startsWith(LIGHT)).toBe(true);
    expect(token('--brand-a', lit[1])).toBe('#b6ff3c');
    expect(token('--brand-b', lit[1])).toBe('#3cf0ff');
  });

  describe('contrast over every daylight frame surface', () => {
    const top = token('--linen', threads);
    const low = token('--linen-low', threads);
    const [limeLight, limeStrength] = glow('before');
    const [cyanLight, cyanStrength] = glow('after');
    const surfaces: Record<string, string> = {
      'linen top': top,
      'linen low': low,
      'lime voice glow': mix(limeLight, low, limeStrength),
      'cyan voice glow': mix(cyanLight, low, cyanStrength),
      panel: token('--panel'),
      seg: token('--seg'),
      navon: token('--navon'),
      // The mint selection's deepest stop (opaque, so the rail's top-corner light doesn't show through).
      'selected nav': /\.rail-settings\[aria-current="page"\] \{ background: linear-gradient\(90deg, (#[0-9a-f]{6}),/.exec(daylight)![1],
    };

    it.each(['--fg', '--mut', '--accfg', '--ok', '--info', '--warn', '--err', '--focus'])('%s holds AA text (4.5:1)', (name) => {
      for (const [surface, bg] of Object.entries(surfaces)) expect(ratio(token(name), bg), `${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    });

    it('muted text on the selected nav and the selected chip label hold AA', () => {
      expect(ratio(token('--mut-on-nav'), token('--navon'))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(token('--mut-on-nav'), surfaces['selected nav'])).toBeGreaterThanOrEqual(4.5);
      expect(ratio(token('--seg-on-fg'), token('--segon'))).toBeGreaterThanOrEqual(4.5);
    });

    it('control borders, the selected marker, the switch track and the dyed threads hold 3:1', () => {
      for (const name of ['--ctl-line', '--sel-edge', '--switch-off']) {
        for (const bg of [top, low, token('--panel'), token('--field'), token('--seg')]) expect(ratio(token(name), bg), name).toBeGreaterThanOrEqual(3);
      }
      for (const thread of [token('--brand-a', threads), token('--brand-b', threads)]) {
        for (const bg of [top, low, surfaces['lime voice glow'], surfaces['cyan voice glow'], token('--panel')]) expect(ratio(thread, bg), thread).toBeGreaterThanOrEqual(3);
      }
    });
  });
});

describe('Light is Frost & Mint Loom: frost frame, white panels, mint selection, one Unverified tone', () => {
  const tokens = css('tokens.css');
  const lightRoot = rules(tokens).find(([sel]) => sel === LIGHT)![1];
  const darkRoot = rules(tokens).find(([sel]) => sel === ':root')![1];
  const all = sheets.map((name) => [name, css(name)] as const);
  const MIX = /color-mix\(\s*in\s+srgb\s*,\s*var\(\s*--(?:warn|mut)\s*\)\s*(?:\d+%)?\s*,\s*var\(\s*--(?:warn|mut)\s*\)\s*(?:\d+%)?\s*\)/g;

  it('lays the frame in frost with white panels, ink text, green accents and darkened statuses', () => {
    expect(token('--linen', threads)).toBe('#f7f9fb');
    expect(token('--linen-low', threads)).toBe('#eef1f5');
    const frost = {
      '--panel': '#ffffff', '--field': '#ffffff', '--seg': '#e4e8ee', '--segon': '#e2f5e7', '--line': '#dce1e8',
      '--fg': '#0b0e14', '--mut': '#57606b', '--ctl-line': '#7a828e', '--sel-edge': '#376b00', '--seg-on-fg': '#0f3d1c',
      '--navon': '#e0efe5', '--mut-on-nav': '#525b66', '--accfg': '#376b00', '--focus': '#376b00',
      '--ok': '#146629', '--info': '#006673', '--warn': '#8c5100', '--err': '#ad242b',
      '--tag-bg': '#e4e8ee', '--tag-fg': '#525b66', '--switch-off': '#7a828e', '--unverified': '#6c7480',
    };
    for (const [name, value] of Object.entries(frost)) expect(token(name), name).toBe(value);
    // The window-level Light tokens agree with the frame: one status set, one switch, one Unverified.
    for (const name of ['--ok', '--info', '--warn', '--err', '--focus', '--fg', '--mut', '--accfg', '--unverified']) expect(token(name, lightRoot), name).toBe(token(name));
    expect(token('--switch-on', lightRoot)).toBe('#4c8a00');
    expect(token('--bg', lightRoot)).toBe(token('--linen', threads));
    expect(token('--side', lightRoot)).toBe(token('--linen-low', threads));
  });

  it('selects in mint and leaves no warm linen tint in any light rule', () => {
    expect(daylight).toMatch(/\.nav-button\[aria-current="page"\][^{]*\{ background: linear-gradient\(90deg, #d3efdc, #e8f6ee 78%, rgba\(232, 246, 238, 0\)\); \}/);
    expect(daylight).toMatch(/radial-gradient\(120% 34% at 0% 0%, color-mix\(in srgb, #7ee8a8 16%, transparent\), transparent 70%\)/);
    for (const [name, source] of all) {
      expect(source, name).not.toMatch(/70,\s*56,\s*30|46,\s*38,\s*22|52 44 30|40 34 22|40 30 10/);
      expect(source, name).not.toMatch(/#(f4f1ea|e9e4da|efebe3|fbfaf7|e3ded3|d8d1c3|807a6d|dfe4c9|f3f0ea|cbc3b3|f7f5f0|fffdf8|fbf8f1|eceae1|ccc9bc|fbfaf4|a5a497|434941|3e611e)\b/);
    }
  });

  it('defines --unverified for both themes, wherever --warn or --mut is re-declared', () => {
    expect(darkRoot).toContain('--unverified: color-mix(in srgb, var(--warn) 45%, var(--mut));');
    expect(darkRoot).toContain('--unverified-chip: color-mix(in srgb, var(--warn) 60%, var(--mut));');
    expect(token('--unverified', lightRoot)).toBe('#6c7480');
    expect(lightRoot).toContain('--unverified-chip: var(--unverified);');
    // A custom property resolves its var()s where it is declared, so every scope that re-declares
    // the statuses re-declares the Unverified tones too, from its own values.
    let scopes = 0;
    for (const [name, source] of all) {
      for (const [sel, body] of rules(source)) {
        if (!/--(warn|mut):/.test(body)) continue;
        scopes += 1;
        const light = sel.startsWith(`${LIGHT}`);
        expect(body, `${name}: ${sel}`).toMatch(light ? /--unverified: #6c7480;/ : /--unverified: color-mix\(in srgb, var\(--warn\) 45%, var\(--mut\)\);/);
        expect(body, `${name}: ${sel}`).toMatch(light ? /--unverified-chip: var\(--unverified\);/ : /--unverified-chip: color-mix\(in srgb, var\(--warn\) 60%, var\(--mut\)\);/);
      }
    }
    expect(scopes).toBeGreaterThanOrEqual(6);
  });

  it('paints every Unverified knot, ring and chip outline with the token, not a warn/mut mix', () => {
    for (const [name, source] of all) {
      const plain = source.replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of plain.matchAll(MIX)) {
        const declaration = plain.slice(Math.max(plain.lastIndexOf(';', m.index), plain.lastIndexOf('{', m.index)) + 1, m.index).trim();
        expect(declaration, `${name}: ${m[0]}`).toMatch(/^--unverified(-chip)?:$/);
      }
    }
    const sites: [string, string][] = [
      ['home-pick.css', ':is(.pick, .loom-bar)[data-status="unverified"] { --pick-tone: var(--unverified); }'],
      ['home.css', '.home .recent-row[data-status="unverified"]::before { border: 2px dotted var(--unverified);'],
      ['home-page.css', '.earlier__key [data-status="unverified"] i { background: none; border: 2px dotted var(--unverified); }'],
      ['history.css', '.ledger-knot[data-status="unverified"] { background: var(--bg); border: 2px dotted var(--unverified); }'],
      ['recall.css', '.recall__opt[data-status="unverified"] .recall__knot { --tone: var(--unverified);'],
      ['ui-display.css', 'outline: 1px dotted var(--unverified-chip);'],
    ];
    for (const [name, rule] of sites) expect(css(name), name).toContain(rule);
  });
});
