import AxeBuilder from '@axe-core/playwright';
import { expect, type Browser, type Page, test, type TestInfo } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { ja } from '../../src/i18n/locales/ja';
import { ko } from '../../src/i18n/locales/ko';
import { zhHans } from '../../src/i18n/locales/zh-Hans';
import { zhHant } from '../../src/i18n/locales/zh-Hant';
import { OVERLAY_LISTEN_PLACEMENT, OVERLAY_RESULT_PLACEMENT } from '../../src/services/shortcut/constants';
import { emit, openOverlay } from '../fixtures/hudDriver';

// Catalogs dispatch to the real controls; these independent labels also catch a
// wrong catalog/root. Geometry and dispatch do not establish translation quality.
const languages = {
  ja: { catalog: ja, system: 'ja-JP', settings: ja.Settings, home: ja.Home, history: ja.History, dictionary: ja.Dictionary, appearance: ja.Appearance, copied: ja.Copied, setup: ja['Set up Voxloom'] },
  ko: { catalog: ko, system: 'ko-KR', settings: ko.Settings, home: ko.Home, history: ko.History, dictionary: ko.Dictionary, appearance: ko.Appearance, copied: ko.Copied, setup: ko['Set up Voxloom'] },
  'zh-Hans': { catalog: zhHans, system: 'zh-CN', settings: zhHans.Settings, home: zhHans.Home, history: zhHans.History, dictionary: zhHans.Dictionary, appearance: zhHans.Appearance, copied: zhHans.Copied, setup: zhHans['Set up Voxloom'] },
  'zh-Hant': { catalog: zhHant, system: 'zh-TW', settings: zhHant.Settings, home: zhHant.Home, history: zhHant.History, dictionary: zhHant.Dictionary, appearance: zhHant.Appearance, copied: zhHant.Copied, setup: zhHant['Set up Voxloom'] },
} as const;
type Locale = keyof typeof languages;
const locales = Object.keys(languages) as Locale[];
const themes = ['dark', 'light'] as const;
const panes = ['shortcut', 'microphone', 'speech', 'cleanup', 'transcripts', 'appearance'] as const;
const opaqueWord = '日本語 한국어 简体 繁體 {constructor} $&';

async function macContext(browser: Browser, info: TestInfo, locale: string, colorScheme: 'dark' | 'light') {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, locale, colorScheme, viewport: { width: 640, height: 620 } });
  // Pin before modules load: Linux CI must not silently test Alt instead of ⌥.
  await context.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true }));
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
      element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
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
      return { tag: element.tagName, text: selected?.text ?? element.textContent?.trim(), box: bounds(box), rects, clips, selected,
        clipped: (selected ? selected.width > selected.available + 1 : false) || rects.some(rect =>
          clips.some(clip =>
            (clip.x && (rect.left < clip.left - 1 || rect.right > clip.right + 1)) ||
            (clip.y && (rect.top < clip.top - 1 || rect.bottom > clip.bottom + 1)))) };
    });
    for (const { element, top, left } of saved) { element.scrollTop = top; element.scrollLeft = left; }
    const controls = Array.from(document.querySelectorAll('button, select, input:not([type="radio"]):not([type="checkbox"]), textarea'))
      .filter(visible).map(element => ({ element, box: element.getBoundingClientRect() }));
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
  await writeFile(info.outputPath(`${name}-geometry.json`), JSON.stringify(geometry, null, 2));
  await fonts(page, info, name);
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

