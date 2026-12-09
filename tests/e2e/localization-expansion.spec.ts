import AxeBuilder from '@axe-core/playwright';
import { expect, type Browser, type Page, test, type TestInfo } from '@playwright/test';
import { de } from '../../src/i18n/locales/de';
import { it } from '../../src/i18n/locales/it';
import { ptBR } from '../../src/i18n/locales/pt-BR';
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
import { OVERLAY_LISTEN_PLACEMENT, OVERLAY_RESULT_PLACEMENT } from '../../src/services/shortcut/constants';
import { emit, openOverlay } from '../fixtures/hudDriver';

// Catalogs dispatch to the real controls; these independent labels also catch a
// wrong catalog/root. Geometry and dispatch do not establish translation quality.
const languages = {
  de: { catalog: de, system: 'de-DE', settings: 'Einstellungen', home: 'Start', history: 'Verlauf', dictionary: 'Wörterbuch', appearance: 'Darstellung', copied: 'Kopiert', setup: 'Voxloom einrichten' },
  it: { catalog: it, system: 'it-IT', settings: 'Impostazioni', home: 'Inizio', history: 'Cronologia', dictionary: 'Dizionario', appearance: 'Aspetto', copied: 'Copiato', setup: 'Configura Voxloom' },
  'pt-BR': { catalog: ptBR, system: 'pt-BR', settings: 'Configurações', home: 'Início', history: 'Histórico', dictionary: 'Dicionário', appearance: 'Aparência', copied: 'Copiado', setup: 'Configurar Voxloom' },
  pl: { catalog: pl, system: 'pl-PL', settings: 'Ustawienia', home: pl.Home, history: pl.History, dictionary: pl.Dictionary, appearance: pl.Appearance, copied: pl.Copied, setup: pl['Set up Voxloom'] },
  nl: { catalog: nl, system: 'nl-BE', settings: 'Instellingen', home: nl.Home, history: nl.History, dictionary: nl.Dictionary, appearance: nl.Appearance, copied: nl.Copied, setup: nl['Set up Voxloom'] },
  uk: { catalog: uk, system: 'uk-UA', settings: 'Налаштування', home: uk.Home, history: uk.History, dictionary: uk.Dictionary, appearance: uk.Appearance, copied: uk.Copied, setup: uk['Set up Voxloom'] },
  ru: { catalog: ru, system: 'ru-KZ', settings: 'Настройки', home: ru.Home, history: ru.History, dictionary: ru.Dictionary, appearance: ru.Appearance, copied: ru.Copied, setup: ru['Set up Voxloom'] },
  id: { catalog: id, system: 'id-ID', settings: 'Pengaturan', home: id.Home, history: id.History, dictionary: id.Dictionary, appearance: id.Appearance, copied: id.Copied, setup: id['Set up Voxloom'] },
  hi: { catalog: hi, system: 'hi-IN', settings: 'सेटिंग्स', home: hi.Home, history: hi.History, dictionary: hi.Dictionary, appearance: hi.Appearance, copied: hi.Copied, setup: hi['Set up Voxloom'] },
  bn: { catalog: bn, system: 'bn-BD', settings: 'সেটিংস', home: bn.Home, history: bn.History, dictionary: bn.Dictionary, appearance: bn.Appearance, copied: bn.Copied, setup: bn['Set up Voxloom'] },
  'pa-Guru': { catalog: paGuru, system: 'pa-Guru-PK', settings: 'ਸੈਟਿੰਗਾਂ', home: paGuru.Home, history: paGuru.History, dictionary: paGuru.Dictionary, appearance: paGuru.Appearance, copied: paGuru.Copied, setup: paGuru['Set up Voxloom'] },
  ar: { catalog: ar, system: 'ar-EG', settings: ar.Settings, home: ar.Home, history: ar.History, dictionary: ar.Dictionary, appearance: ar.Appearance, copied: ar.Copied, setup: ar['Set up Voxloom'] },
  ur: { catalog: ur, system: 'ur-PK', settings: ur.Settings, home: ur.Home, history: ur.History, dictionary: ur.Dictionary, appearance: ur.Appearance, copied: ur.Copied, setup: ur['Set up Voxloom'] },
  'pa-Arab': { catalog: paArab, system: 'pa-Arab-IN', settings: paArab.Settings, home: paArab.Home, history: paArab.History, dictionary: paArab.Dictionary, appearance: paArab.Appearance, copied: paArab.Copied, setup: paArab['Set up Voxloom'] },
} as const;
type Locale = keyof typeof languages;
const locales = Object.keys(languages) as Locale[];
const batch5 = ['id', 'hi', 'bn', 'pa-Guru'] as const;
const rtlLocales = ['ar', 'ur', 'pa-Arab'] as const;
const newScripts = [...batch5, ...rtlLocales] as const;
const expectedSlot = (locale: Locale, value: string) => rtlLocales.some(candidate => candidate === locale) ? `\u2068${value}\u2069` : value;
const themes = ['dark', 'light'] as const;
const panes = ['shortcut', 'microphone', 'speech', 'cleanup', 'transcripts', 'appearance'] as const;
const opaqueWord = 'Home';

async function macContext(browser: Browser, info: TestInfo, locale: string, colorScheme: 'dark' | 'light', mac = true) {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, locale, colorScheme, viewport: { width: 640, height: 620 } });
  // Pin before modules load: Linux CI must not silently test Alt instead of ⌥.
  await context.addInitScript(mac => Object.defineProperty(navigator, 'platform', { value: mac ? 'MacIntel' : 'Win32', configurable: true }), mac);
  return context;
}

async function settled(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity)
      .map(animation => animation.finished.catch(() => {})));
  });
  // React may install the entrance animation on the next frame.
  await page.waitForTimeout(400);
}

async function accessible(page: Page) {
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations.filter(item => item.impact === 'serious' || item.impact === 'critical')).toEqual([]);
}

/** Measure text, not halo/negative-margin ornament or tight font line boxes.
 * Scroll each leaf into view to distinguish reachable content from clipping.
 * Preserve scroll positions so the evidence screenshot is the actual opening view.
 */