for (const locale of locales) {
  for (const theme of themes) {
    test(`${locale}/${theme}: minimum main pages and all six main/standalone Settings panes`, async ({ browser }, info) => {
      test.setTimeout(180_000);
      const labels = languages[locale];
      const c = labels.catalog;
      const context = await macContext(browser, info, labels.system, theme);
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
      await page.getByRole('button', { name: c['Open keyboard shortcuts'], exact: true }).click();
      const help = page.getByRole('dialog', { name: c['Keyboard shortcuts'], exact: true });
      await expect(help).toBeVisible();
      await expect(help.locator('.window-keys__numbers li span')).toHaveText([labels.home, labels.history, labels.dictionary, labels.settings]);
      for (const mode of ['Hold to talk', 'Hands-free'] as const) {
        await help.getByRole('radio', { name: c[mode], exact: true }).check();
        await layout(page, info, `keyboard-help-${mode}`, '.overlay button, .overlay h2, .overlay h3, .overlay p, .overlay small, .gesture-score__cue, .gesture-score__label, .window-keys__numbers span');
      }
      await page.keyboard.press('Escape');
      await expect(help).toHaveCount(0);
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
      for (const value of ['system', 'en', 'fr', 'es', 'de', 'it', 'pt-BR', 'ja', 'ko', 'zh-Hans', 'zh-Hant']) {
        await expect(picker.locator(`option[value="${value}"]`)).toHaveCount(1);
        await picker.selectOption(value);
        await layout(page, info, `picker-selected-${value}`, '#settings-ui-language');
      }
      await picker.focus();
      await picker.selectOption(locale);
      await expect(picker).toBeFocused();
      await layout(page, info, 'main-picker-explicit');
      await page.getByRole('button', { name: labels.dictionary, exact: true }).click();
      await expect(page.locator('.term-row__word strong', { hasText: opaqueWord })).toHaveText(opaqueWord);

      const settings = await context.newPage();
      await settings.setViewportSize({ width: 760, height: 660 });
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

    test(`${locale}/${theme}: guided steps 0–4, permission/download recovery and both practice modes`, async ({ browser }, info) => {
      test.setTimeout(180_000);
      const labels = languages[locale];
      const context = await macContext(browser, info, labels.system, theme);
      const page = await context.newPage();
      const variants = ['step=0', 'step=1&mic=off&access=off&ready=0', 'step=1&mic=denied&pack=failed',
        'step=1&pack=downloading', 'step=2', 'step=2&shortcut=Ctrl+Alt+PageDown', 'step=3', 'step=3&practice=tap', 'step=4'];
      for (const query of variants) {
        await page.goto(`/tests/fixtures/guided-preview.html?${query}&theme=${theme}`);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('html')).toHaveAttribute('data-appearance-resolved', theme);
        await expect(page.getByRole('main')).toHaveAccessibleName(labels.setup);
        await expect(page.locator('.guided-setup')).toHaveAttribute('data-step', new URLSearchParams(query).get('step')!);
        await accessible(page);
        await layout(page, info, `guided-${query.replace(/[^\w]/g, '-')}`);
        if (query === 'step=0') await expect(page.getByText('Meet me at noon.', { exact: true })).toBeVisible();
        if (query === 'step=3' || query === 'step=3&practice=tap') {
          await expect(page.locator('.practice-note textarea')).toHaveAttribute('placeholder', new RegExp(query.includes('tap') ? 'Now I can speak hands-free\\.' : 'My first words with Voxloom\\.'));
        }
        const footer = await page.locator('.guided-footer').boundingBox();
        expect(footer!.y + footer!.height).toBeLessThanOrEqual(621);
      }
      await context.close();
    });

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
        await expect(page.locator('.run-tag__words')).toContainText(c['Text is available for manual Copy from the last transcript below (History Copy works when retention is on).']);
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

test('ja → ko → zh-Hans → zh-Hant: live roots preserve picker focus, dictionary draft, practice field and relaunch hint', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const context = await macContext(browser, info, 'en-US', 'dark');
  const main = await context.newPage();
  await main.goto('/');
  await main.getByRole('button', { name: 'Set up later', exact: true }).click();
  await main.getByRole('button', { name: 'Dictionary', exact: true }).click();
  await main.getByRole('button', { name: 'Add a word', exact: true }).click();
  const word = main.getByRole('textbox', { name: 'Word', exact: true });
  await word.fill(opaqueWord);
  await main.getByRole('button', { name: 'Save', exact: true }).click();
  await main.getByRole('button', { name: 'Add a word', exact: true }).click();
  await word.fill('日本語 한국어 简体 繁體 — {constructor} $&');
  await word.focus();
  const originalWord = await word.elementHandle();
  const practice = await context.newPage();
  await practice.goto('/tests/fixtures/guided-preview.html?step=3');
  const note = practice.getByRole('textbox', { name: 'Practice dictation field' });
  await note.fill('日本語 한국어 简体 繁體 — synthetic practice {constructor} $&');
  await note.focus();
  const originalNote = await note.elementHandle();
  const settings = await context.newPage();
  await settings.setViewportSize({ width: 760, height: 660 });
  await settings.goto('/settings.html');
  await settings.locator('#settings-tab-appearance').click();
  const picker = settings.locator('#settings-ui-language');
  for (const locale of locales) {
    const c = languages[locale].catalog;
    await picker.focus();
    await picker.selectOption(locale);
    await expect(picker).toBeFocused();
    for (const root of [main, practice, settings]) await expect(root.locator('html')).toHaveAttribute('lang', locale);
    await expect(settings.getByRole('heading', { name: languages[locale].settings, exact: true })).toBeVisible();
    await expect(settings).toHaveTitle(languages[locale].appearance);
    const draft = main.getByRole('textbox', { name: c.Word, exact: true });
    await expect(draft).toHaveValue('日本語 한국어 简体 繁體 — {constructor} $&');
    await expect(draft).toBeFocused();
    expect(await originalWord!.evaluate(element => element.isConnected)).toBe(true);
    await expect(practice.locator('.guided-setup')).toHaveAttribute('data-step', '3');
    await expect(practice.getByRole('textbox', { name: c['Practice dictation field'] })).toHaveValue('日本語 한국어 简体 繁體 — synthetic practice {constructor} $&');
    await expect(practice.getByRole('textbox', { name: c['Practice dictation field'] })).toBeFocused();
    expect(await originalNote!.evaluate(element => element.isConnected)).toBe(true);
    await layout(settings, info, `live-picker-${locale}`);
    expect(await settings.evaluate(() => localStorage.getItem('voxloom.ui-language.v1'))).toBe(locale);
    await settings.reload();
    await expect(settings.locator('html')).toHaveAttribute('lang', locale);
    await settings.locator('#settings-tab-appearance').click();
    await expect(picker).toHaveValue(locale);
  }
  await main.getByRole('button', { name: zhHant.Cancel, exact: true }).click();
  await expect(main.locator('.term-row__word strong', { hasText: opaqueWord })).toHaveText(opaqueWord);
  await main.reload();
  await expect(main.locator('html')).toHaveAttribute('lang', 'zh-Hant');
  await expect(main.getByRole('main')).toHaveAccessibleName(languages['zh-Hant'].setup);
  await layout(main, info, 'relaunch-zh-Hant');
  const relaunched = await context.newPage();
  await relaunched.goto('/settings.html');
  await expect(relaunched.locator('html')).toHaveAttribute('lang', 'zh-Hant');
  await relaunched.locator('#settings-tab-appearance').click();
  await expect(relaunched.locator('#settings-ui-language')).toHaveValue('zh-Hant');
  await context.close();
});

for (const theme of themes) {
  test(`${theme}: providerless production HUD accepts ja/ko/zh-Hans/zh-Hant metadata at native placements without gaining native authority`, async ({ browser }, info) => {
    test.setTimeout(90_000);
    const context = await macContext(browser, info, 'en-US', theme);
    const page = await context.newPage();
    await openOverlay(page);
    await page.clock.install(); // Keep time running so entrance animations settle.
    // Instrument only the fixture's existing invoke boundary; no native API runs.
    await page.evaluate(() => {
      const target = window as unknown as { __TAURI_INTERNALS__: { invoke: (...args: unknown[]) => Promise<unknown> }; __expansionInvokes: string[] };
      target.__expansionInvokes = [];
      const invoke = target.__TAURI_INTERNALS__.invoke;
      target.__TAURI_INTERNALS__.invoke = (...args) => { target.__expansionInvokes.push(String(args[0])); return invoke(...args); };
    });
    for (const locale of locales) {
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
        await expect(page.locator('.hud-label')).toHaveText(c[source].replace('{paste}', '⌘V'));
        if (result === 'copied') await expect(page.getByRole('status')).toHaveText(c['Copied. Press {paste} to paste'].replace('{paste}', c['Command V']));
        await expect(page.locator('.hud-label')).toHaveCSS('opacity', '1');
        await expect(page.locator('.hud-label')).toHaveCSS('transform', 'none');
        await layout(page, info, `hud-${locale}-${result}`, '.hud-label');
        const insets = await page.locator('.hud-label').evaluate(element => {
          const range = document.createRange(); range.selectNodeContents(element);
          const words = range.getBoundingClientRect();
          const capsule = element.parentElement!.getBoundingClientRect();
          return { text: element.textContent, words: { left: words.left, right: words.right, width: words.width }, viewport: { width: innerWidth, height: innerHeight }, left: words.left - capsule.left, right: capsule.right - words.right, leftEdge: capsule.left, rightEdge: capsule.right };
        });
        await writeFile(info.outputPath(`hud-${locale}-${result}-insets.json`), JSON.stringify(insets, null, 2));
        expect.soft(insets.left, `${locale}/${result}: start inset`).toBeGreaterThanOrEqual(20);
        expect.soft(insets.right, `${locale}/${result}: end inset`).toBeGreaterThanOrEqual(20);
        expect.soft(insets.leftEdge).toBeGreaterThanOrEqual(4);
        expect.soft(insets.rightEdge).toBeLessThanOrEqual(OVERLAY_RESULT_PLACEMENT.width - 4);
        await expect(page.getByRole('status')).toHaveCount(1);
        await expect(page.locator('.hud-capsule')).toHaveCSS('background-color', 'rgb(5, 6, 6)');
      }
      await emit(page, 'overlay:waveform', { locale, waveform: 'result-copied', result: 'copied' });
      await emit(page, 'ui:locale', { locale });
      await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'result-copied');
      await emit(page, 'ui:locale', { locale: '<invalid>' });
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await page.setViewportSize(OVERLAY_LISTEN_PLACEMENT);
      await emit(page, 'overlay:waveform', { locale, waveform: 'speaking' });
      await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'speaking');
      await expect(page).toHaveTitle(c['Voxloom dictation']);
      // The production listening capsule deliberately has no text/help controls.
      await expect(page.locator('.hud-help, button, select')).toHaveCount(0);
      await expect(page.getByRole('status')).toHaveCount(1);
      await expect(page.getByRole('status')).toHaveText('');
      await page.screenshot({ path: info.outputPath(`hud-${locale}-listening.png`) });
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
          return { caption, clock, gap: clock.left - caption.right, viewport: { width: innerWidth, height: innerHeight } };
        });
        await writeFile(info.outputPath(`hud-${locale}-processing-${seconds}s-clearance.json`), JSON.stringify(clearance, null, 2));
        expect(clearance.clock.text).toBe(text);
        expect.soft(clearance.gap, `${locale}/${text}: caption/clock clearance`).toBeGreaterThan(0);
        // Both readouts are settled; don't spend the 0:02 measurement waiting
        // on unrelated animations while this deliberately running clock ticks.
        await layout(page, info, `hud-${locale}-processing-${seconds}s`, '.hud-caption, .hud-clock', false);
        await expect(page.getByRole('status')).toHaveCount(1);
        await expect(page.getByRole('status')).toHaveText(c.Transcribing);
        await expect(page.locator('.hud-help, button, select')).toHaveCount(0);
      }
    }
    await page.setViewportSize(OVERLAY_RESULT_PLACEMENT);
    await emit(page, 'overlay:waveform', { locale: 'ja', waveform: 'result-copied', result: 'copied' });
    for (const locale of locales) {
      await emit(page, 'ui:locale', { locale });
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'result-copied');
      await expect(page.locator('.hud-label')).toHaveText(languages[locale].catalog['Copied · {paste} to paste'].replace('{paste}', '⌘V'));
      await expect(page.getByRole('status')).toHaveText(languages[locale].catalog['Copied. Press {paste} to paste'].replace('{paste}', languages[locale].catalog['Command V']));
    }
    expect(await page.evaluate(() => (window as unknown as { __expansionInvokes: string[] }).__expansionInvokes)).toEqual([]);
    await context.close();
  });
}

async function fonts(page: Page, info: TestInfo, name: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const receipt = [];
  for (const selector of ['h1', 'h2', '.guided-hero p', '.voice-path__label', '.frow__help', '.hud-label', '.hud-caption']) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) continue;
    const result = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    receipt.push({ selector, ...result });
  }
  await writeFile(info.outputPath(`${name}-fonts.json`), JSON.stringify(receipt, null, 2));
  await cdp.detach();
}

for (const [system, expected] of [
  ['zh-TW', 'zh-Hant'], ['zh-HK', 'zh-Hant'], ['zh-MO', 'zh-Hant'],
  ['zh-CN', 'zh-Hans'], ['zh-SG', 'zh-Hans'],
  ['zh-Hans-TW', 'zh-Hans'], ['zh-Hant-CN', 'zh-Hant'],
] as const) {
  test(`regional System ${system}: script precedence and explicit choices`, async ({ browser }, info) => {
    const context = await macContext(browser, info, system, 'dark');
    const page = await context.newPage();
    await page.goto('/settings.html');
    await expect(page.locator('html')).toHaveAttribute('lang', expected);
    await page.locator('#settings-tab-appearance').click();
    const picker = page.locator('#settings-ui-language');
    await expect(picker).toHaveValue('system');
    for (const locale of locales) {
      await picker.selectOption(locale);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(picker).toHaveValue(locale);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await page.locator('#settings-tab-appearance').click();
    }
    await picker.selectOption('system');
    await expect(page.locator('html')).toHaveAttribute('lang', expected);
    await context.close();
  });
}