async function layout(page: Page, info: TestInfo, name: string,
  selector = 'button, select, h1, h2, h3, p, small, label, .voice-path__label, .run-tag__words, .toast, .setup-thread__ties em, .shortcut-card__message, .shortcut-card__recorder, .guided-footer__wait, .gesture-score__cue, .gesture-score__label, .guided-modes span', waitForEntrance = true) {
  if (waitForEntrance) await settled(page);
  const geometry = await page.evaluate(selector => {
    const saved = Array.from(document.querySelectorAll('*')).filter(element => element.scrollHeight > element.clientHeight)
      .map(element => ({ element, top: element.scrollTop, left: element.scrollLeft }));
    const visible = (element: Element) => {
      if (!element.getClientRects().length || element.closest('.sr-only, [hidden], [inert]')) return false;
      if (element.closest('details:not([open])') && !element.closest('summary')) return false;
      for (let current: Element | null = element; current; current = current.parentElement) {
        const style = getComputedStyle(current);
        if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false;
        // Compact setup deliberately keeps these captions screen-reader-only.
        if (current.matches('.shortcut-ways__caption, .shortcut-card__label') && style.clipPath !== 'none' && current.getBoundingClientRect().width <= 1) return false;
      }
      return true;
    };
    const bounds = (rect: DOMRect) => ({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
    const canvas = document.createElement('canvas');
    const measure = canvas.getContext('2d')!;
    // font shorthand can be empty when font-variant-numeric is non-default.
    // Assign a complete font every time; canvas otherwise retains its last font.
    const setFont = (element: Element) => {
      const style = getComputedStyle(element);
      measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    };
    const inkRects = (element: Element) => {
      const rects: ReturnType<typeof bounds>[] = [];
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only, [hidden]') || !visible(node.parentElement!)) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        setFont(node.parentElement!);
        const metrics = measure.measureText(node.textContent);
        // DOM ranges reserve the font's full ascent/descent, including blank
        // space outside tight headings. Compare glyph ink with real clips.
        rects.push(...Array.from(range.getClientRects()).map(rect => ({ ...bounds(rect),
          top: rect.top + metrics.fontBoundingBoxAscent - metrics.actualBoundingBoxAscent,
          bottom: rect.top + metrics.fontBoundingBoxAscent + metrics.actualBoundingBoxDescent })));
      }
      return rects;
    };
    const text = Array.from(document.querySelectorAll(selector)).filter(visible).map(element => {
      const hiddenAncestors: { element: Element; top: number; left: number; x: boolean; y: boolean }[] = [];
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.overflowX === 'hidden' || style.overflowY === 'hidden') {
          hiddenAncestors.push({ element: parent, top: parent.scrollTop, left: parent.scrollLeft,
            x: style.overflowX === 'hidden', y: style.overflowY === 'hidden' });
        }
      }
      // Center reachable copy instead of putting a tight line box flush with
      // a scroll edge. Hidden overflow is not user-scrollable: restore its
      // affected axes immediately, before measuring ink against the real clip.
      element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const hiddenScrollChanges = hiddenAncestors.flatMap(({ element: parent, top, left, x, y }) => {
        const after = { top: parent.scrollTop, left: parent.scrollLeft };
        const changed = (y && after.top !== top) || (x && after.left !== left);
        if (y) parent.scrollTop = top;
        if (x) parent.scrollLeft = left;
        return changed ? [{ tag: parent.tagName, before: { top, left }, after, x, y }] : [];
      });
      const box = element.getBoundingClientRect();
      const clips = [{ left: 0, right: innerWidth, top: 0, bottom: innerHeight, x: true, y: true }];
      for (let parent: Element | null = element; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        const rect = parent.getBoundingClientRect();
        const x = /(hidden|clip|auto|scroll)/.test(style.overflowX);
        const y = /(hidden|clip|auto|scroll)/.test(style.overflowY);
        if (x || y) clips.push({ ...bounds(rect), x, y });
      }
      const rects: ReturnType<typeof bounds>[] = [];
      let selected: { text: string; width: number; available: number } | undefined;
      if (element instanceof HTMLSelectElement) {
        const style = getComputedStyle(element);
        setFont(element);
        const value = element.selectedOptions[0]?.textContent ?? '';
        // Chromium's native disclosure arrow occupies the inline-end 20px.
        selected = { text: value, width: measure.measureText(value).width,
          available: element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20 };
      } else {
        rects.push(...inkRects(element));
      }
      const style = getComputedStyle(element);
      return { tag: element.tagName, text: selected?.text ?? element.textContent?.trim(), box: bounds(box), rects, clips, selected, hiddenScrollChanges,
        typography: { font: style.fontFamily, size: style.fontSize, lineHeight: style.lineHeight, letterSpacing: style.letterSpacing },
        clipped: (selected ? selected.width > selected.available + 1 : false) || rects.some(rect =>
          clips.some(clip =>
            (clip.x && (rect.left < clip.left - 1 || rect.right > clip.right + 1)) ||
            (clip.y && (rect.top < clip.top - 1 || rect.bottom > clip.bottom + 1)))) };
    });
    for (const { element, top, left } of saved) { element.scrollTop = top; element.scrollLeft = left; }
    const paintedControlBounds = (element: Element) => {
      const box = bounds(element.getBoundingClientRect());
      box.left = Math.max(box.left, 0); box.right = Math.min(box.right, innerWidth);
      box.top = Math.max(box.top, 0); box.bottom = Math.min(box.bottom, innerHeight);
      // A reachable textarea can extend behind a footer in DOM geometry while
      // its scroll pane correctly clips every pixel there. Compare painted areas.
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        const rect = parent.getBoundingClientRect();
        if (/(hidden|clip|auto|scroll)/.test(style.overflowX)) {
          box.left = Math.max(box.left, rect.left + parent.clientLeft);
          box.right = Math.min(box.right, rect.left + parent.clientLeft + parent.clientWidth);
        }
        if (/(hidden|clip|auto|scroll)/.test(style.overflowY)) {
          box.top = Math.max(box.top, rect.top + parent.clientTop);
          box.bottom = Math.min(box.bottom, rect.top + parent.clientTop + parent.clientHeight);
        }
      }
      return box;
    };
    const controls = Array.from(document.querySelectorAll('button, select, input:not([type="radio"]):not([type="checkbox"]), textarea'))
      .filter(visible).map(element => ({ element, box: paintedControlBounds(element) }));
    const overlaps: { first: string | null; second: string | null; width: number; height: number }[] = [];
    controls.forEach((a, index) => controls.slice(index + 1).forEach(b => {
      if (a.element.contains(b.element) || b.element.contains(a.element)) return;
      const width = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const height = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (width > 1 && height > 1) overlaps.push({ first: a.element.getAttribute('aria-label') ?? a.element.textContent,
        second: b.element.getAttribute('aria-label') ?? b.element.textContent, width, height });
    }));
    const rowOverlaps = Array.from(document.querySelectorAll('.frow')).flatMap(row => {
      const label = row.querySelector('.frow__label');
      if (!label) return [];
      const a = label.getBoundingClientRect();
      return Array.from(row.children).filter(child => child !== label && visible(child)).flatMap(child => {
        const b = child.getBoundingClientRect();
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          ? [{ label: label.textContent, control: child.textContent }] : [];
      });
    });
    const textOverlaps: { first: string | null; second: string | null; width: number; height: number }[] = [];
    for (const [groupSelector, labelSelector] of [['.gesture-score__keys', '.gesture-score__cue'], ['.voice-path', '.voice-path__label'], ['.guided-modes', 'span']]) {
      for (const group of document.querySelectorAll(groupSelector)) {
        const labels = Array.from(group.querySelectorAll(labelSelector)).filter(visible).map(element => {
          const range = document.createRange(); range.selectNodeContents(element);
          return { text: element.textContent, rects: Array.from(range.getClientRects()) };
        });
        labels.forEach((a, index) => labels.slice(index + 1).forEach(b => {
          for (const first of a.rects) for (const second of b.rects) {
            const width = Math.min(first.right, second.right) - Math.max(first.left, second.left);
            const height = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top);
            if (width > 1 && height > 1) textOverlaps.push({ first: a.text, second: b.text, width, height });
          }
        }));
      }
    }
    const cueCaptionPairs = Array.from(document.querySelectorAll('.shortcut-ways li')).flatMap(item => {
      const captions = Array.from(item.querySelectorAll(':scope > strong, :scope > span')).filter(visible);
      return Array.from(item.querySelectorAll('.gesture-score__cue')).filter(visible).flatMap(cue => captions.map(caption => {
        const cueInk = inkRects(cue);
        const captionInk = inkRects(caption);
        return { cue: cue.textContent, caption: caption.textContent, cueInk, captionInk,
          overlap: cueInk.some(a => captionInk.some(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
            && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)) };
      }));
    });
    return { viewport: { width: innerWidth, height: innerHeight }, documentWidth: document.documentElement.scrollWidth, text, overlaps, rowOverlaps, textOverlaps, cueCaptionPairs };
  }, selector);
  await info.attach(`${name}-geometry`, { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
  if (name !== 'tabular-numeric-ink') await fonts(page, info, name);
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
  expect(geometry.text.length).toBeGreaterThan(0);
  expect(geometry.text.filter(item => item.clipped), `${name}: clipped text`).toEqual([]);
  expect(geometry.overlaps, `${name}: control overlap`).toEqual([]);
  expect(geometry.rowOverlaps, `${name}: label/control overlap`).toEqual([]);
  expect(geometry.textOverlaps, `${name}: neighboring labels overlap`).toEqual([]);
  expect(geometry.cueCaptionPairs.filter(pair => pair.overlap), `${name}: gesture cue overlaps its own caption`).toEqual([]);
  if (await page.locator('.shortcut-ways .gesture-score__cue').count()) {
    expect(geometry.cueCaptionPairs.length, `${name}: measured cue/caption pairs`).toBeGreaterThanOrEqual(4);
    expect(geometry.cueCaptionPairs.every(pair => pair.captionInk.length > 0 && pair.cueInk.length > 0)).toBe(true);
  }
  expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewport.width + 1);
}