for (const locale of locales) for (const theme of themes) {
  test(`${locale}/${theme}: finite serif font stress and public Large text critical panes`, async ({ browser }, info) => {
    test.setTimeout(120_000);
    const context = await macContext(browser, info, languages[locale].system, theme);
    const page = await context.newPage();
    await page.setViewportSize({ width: 760, height: 660 });
    await page.goto('/settings.html');
    // Local serif CJK fallback is finite stress, not proof of Linux font rendering.
    await page.addStyleTag({ content: ':root, html, body { --font: "Songti SC", "Songti TC", "Hiragino Mincho ProN", serif !important; }' });
    for (const pane of ['shortcut', 'speech', 'appearance']) {
      await page.locator(`#settings-tab-${pane}`).click();
      await layout(page, info, `serif-settings-${pane}`);
    }
    await page.getByRole('radio', { name: languages[locale].catalog.Large, exact: true }).check();
    await layout(page, info, 'large-settings-appearance');
    for (const pane of ['shortcut', 'speech']) {
      await page.locator(`#settings-tab-${pane}`).click();
      await layout(page, info, `large-settings-${pane}`);
    }
    await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    // Browser settings stores are per-document in memory. Set Large through
    // the main root's real control before reopening setup; navigation is not persistence.
    await page.setViewportSize({ width: 640, height: 620 });
    await page.goto('/');
    const c = languages[locale].catalog;
    await page.getByRole('button', { name: c['Set up later'], exact: true }).click();
    await page.getByRole('button', { name: c.Settings, exact: true }).click();
    await page.locator('#settings-tab-appearance').click();
    await page.getByRole('radio', { name: c.Large, exact: true }).check();
    await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    await layout(page, info, 'large-main-settings-appearance');
    await page.getByRole('button', { name: c.Home, exact: true }).click();
    await page.getByRole('button', { name: c['Resume setup'], exact: true }).click();
    await expect(page.getByRole('main')).toHaveAccessibleName(languages[locale].setup);
    await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    await expect(page.getByRole('button', { name: c['Start setup →'], exact: true })).toBeDisabled();
    await layout(page, info, 'large-main-setup');
    for (const query of ['step=1&mic=denied&pack=failed', 'step=2&shortcut=Ctrl+Alt+PageDown', 'step=3&practice=tap']) {
      await page.goto(`/tests/fixtures/guided-preview.html?${query}&theme=${theme}`);
      await page.addStyleTag({ content: ':root, html, body { --font: "Songti SC", "Songti TC", "Hiragino Mincho ProN", serif !important; }' });
      await layout(page, info, `serif-guided-${query.replace(/[^\w]/g, '-')}`);
    }
    await context.close();
  });
}