test('ink oracle measures a tabular-numeric font after a differently sized caption', async ({ page }, info) => {
  await page.setContent(`<style>
    body { margin: 20px; }
    p { margin: 0; }
    .caption { font: italic 700 96px/1.2 serif; }
    .numeric { font: normal 400 20px/24px monospace; font-variant-numeric: tabular-nums; height: 24px; overflow: hidden; }
  </style><p class="caption">Mm</p><p class="numeric">09:38</p>`);
  await expect(page.locator('.numeric')).toHaveCSS('font-variant-numeric', 'tabular-nums');
  await layout(page, info, 'tabular-numeric-ink', 'p');
});

for (const text of ['सेटिंग्स', 'সেটিংস']) {
  test(`ink oracle keeps reachable ${text} heading ink away from a scroll edge`, async ({ page }, info) => {
    await page.setContent(`<style>
      body { margin: 0; }
      main { height: 200px; overflow: auto; padding: 18px; }
      h1 { font: 700 16px/16.8px system-ui; margin: 0; }
      .spacer { height: 600px; }
    </style><main><h1>${text}</h1><div class="spacer"></div></main>`);
    await page.locator('main').evaluate(element => { element.scrollTop = 300; });
    await layout(page, info, `reachable-heading-${text}`, 'h1');
    expect(await page.locator('main').evaluate(element => element.scrollTop)).toBe(300);
  });
}

test('control oracle clips scroll-pane bounds but still rejects a visible footer collision', async ({ page }, info) => {
  await page.setContent(`<style>
    body { margin: 0; }
    h1 { font: 700 20px/24px system-ui; margin: 20px; }
    main { height: 100px; overflow: auto; }
    textarea { display: block; height: 80px; margin-top: 80px; width: 200px; }
    button { height: 42px; width: 200px; }
  </style><h1>Scroll-pane controls</h1><main><textarea aria-label="Reachable note"></textarea></main><button>Footer</button>`);
  await layout(page, info, 'scroll-clipped-control', 'h1');
  const note = page.getByRole('textbox', { name: 'Reachable note' });
  await note.focus();
  await expect(note).toBeFocused();
  await note.fill('Synthetic reachable note');
  await expect(note).toHaveValue('Synthetic reachable note');
  await page.locator('main').evaluate(element => { element.scrollTop = 0; });
  await page.locator('button').evaluate(element => { element.style.transform = 'translateY(-20px)'; });
  await expect(layout(page, info, 'visible-control-collision', 'h1')).rejects.toThrow('control overlap');
});

test('ink oracle still rejects glyphs cut by a fixed clipping ancestor', async ({ page }, info) => {
  await page.setContent(`<style>
    body { margin: 20px; }
    main { height: 8px; overflow: clip; }
    h1 { font: 700 24px/28px system-ui; margin: 0; }
  </style><main><h1>Clipped glyphs</h1></main>`);
  await expect(layout(page, info, 'fixed-ancestor-clip', 'h1')).rejects.toThrow('clipped text');
});

test('ink oracle rejects clipped hidden-overflow text instead of making it reachable by scrolling', async ({ page }, info) => {
  await page.setContent(`<style>
    body { margin: 20px; }
    main { height: 80px; overflow: hidden; }
    h1 { font: 700 24px/28px system-ui; margin: 0; }
    .spacer { height: 600px; }
  </style><main><h1>Hidden clipped glyphs</h1><div class="spacer"></div></main>`);
  await page.locator('main').evaluate(element => { element.scrollTop = 14; });
  const original = await page.locator('h1').evaluate(element => {
    const parent = element.parentElement!;
    const range = document.createRange(); range.selectNodeContents(element);
    return { scrollTop: parent.scrollTop, overflowY: getComputedStyle(parent).overflowY,
      clip: parent.getBoundingClientRect().toJSON(), text: range.getBoundingClientRect().toJSON() };
  });
  await info.attach('hidden-overflow-original-measurement', { body: JSON.stringify(original, null, 2), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('hidden-overflow-original.png') });
  expect(original.overflowY).toBe('hidden');
  expect(original.scrollTop).toBe(14);
  expect(original.text.top).toBeLessThan(original.clip.top - 1);
  await expect(layout(page, info, 'hidden-ancestor-clip', 'h1')).rejects.toThrow('clipped text');
  expect(await page.locator('main').evaluate(element => element.scrollTop)).toBe(original.scrollTop);
});

for (const mac of [true, false]) {
  test(`id/Large/${mac ? 'Mac' : 'non-Mac'}: long hands-free setup keeps the note reachable above the footer`, async ({ browser }, info) => {
    const context = await macContext(browser, info, 'id-ID', 'dark', mac);
    const page = await context.newPage();
    await page.goto('/tests/fixtures/guided-preview.html?step=3&practice=tap&theme=dark');
    await page.evaluate(() => { document.documentElement.dataset.textsize = 'large'; });
    await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    await layout(page, info, 'indonesian-large-note-opening');
    const note = page.getByRole('textbox', { name: id['Practice dictation field'] });
    await note.focus();
    await expect(note).toBeFocused();
    await note.fill('Synthetic reachable practice note');
    await expect(note).toHaveValue('Synthetic reachable practice note');
    // Focus scrolls the caret into view, not necessarily the entire textarea.
    // The pane must also let the user reveal the complete note by scrolling.
    await note.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    const metrics = await note.evaluate(element => {
      const note = element.getBoundingClientRect();
      const pane = element.closest('.guided-content')!;
      const content = pane.getBoundingClientRect();
      const footer = document.querySelector('.guided-footer')!.getBoundingClientRect();
      return { top: note.top, bottom: note.bottom, paneTop: content.top, paneBottom: content.bottom,
        footerTop: footer.top, footerBottom: footer.bottom, scrollTop: pane.scrollTop };
    });
    await info.attach('reachable-note-scroll', { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
    expect(metrics.scrollTop).toBeGreaterThan(0);
    expect(metrics.top).toBeGreaterThanOrEqual(metrics.paneTop);
    expect(metrics.bottom).toBeLessThanOrEqual(metrics.paneBottom);
    expect(metrics.paneBottom).toBeLessThanOrEqual(metrics.footerTop);
    expect(metrics.footerBottom).toBeLessThanOrEqual(621);
    await layout(page, info, 'indonesian-large-note-focused');
    await context.close();
  });
}

for (const theme of themes) {
  test(`de/${theme}: voice-path labels wrap without collisions under modeled wider-font stress`, async ({ browser }, info) => {
    const context = await macContext(browser, info, 'de-DE', theme);
    const page = await context.newPage();
    await page.goto('/settings.html');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    // Verdana is a wider installed font on the Mac reproduction host. Other
    // hosts use their sans-serif fallback: this models font stress, not Linux.
    await page.addStyleTag({ content: '.voice-path__label { font-family: Verdana, sans-serif; }' });
    for (const width of [760, 640, 1040]) {
      await page.setViewportSize({ width, height: 660 });
      await layout(page, info, `voice-path-font-stress-${width}`, '.voice-path__label, .voice-path__value, .voice-path__detail');
      const metrics = await page.locator('.voice-path__stop').evaluateAll(stops => stops.map(stop => {
        const label = stop.querySelector('.voice-path__label')!;
        const range = document.createRange(); range.selectNodeContents(label);
        const box = stop.getBoundingClientRect();
        const thread = stop.querySelector('.voice-path__thread')!.getBoundingClientRect();
        return { text: label.textContent, font: getComputedStyle(label).fontFamily,
          fontSize: parseFloat(getComputedStyle(label).fontSize), left: box.left, right: box.right,
          lines: Array.from(range.getClientRects()).map(rect => ({ left: rect.left, right: rect.right })),
          knotY: thread.top + thread.height / 2 };
      }));
      await info.attach(`voice-path-font-stress-${width}-reservation`, { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
      for (const item of metrics) {
        expect(item.fontSize).toBeGreaterThanOrEqual(11);
        expect(item.lines.length).toBeGreaterThan(0);
        for (const line of item.lines) {
          expect(line.left, item.text!).toBeGreaterThanOrEqual(item.left - 1);
          expect(line.right, item.text!).toBeLessThanOrEqual(item.right + 1);
        }
      }
      expect(Math.max(...metrics.map(item => item.knotY)) - Math.min(...metrics.map(item => item.knotY))).toBeLessThanOrEqual(1);
      await page.locator('#settings-tab-speech').click();
      await expect(page.locator('#settings-panel-speech')).toBeVisible();
      for (const [key, pane] of [['ArrowRight', 'cleanup'], ['Home', 'shortcut'], ['End', 'appearance']] as const) {
        await page.keyboard.press(key);
        await expect(page.locator(`#settings-tab-${pane}`)).toBeFocused();
        await expect(page.locator(`#settings-tab-${pane}`)).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator(`#settings-panel-${pane}`)).toBeVisible();
      }
    }
    await context.close();
  });
}

for (const locale of locales) {
  for (const theme of themes) {
    for (const mac of newScripts.some(candidate => candidate === locale) ? [true, false] : [true]) {
    test(`${locale}/${theme}/${mac ? 'Mac' : 'non-Mac'}: minimum main pages and all six main/standalone Settings panes`, async ({ browser }, info) => {
      test.setTimeout(180_000);
      const labels = languages[locale];
      const c = labels.catalog;
      const context = await macContext(browser, info, labels.system, theme, mac);
      const page = await context.newPage();
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('body')).toHaveAttribute('data-appearance-resolved', theme);
      await expect(page.getByRole('main')).toHaveAccessibleName(labels.setup);
      await page.getByRole('button', { name: c['Set up later'], exact: true }).click();
      for (const name of [labels.home, labels.history, labels.dictionary]) {
        await page.getByRole('button', { name, exact: true }).click();
        await accessible(page);
        await layout(page, info, `main-${name}`);
      }
      await page.getByRole('button', { name: c['Add a word'], exact: true }).click();
      await page.getByRole('textbox', { name: c.Word, exact: true }).fill(opaqueWord);
      await layout(page, info, 'dictionary-dialog');
      await page.getByRole('button', { name: c.Save, exact: true }).click();
      await expect(page.locator('.term-row__word strong', { hasText: opaqueWord })).toHaveText(opaqueWord);
      await page.getByRole('button', { name: labels.settings, exact: true }).click();
      for (const pane of panes) {
        await page.locator(`#settings-tab-${pane}`).click();
        await expect(page.locator(`#settings-panel-${pane}`)).toBeVisible();
        await expect(page.getByRole('heading', { name: labels.settings, exact: true })).toBeVisible();
        await accessible(page);
        await layout(page, info, `main-settings-${pane}`);
      }
      const picker = page.locator('#settings-ui-language');
      await expect(picker).toHaveValue('system');
      await expect(picker.locator('option')).toHaveCount(22);
      await expect(picker.locator('option[value="pt-BR"]')).toHaveText('Português (Brasil)');
      await expect(picker.locator('option[value="de"]')).toHaveText('Deutsch');
      await expect(picker.locator('option[value="it"]')).toHaveText('Italiano');
      for (const [locale, name] of [['pl', 'Polski'], ['nl', 'Nederlands'], ['uk', 'Українська'], ['ru', 'Русский'], ['id', 'Bahasa Indonesia'], ['hi', 'हिन्दी'], ['bn', 'বাংলা'], ['pa-Guru', 'ਪੰਜਾਬੀ (ਗੁਰਮੁਖੀ)']]) {
        await expect(picker.locator(`option[value="${locale}"]`)).toHaveText(name);
      }
      await picker.focus();
      await picker.selectOption(locale);
      await expect(picker).toBeFocused();
      await layout(page, info, 'main-picker-explicit');
      await page.getByRole('button', { name: labels.dictionary, exact: true }).click();
      await expect(page.locator('.term-row__word strong', { hasText: opaqueWord })).toHaveText(opaqueWord);

      const settings = await context.newPage();
      await settings.setViewportSize({ width: 640, height: 620 });
      await settings.goto('/settings.html');
      await expect(settings.locator('html')).toHaveAttribute('lang', locale);
      await expect(settings.locator('body')).toHaveAttribute('data-appearance-resolved', theme);
      for (const pane of panes) {
        await settings.locator(`#settings-tab-${pane}`).click();
        await accessible(settings);
        await layout(settings, info, `standalone-settings-${pane}`);
      }
      await expect(settings).toHaveTitle(labels.appearance);
      await expect(settings.locator('#settings-ui-language')).toHaveValue(locale);
      await settings.locator('#settings-ui-language').selectOption('system');
      await layout(settings, info, 'standalone-picker-system');
      await context.close();
    });

    test(`${locale}/${theme}/${mac ? 'Mac' : 'non-Mac'}: guided steps 0–4, permission/download recovery and both practice modes`, async ({ browser }, info) => {
      test.setTimeout(180_000);
      const labels = languages[locale];
      const context = await macContext(browser, info, labels.system, theme, mac);
      const page = await context.newPage();
      const variants = ['step=0', 'step=1&mic=off&access=off&ready=0', 'step=1&mic=denied&pack=failed',
        'step=1&pack=downloading', 'step=2', 'step=2&shortcut=Ctrl+Alt+PageDown', 'step=3', 'step=3&practice=tap', 'step=4'];
      for (const query of variants) {
        await page.goto(`/tests/fixtures/guided-preview.html?${query}&theme=${theme}`);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('html')).toHaveAttribute('data-appearance-resolved', theme);
        await expect(page.getByRole('main')).toHaveAccessibleName(labels.setup);
        await expect(page.locator('.guided-setup')).toHaveAttribute('data-step', new URLSearchParams(query).get('step')!);
        // Batch 5 and the RTL batch preserve the English practice utterances.
        // Earlier catalogs keep their existing localized examples and assertions.
        if (newScripts.some(candidate => candidate === locale) && new URLSearchParams(query).get('step') === '3') {
          const example = query.includes('practice=tap') ? 'Now I can speak hands-free.' : 'My first words with Voxloom.';
          await expect(page.locator('.practice-note textarea')).toHaveAttribute('placeholder', new RegExp(example.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        }
        await accessible(page);
        await layout(page, info, `guided-${query.replace(/[^\w]/g, '-')}`);
        const footer = await page.locator('.guided-footer').boundingBox();
        expect(footer!.y + footer!.height).toBeLessThanOrEqual(621);
      }
      await context.close();
    });
    }

    test(`${locale}/${theme}: long recovery and Mac right-key recorder messages remain readable`, async ({ browser }, info) => {
      test.setTimeout(120_000);
      const c = languages[locale].catalog;
      const context = await macContext(browser, info, languages[locale].system, theme);
      const page = await context.newPage();
      for (const conflict of [false, true]) {
        await page.goto(`/tests/fixtures/localized-recovery-preview.html?conflict=${conflict ? 1 : 0}`);
        // This component-only fixture omits the app's useTheme hook. Supply
        // its public CSS theme input, without changing component/style bytes.
        await page.evaluate(theme => { document.body.dataset.appearanceResolved = theme; }, theme);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('body')).toHaveAttribute('data-appearance-resolved', theme);
        // The complete frame can inflect/case its recovery clause differently
        // from the standalone sentence; assert every word of the real frame.
        const recovery = conflict
          ? c['Failed — clipboard changed after write — Text is available for manual Copy from the last transcript below (History Copy works when retention is on).']
          : c['Failed — {detail}. Text is available for manual Copy from the last transcript below (History Copy works when retention is on).'].replace('{detail}', expectedSlot(locale, 'insert failed: AXError -25200'));
        await expect(page.locator('.run-tag__words')).toHaveText(recovery);
        if (!conflict) await expect(page.locator('.run-tag__words')).toContainText('AXError -25200');
        await expect(page.locator('#home-title kbd')).toHaveText(`⌥ ${c['(right)']}`);
        await expect(page.locator('.toast')).toHaveCSS('opacity', '1');
        await layout(page, info, `recovery-${conflict ? 'conflict' : 'failed'}`, '#home-title, .run-tag__words, .toast');
      }
      await page.goto('/tests/fixtures/localized-recovery-preview.html?toast=0');
      await page.evaluate(theme => { document.body.dataset.appearanceResolved = theme; }, theme);
      await layout(page, info, 'recovery-unobscured', '#home-title, .run-tag__words');
      await page.goto(`/tests/fixtures/guided-preview.html?step=2&shortcut=AltRight&theme=${theme}`);
      await page.locator('.shortcut-card__change').click();
      await page.keyboard.down('AltRight');
      await expect(page.locator('.shortcut-card__recorder')).toContainText(`⌥ ${c['(right)']}`);
      await layout(page, info, 'recorder-right-preview', '.shortcut-card__recorder, .setup-thread__ties em');
      await page.keyboard.up('AltRight');
      await expect(page.locator('.shortcut-card__message')).toContainText(`${c['Right Option']} (⌥)`);
      await layout(page, info, 'recorder-saved', '.shortcut-card__message, .shortcut-card__link');
      await page.evaluate(async () => {
        const storePath = '/src/features/settings/recorderStore.ts';
        const copyPath = '/src/features/settings/shortcutCopy.ts';
        const store = await import(storePath);
        const copy = await import(copyPath);
        store.setRecorderStatus({ kind: 'in-use', combo: 'ShiftRight', kept: 'Ctrl + Shift + Space', tone: 'error',
          text: copy.inUseText('ShiftRight', 'Ctrl + Shift + Space', true) });
      });
      await expect(page.locator('.shortcut-card__message')).toContainText('⇧');
      await expect(page.locator('.shortcut-card__message')).toContainText(c['Right Shift']);
      await expect(page.locator('.shortcut-card__message')).toContainText(`⌃⇧${c.Space}`);
      await layout(page, info, 'recorder-collision', '.shortcut-card__message, .shortcut-card__link');
      await context.close();
    });
  }
}

for (const batch of [['de', 'it', 'pt-BR'], ['pl', 'nl', 'uk', 'ru'], batch5, rtlLocales] as const) for (const theme of themes) {
test(`${batch.join(' → ')}/${theme}: live roots preserve picker focus, dictionary draft, practice field and relaunch hint`, async ({ browser }, info) => {
  test.setTimeout(120_000);
  const context = await macContext(browser, info, 'en-US', theme);
  const main = await context.newPage();
  await main.goto('/');
  await main.getByRole('button', { name: 'Set up later', exact: true }).click();
  await main.getByRole('button', { name: 'Dictionary', exact: true }).click();
  await main.getByRole('button', { name: 'Add a word', exact: true }).click();
  const word = main.getByRole('textbox', { name: 'Word', exact: true });
  await word.fill(opaqueWord);
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await main.getByRole('button', { name: 'Add a word', exact: true }).click();
  await word.fill('Home — {constructor} $&');
  await word.focus();
  const originalWord = await word.elementHandle();
  const practice = await context.newPage();
  await practice.goto(`/tests/fixtures/guided-preview.html?step=3&theme=${theme}`);
  const note = practice.getByRole('textbox', { name: 'Practice dictation field' });
  await note.fill('Home — synthetic practice draft');
  await note.focus();
  const originalNote = await note.elementHandle();
  const settings = await context.newPage();
  await settings.setViewportSize({ width: 760, height: 660 });
  await settings.goto('/settings.html');
  await settings.locator('#settings-tab-appearance').click();
  const picker = settings.locator('#settings-ui-language');
  for (const locale of batch) {
    const c = languages[locale].catalog;
    await picker.focus();
    await picker.selectOption(locale);
    await expect(picker).toBeFocused();
    for (const root of [main, practice, settings]) await expect(root.locator('html')).toHaveAttribute('lang', locale);
    await expect(settings.getByRole('heading', { name: languages[locale].settings, exact: true })).toBeVisible();
    await expect(settings).toHaveTitle(languages[locale].appearance);
    const draft = main.getByRole('textbox', { name: c.Word, exact: true });
    await expect(draft).toHaveValue('Home — {constructor} $&');
    await expect(draft).toBeFocused();
    expect(await originalWord!.evaluate(element => element.isConnected)).toBe(true);
    await expect(practice.locator('.guided-setup')).toHaveAttribute('data-step', '3');
    await expect(practice.getByRole('textbox', { name: c['Practice dictation field'] })).toHaveValue('Home — synthetic practice draft');
    await expect(practice.getByRole('textbox', { name: c['Practice dictation field'] })).toBeFocused();
    expect(await originalNote!.evaluate(element => element.isConnected)).toBe(true);
    await layout(settings, info, `live-picker-${locale}`);
    expect(await settings.evaluate(() => localStorage.getItem('voxloom.ui-language.v1'))).toBe(locale);
    await settings.reload();
    await expect(settings.locator('html')).toHaveAttribute('lang', locale);
    await settings.locator('#settings-tab-appearance').click();
    await expect(picker).toHaveValue(locale);
  }
  const last = batch[batch.length - 1];
  await main.getByRole('button', { name: languages[last].catalog.Cancel, exact: true }).click();
  await expect(main.locator('.term-row__word strong', { hasText: opaqueWord })).toHaveText(opaqueWord);
  await main.reload();
  await expect(main.locator('html')).toHaveAttribute('lang', last);
  await expect(main.getByRole('main')).toHaveAccessibleName(languages[last].setup);
  await layout(main, info, `relaunch-${last}`);
  const relaunched = await context.newPage();
  await relaunched.goto('/settings.html');
  await expect(relaunched.locator('html')).toHaveAttribute('lang', last);
  await relaunched.locator('#settings-tab-appearance').click();
  await expect(relaunched.locator('#settings-ui-language')).toHaveValue(last);
  await context.close();
});
}

for (const theme of themes) for (const mac of [true, false]) {
  test(`${theme}/${mac ? 'Mac' : 'non-Mac'}: providerless production HUD accepts expanded metadata at native placements without gaining native authority`, async ({ browser }, info) => {
    test.setTimeout(180_000);
    const context = await macContext(browser, info, 'en-US', theme, mac);
    const page = await context.newPage();
    await openOverlay(page);
    await expect.poll(() => page.evaluate(() => navigator.platform)).toBe(mac ? 'MacIntel' : 'Win32');
    await page.clock.install(); // Running clock permits entrance animations to settle.
    const paste = mac ? '⌘V' : 'Ctrl+V';
    const hudLocales: readonly Locale[] = locales;
    // Instrument only the fixture's existing invoke boundary; no native API runs.
    await page.evaluate(() => {
      const target = window as unknown as { __TAURI_INTERNALS__: { invoke: (...args: unknown[]) => Promise<unknown> }; __expansionInvokes: string[] };
      target.__expansionInvokes = [];
      const invoke = target.__TAURI_INTERNALS__.invoke;
      target.__TAURI_INTERNALS__.invoke = (...args) => { target.__expansionInvokes.push(String(args[0])); return invoke(...args); };
    });
    for (const locale of hudLocales) {
      const c = languages[locale].catalog;
      await page.setViewportSize(OVERLAY_RESULT_PLACEMENT);
      for (const [waveform, result, source] of [
        ['result-copied', 'copied', 'Copied · {paste} to paste'],
        ['result-unverified', 'maybe-copied', 'Maybe inserted · copied'],
        ['result-failed', 'insert-failed', 'Couldn’t insert'],
        ['result-failed', 'transcribe-failed', 'Couldn’t transcribe'],
      ] as const) {
        await emit(page, 'overlay:waveform', { locale, waveform, result });
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('.hud-label')).toHaveText(c[source].replace('{paste}', expectedSlot(locale, paste)));
        if (result === 'copied') await expect(page.getByRole('status')).toContainText(languages[locale].copied);
        if (result === 'copied') await expect(page.getByRole('status')).toHaveText(c['Copied. Press {paste} to paste'].replace('{paste}', expectedSlot(locale, c[mac ? 'Command V' : 'Control V'])));
        await expect(page.locator('.hud-label')).toHaveCSS('opacity', '1');
        await expect(page.locator('.hud-label')).toHaveCSS('transform', 'none');
        await layout(page, info, `hud-${locale}-${result}`, '.hud-label');
        const insets = await page.locator('.hud-label').evaluate(element => {
          const range = document.createRange(); range.selectNodeContents(element);
          const words = range.getBoundingClientRect();
          const capsule = element.parentElement!.getBoundingClientRect();
          return { left: words.left - capsule.left, right: capsule.right - words.right, leftEdge: capsule.left, rightEdge: capsule.right };
        });
        await info.attach(`hud-${locale}-${result}-insets`, { body: JSON.stringify(insets, null, 2), contentType: 'application/json' });
        expect(insets.left, `${locale}/${result}: left inset`).toBeGreaterThanOrEqual(20);
        expect(insets.right, `${locale}/${result}: right inset`).toBeGreaterThanOrEqual(20);
        expect(insets.leftEdge, `${locale}/${result}: capsule left`).toBeGreaterThanOrEqual(4);
        expect(insets.rightEdge, `${locale}/${result}: capsule right`).toBeLessThanOrEqual(OVERLAY_RESULT_PLACEMENT.width - 4);
        await expect(page.getByRole('status')).toHaveCount(1);
        await expect(page.locator('.hud-capsule')).toHaveCSS('background-color', 'rgb(5, 6, 6)');
      }
      await emit(page, 'overlay:waveform', { locale, waveform: 'result-copied', result: 'copied' });
      await emit(page, 'ui:locale', { locale });
      await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'result-copied');
      for (const invalid of ['<invalid>', `${locale}-XX`, locale.toUpperCase(), { [locale]: null }, [locale], null, 17]) {
        await emit(page, 'ui:locale', { locale: invalid });
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'result-copied');
      }
      await page.setViewportSize(OVERLAY_LISTEN_PLACEMENT);
      await emit(page, 'overlay:waveform', { locale, waveform: 'speaking' });
      await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'speaking');
      await expect(page).toHaveTitle(c['Voxloom dictation']);
      await expect(page.locator('.hud-help, button, select')).toHaveCount(0);
      const started = await page.evaluate(() => performance.now());
      await emit(page, 'overlay:waveform', { locale, waveform: 'processing' });
      await expect(page.getByRole('status')).toHaveText(c.Transcribing);
      await expect(page.locator('.hud-clock')).toHaveCount(0);
      await settled(page);
      for (const [seconds, text] of [[2, '0:02'], [10, '0:10'], [60, '1:00']] as const) {
        const elapsed = await page.evaluate(() => performance.now()) - started;
        await page.clock.fastForward(Math.max(0, seconds * 1000 + 100 - elapsed));
        await expect(page.locator('.hud-clock')).toHaveText(text);
        await expect(page.locator('.hud-clock')).toHaveAttribute('aria-hidden', 'true');
        await expect(page.locator('.hud-clock')).toHaveCSS('opacity', '1');
        const clearance = await page.evaluate(() => {
          const ink = (selector: string) => {
            const node = document.querySelector(selector)!;
            const range = document.createRange(); range.selectNodeContents(node);
            const rect = range.getBoundingClientRect();
            return { text: node.textContent, left: rect.left, right: rect.right };
          };
          const caption = ink('.hud-caption'); const clock = ink('.hud-clock');
          return { caption, clock, gap: document.documentElement.dir === 'rtl' ? caption.left - clock.right : clock.left - caption.right, viewport: { width: innerWidth, height: innerHeight } };
        });
        await info.attach(`hud-${locale}-${seconds}s-clearance`, { body: JSON.stringify(clearance, null, 2), contentType: 'application/json' });
        expect(clearance.clock.text).toBe(text);
        expect(clearance.gap, `${locale}/${text}: caption/clock clearance`).toBeGreaterThan(0);
        await layout(page, info, `hud-${locale}-processing-${seconds}s`, '.hud-caption, .hud-clock', false);
        await expect(page.getByRole('status')).toHaveText(c.Transcribing);
      }
    }
    await page.setViewportSize(OVERLAY_RESULT_PLACEMENT);
    await emit(page, 'overlay:waveform', { locale: 'de', waveform: 'result-copied', result: 'copied' });
    for (const locale of hudLocales) {
      await emit(page, 'ui:locale', { locale });
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'result-copied');
      await expect(page.locator('.hud-label')).toHaveText(languages[locale].catalog['Copied · {paste} to paste'].replace('{paste}', expectedSlot(locale, paste)));
      await expect(page.getByRole('status')).toContainText(languages[locale].copied);
    }
    expect(await page.evaluate(() => (window as unknown as { __expansionInvokes: string[] }).__expansionInvokes)).toEqual([]);
    await context.close();
  });
}

test('font receipts find painted headings after hidden first matches', async ({ page }, info) => {
  await page.setContent('<h1 hidden>Hidden main</h1><h2 hidden>Hidden dictionary</h2><h2>Visible welcome heading</h2>');
  await fonts(page, info, 'visible-heading-after-hidden');
});

for (const locale of locales) for (const mac of [true, false]) {
  test(`${locale}/${mac ? 'Mac' : 'non-Mac'}: result and processing HUD retain strict geometry under modeled wider-font stress`, async ({ browser }, info) => {
    const c = languages[locale].catalog;
    const context = await macContext(browser, info, languages[locale].system, 'dark', mac);
    const page = await context.newPage();
    await openOverlay(page);
    await page.clock.install();
    await page.setViewportSize(OVERLAY_RESULT_PLACEMENT);
    // Installed Verdana on macOS models wider glyphs, not the Linux runner.
    // Other hosts retain their sans-serif fallback; collect actual painted faces.
    await page.addStyleTag({ content: '.hud-label, .hud-caption { font-family: Verdana, sans-serif; }' });
    for (const [waveform, result, source, spoken] of [
      ['result-copied', 'copied', 'Copied · {paste} to paste', 'Copied. Press {paste} to paste'],
      ['result-unverified', 'maybe-copied', 'Maybe inserted · copied', 'May have been inserted; also copied. If it\'s missing, press {paste} to paste.'],
      ['result-failed', 'insert-failed', 'Couldn’t insert', 'Couldn’t insert'],
      ['result-failed', 'transcribe-failed', 'Couldn’t transcribe', 'Couldn’t transcribe'],
    ] as const) {
      const label = `${locale}/${mac ? 'Mac' : 'non-Mac'}/${result}`;
      await emit(page, 'overlay:waveform', { locale, waveform, result });
      await expect(page.locator('.hud-label'), label).toHaveText(c[source].replace('{paste}', expectedSlot(locale, mac ? '⌘V' : 'Ctrl+V')));
      await expect(page.getByRole('status'), label).toHaveText(c[spoken].replace('{paste}', expectedSlot(locale, c[mac ? 'Command V' : 'Control V'])));
      await expect(page.locator('.hud-label'), label).toHaveCSS('font-size', '13px');
      await layout(page, info, `modeled-wide-${locale}-${mac}-${result}`, '.hud-label');
      const insets = await page.locator('.hud-label').evaluate(element => {
        const range = document.createRange(); range.selectNodeContents(element);
        const words = range.getBoundingClientRect();
        const capsule = element.parentElement!.getBoundingClientRect();
        return { text: element.textContent, left: words.left - capsule.left, right: capsule.right - words.right,
          leftEdge: capsule.left, rightEdge: capsule.right, viewport: { width: innerWidth, height: innerHeight } };
      });
      await info.attach(`modeled-wide-${result}-insets`, { body: JSON.stringify(insets, null, 2), contentType: 'application/json' });
      expect(insets.viewport, label).toEqual({ width: 248, height: 40 });
      expect(insets.left, label).toBeGreaterThanOrEqual(20);
      expect(insets.right, label).toBeGreaterThanOrEqual(20);
      expect(insets.leftEdge, label).toBeGreaterThanOrEqual(4);
      expect(insets.rightEdge, label).toBeLessThanOrEqual(OVERLAY_RESULT_PLACEMENT.width - 4);
    }
    await page.setViewportSize(OVERLAY_LISTEN_PLACEMENT);
    const started = await page.evaluate(() => performance.now());
    await emit(page, 'overlay:waveform', { locale, waveform: 'processing' });
    await expect(page.locator('.hud-caption')).toHaveCSS('font-size', '11.5px');
    await settled(page);
    for (const [seconds, text] of [[2, '0:02'], [10, '0:10'], [60, '1:00']] as const) {
      const label = `${locale}/${mac ? 'Mac' : 'non-Mac'}/processing/${text}`;
      const elapsed = await page.evaluate(() => performance.now()) - started;
      await page.clock.fastForward(Math.max(0, seconds * 1000 + 100 - elapsed));
      await expect(page.locator('.hud-clock'), label).toHaveText(text);
      await expect(page.locator('.hud-clock'), label).toHaveCSS('opacity', '1');
      await expect(page.getByRole('status'), label).toHaveText(c.Transcribing);
      const clearance = await page.evaluate(() => {
        const ink = (selector: string) => {
          const node = document.querySelector(selector)!;
          const range = document.createRange(); range.selectNodeContents(node);
          const rect = range.getBoundingClientRect();
          return { text: node.textContent, left: rect.left, right: rect.right };
        };
        const caption = ink('.hud-caption'); const clock = ink('.hud-clock');
        return { caption, clock, gap: document.documentElement.dir === 'rtl' ? caption.left - clock.right : clock.left - caption.right,
          capsuleWidth: document.querySelector('.hud-capsule')!.getBoundingClientRect().width,
          viewport: { width: innerWidth, height: innerHeight } };
      });
      await info.attach(`modeled-wide-${locale}-${seconds}s-clearance`, { body: JSON.stringify(clearance, null, 2), contentType: 'application/json' });
      expect(clearance.capsuleWidth, label).toBe(142);
      expect(clearance.viewport, label).toEqual({ width: 190, height: 76 });
      expect(clearance.gap, label).toBeGreaterThan(0);
      await layout(page, info, `modeled-wide-${locale}-${mac}-processing-${seconds}s`, '.hud-caption, .hud-clock', false);
    }
    await context.close();
  });
}

const compactHudCases = {
  pl: [{ result: 'copied', waveform: 'result-copied', visible: 'Skopiowano · {paste}',
    spoken: 'Skopiowano. Naciśnij {paste}, aby wkleić' },
  { result: 'maybe-copied', waveform: 'result-unverified', visible: 'Wstawiono? · kopia',
    spoken: 'Tekst mógł zostać wstawiony; został też skopiowany. Jeśli go brakuje, naciśnij {paste}, aby go wkleić.' }],
  nl: [{ result: 'maybe-copied', waveform: 'result-unverified', visible: 'Ingevoegd? · gekopieerd',
    spoken: 'Mogelijk ingevoegd; ook gekopieerd. Ontbreekt de tekst? Druk op {paste} om te plakken.' }],
  uk: [{ result: 'copied', waveform: 'result-copied', visible: 'Скопійовано · {paste}',
    spoken: 'Скопійовано. Натисніть {paste}, щоб вставити' },
  { result: 'maybe-copied', waveform: 'result-unverified', visible: 'Вставлено? · у буфері',
    spoken: 'Можливо, текст уже вставлено; його також скопійовано. Якщо тексту немає, натисніть {paste}, щоб вставити.' }],
  ru: [{ result: 'copied', waveform: 'result-copied', visible: 'В буфере · {paste}',
    spoken: 'Скопировано. Нажмите {paste} для вставки' }],
} as const;

for (const locale of ['pl', 'nl', 'uk', 'ru'] as const) {
  test(`${locale}: corrected compact HUD copy preserves full spoken recovery on Mac and non-Mac`, async ({ browser }, info) => {
    for (const mac of [true, false]) {
      const context = await macContext(browser, info, languages[locale].system, 'dark', mac);
      const page = await context.newPage();
      await openOverlay(page);
      await page.setViewportSize(OVERLAY_RESULT_PLACEMENT);
      for (const item of compactHudCases[locale]) {
        await emit(page, 'overlay:waveform', { locale, waveform: item.waveform, result: item.result });
        await expect(page.locator('.hud-label')).toHaveText(item.visible.replace('{paste}', mac ? '⌘V' : 'Ctrl+V'));
        await expect(page.getByRole('status')).toHaveText(item.spoken.replace('{paste}', languages[locale].catalog[mac ? 'Command V' : 'Control V']));
        await expect(page.locator('.hud-label')).toHaveCSS('opacity', '1');
        await expect(page.locator('.hud-label')).toHaveCSS('transform', 'none');
        await layout(page, info, `compact-${locale}-${mac ? 'Mac' : 'non-Mac'}-${item.result}`, '.hud-label');
        const insets = await page.locator('.hud-label').evaluate(element => {
          const range = document.createRange(); range.selectNodeContents(element);
          const words = range.getBoundingClientRect();
          const capsule = element.parentElement!.getBoundingClientRect();
          return { text: element.textContent, left: words.left - capsule.left, right: capsule.right - words.right,
            leftEdge: capsule.left, rightEdge: capsule.right, viewport: { width: innerWidth, height: innerHeight } };
        });
        await info.attach(`compact-${locale}-${mac ? 'Mac' : 'non-Mac'}-${item.result}-insets`, { body: JSON.stringify(insets, null, 2), contentType: 'application/json' });
        expect(insets.left, `${locale}/${item.result}: left inset`).toBeGreaterThanOrEqual(20);
        expect(insets.right, `${locale}/${item.result}: right inset`).toBeGreaterThanOrEqual(20);
        expect(insets.leftEdge, `${locale}/${item.result}: capsule left`).toBeGreaterThanOrEqual(4);
        expect(insets.rightEdge, `${locale}/${item.result}: capsule right`).toBeLessThanOrEqual(OVERLAY_RESULT_PLACEMENT.width - 4);
      }
      await context.close();
    }
  });
}

test('nl/dark: finish heading keeps natural Dutch copy and descender ink at minimum size', async ({ browser }, info) => {
  const context = await macContext(browser, info, 'nl-BE', 'dark');
  const page = await context.newPage();
  await page.goto('/tests/fixtures/guided-preview.html?step=4&theme=dark');
  await expect(page.locator('.guided-hero h2')).toHaveAccessibleName('Jij spreekt. Voxloom typt.');
  await settled(page);
  const ancestors = await page.locator('.guided-hero h2').evaluate(heading => {
    const receipt = [];
    for (let element: Element | null = heading; element; element = element.parentElement) {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      receipt.push({ tag: element.tagName, className: element.className, top: rect.top, bottom: rect.bottom,
        overflowX: style.overflowX, overflowY: style.overflowY, paddingBlock: style.paddingBlock,
        lineHeight: style.lineHeight, font: style.fontFamily, fontSize: style.fontSize });
    }
    return receipt;
  });
  await info.attach('finish-heading-ancestors', { body: JSON.stringify(ancestors, null, 2), contentType: 'application/json' });
  await layout(page, info, 'dutch-finish-descenders');
  await context.close();
});

for (const locale of ['pl', 'nl', 'uk', 'ru'] as const) {
  test(`${locale}/dark: public Large text stays active in the same minimum-size document and resumed setup`, async ({ browser }, info) => {
    test.setTimeout(120_000);
    const c = languages[locale].catalog;
    const context = await macContext(browser, info, languages[locale].system, 'dark');
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: c['Set up later'], exact: true }).click();
    await page.getByRole('button', { name: c.Settings, exact: true }).click();
    await page.locator('#settings-tab-appearance').click();
    await page.getByRole('radio', { name: c.Large, exact: true }).check();
    const sameDocument = await page.locator('html').elementHandle();
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    for (const pane of panes) {
      await page.locator(`#settings-tab-${pane}`).click();
      await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
      await layout(page, info, `large-main-settings-${pane}`);
    }
    for (const name of [c.Home, c.History, c.Dictionary]) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
      await layout(page, info, `large-main-${name}`);
    }
    await page.getByRole('button', { name: c['Add a word'], exact: true }).click();
    await page.getByRole('textbox', { name: c.Word, exact: true }).fill(opaqueWord);
    await layout(page, info, 'large-dictionary-dialog');
    await page.getByRole('button', { name: c.Cancel, exact: true }).click();
    await page.getByRole('button', { name: c.Home, exact: true }).click();
    await page.getByRole('button', { name: c['Resume setup'], exact: true }).click();
    await expect(page.getByRole('main')).toHaveAccessibleName(languages[locale].setup);
    await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    expect(await sameDocument!.evaluate(element => element === document.documentElement)).toBe(true);
    await expect(page.getByRole('button', { name: c['Start setup →'], exact: true })).toBeDisabled();
    await accessible(page);
    await layout(page, info, 'large-public-resumed-setup');
    await context.close();
  });
}

for (const locale of ['nl', 'uk'] as const) for (const large of [false, true]) for (const mac of [true, false]) {
  test(`${locale}/${large ? 'Large' : 'normal'}/${mac ? 'Mac' : 'non-Mac'}: sidebar labels stay inside their own columns at minimum size`, async ({ browser }, info) => {
    const c = languages[locale].catalog;
    const context = await macContext(browser, info, languages[locale].system, 'dark', mac);
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: c['Set up later'], exact: true }).click();
    await page.getByRole('button', { name: c.Settings, exact: true }).click();
    if (large) {
      await page.locator('#settings-tab-appearance').click();
      await page.getByRole('radio', { name: c.Large, exact: true }).check();
      await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    }
    for (const selector of ['.nav-button:last-child', '.rail-settings']) {
      const button = page.locator(selector);
      await button.click();
      for (const action of ['hover', 'focus'] as const) {
        await button[action]();
        if (action === 'focus') await expect(button).toBeFocused();
        await layout(page, info, `sidebar-${locale}-${large}-${mac}-${selector}-${action}`, '.sidebar button');
        const metrics = await button.evaluate(element => {
          const box = element.getBoundingClientRect();
          const rail = element.closest('.sidebar')!.getBoundingClientRect();
          const text = element.querySelector('span')!;
          const range = document.createRange(); range.selectNodeContents(text);
          return { text: text.textContent, fontSize: parseFloat(getComputedStyle(text).fontSize),
            box: { left: box.left, right: box.right }, rail: { left: rail.left, right: rail.right },
            lines: Array.from(range.getClientRects()).map(rect => ({ left: rect.left, right: rect.right })) };
        });
        await info.attach(`sidebar-column-${selector}-${action}`, { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
        expect(metrics.box.left).toBeGreaterThanOrEqual(metrics.rail.left);
        expect(metrics.box.right).toBeLessThanOrEqual(metrics.rail.right);
        expect(metrics.fontSize).toBeGreaterThanOrEqual(large ? 16.8 : 15);
        for (const line of metrics.lines) {
          expect(line.left).toBeGreaterThanOrEqual(metrics.box.left);
          expect(line.right).toBeLessThanOrEqual(metrics.box.right);
        }
      }
    }
    await accessible(page);
    await context.close();
  });
}

// New scripts reuse the unchanged baseline ink/overlap oracle, native placements,
// font sizes and inset budgets above. These platform inputs are browser models,
// not macOS WKWebView or native Windows shaping/permission acceptance.
for (const locale of newScripts) for (const theme of themes) for (const mac of [true, false]) {
  test(`${locale}/${theme}/${mac ? 'Mac' : 'non-Mac'}: public Large text in main and standalone Settings plus minimum-size setup stress`, async ({ browser }, info) => {
    test.setTimeout(180_000);
    const c = languages[locale].catalog;
    const context = await macContext(browser, info, languages[locale].system, theme, mac);
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: c['Set up later'], exact: true }).click();
    await page.getByRole('button', { name: c.Settings, exact: true }).click();
    await page.locator('#settings-tab-appearance').click();
    await page.getByRole('radio', { name: c.Large, exact: true }).check();
    const documentHandle = await page.locator('html').elementHandle();
    for (const pane of panes) {
      await page.locator(`#settings-tab-${pane}`).click();
      await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
      await layout(page, info, `batch5-large-main-settings-${pane}`);
    }
    for (const name of [c.Home, c.History, c.Dictionary]) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
      await layout(page, info, `batch5-large-main-${name}`);
    }
    await page.getByRole('button', { name: c['Add a word'], exact: true }).click();
    const opaque = 'Home — {constructor} {word} $& Whisper large-v3-turbo';
    await page.getByRole('textbox', { name: c.Word, exact: true }).fill(opaque);
    await layout(page, info, 'batch5-large-dictionary-dialog');
    await page.getByRole('button', { name: c.Save, exact: true }).click();
    await expect(page.locator('.term-row__word strong', { hasText: opaque })).toHaveText(opaque);
    await page.getByRole('button', { name: c.Home, exact: true }).click();
    await page.getByRole('button', { name: c['Resume setup'], exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    expect(await documentHandle!.evaluate(element => element === document.documentElement)).toBe(true);
    await accessible(page);
    await layout(page, info, 'batch5-large-public-resumed-setup');

    const settings = await context.newPage();
    await settings.goto('/settings.html');
    await settings.locator('#settings-tab-appearance').click();
    // Browser fallback stores are per-document; exercise its own public control.
    await settings.getByRole('radio', { name: c.Large, exact: true }).check();
    for (const pane of panes) {
      await settings.locator(`#settings-tab-${pane}`).click();
      await expect(settings.locator('html')).toHaveAttribute('data-textsize', 'large');
      await accessible(settings);
      await layout(settings, info, `batch5-large-standalone-settings-${pane}`);
    }
    for (const query of ['step=0', 'step=1&mic=denied&pack=failed', 'step=1&pack=downloading',
      'step=2&shortcut=Ctrl+Alt+PageDown', 'step=3', 'step=3&practice=tap', 'step=4']) {
      await page.goto(`/tests/fixtures/guided-preview.html?${query}&theme=${theme}`);
      // Component fixture stress uses the existing public CSS text-size input.
      // It does not claim that a navigation persisted the real provider setting.
      await page.evaluate(() => { document.documentElement.dataset.textsize = 'large'; });
      await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
      await expect(page.locator('.guided-setup')).toHaveAttribute('data-step', new URLSearchParams(query).get('step')!);
      await layout(page, info, `batch5-large-guided-${query.replace(/[^\w]/g, '-')}`);
      const footer = await page.locator('.guided-footer').boundingBox();
      expect(footer!.y + footer!.height).toBeLessThanOrEqual(621);
    }
    await context.close();
  });
}

for (const [candidate, expected] of [
  ['pa', 'pa-Guru'], ['pa-IN', 'pa-Guru'], ['pa-PK', 'pa-Arab'],
  ['pa-Guru-PK', 'pa-Guru'], ['pa-Arab-IN', 'pa-Arab'], ['PA-gUrU-pk-u-nu-guru', 'pa-Guru'],
] as const) {
  test(`Punjabi System candidate ${candidate}: main and standalone roots keep script boundary and preference`, async ({ browser }, info) => {
    const context = await macContext(browser, info, 'en-US', 'dark');
    await context.addInitScript(candidate => {
      Object.defineProperty(navigator, 'languages', { get: () => [candidate, 'en-US'], configurable: true });
    }, candidate);
    for (const path of ['/', '/settings.html']) {
      const page = await context.newPage();
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('lang', expected);
      await expect(page.locator('html')).toHaveAttribute('dir', expected === 'pa-Arab' ? 'rtl' : 'ltr');
      expect(await page.evaluate(() => localStorage.getItem('voxloom.ui-language.v1'))).toBe('system');
      await layout(page, info, `punjabi-${candidate}-${path === '/' ? 'main' : 'settings'}`);
      await page.close();
    }
    await context.close();
  });
}

async function fonts(page: Page, info: TestInfo, name: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  try {
    const { root } = await cdp.send('DOM.getDocument');
    const receipt = [];
    for (const selector of ['h1', 'h2', '.guided-hero p', '.voice-path__label', '.frow__help', '.hud-label', '.hud-caption', '.hud-clock', '.shortcut-card__message', '.nav-button > span', '.rail-settings > span']) {
      // Main keeps earlier headings mounted but hidden while setup is open.
      // Retain their receipts too; a later painted match supplies actual glyphs.
      const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
      for (const nodeId of nodeIds) receipt.push({ selector, nodeId, ...await cdp.send('CSS.getPlatformFontsForNode', { nodeId }) });
    }
    await info.attach(`${name}-fonts`, { body: JSON.stringify(receipt, null, 2), contentType: 'application/json' });
    expect(receipt.some(item => item.fonts.some(font => font.glyphCount > 0)), `${name}: actual rendered glyph fonts`).toBe(true);
  } finally {
    await cdp.detach();
  }
}
