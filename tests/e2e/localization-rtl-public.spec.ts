import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const rtl = [['ar', 'ar-EG'], ['ur', 'ur-PK'], ['pa-Arab', 'pa-PK']] as const;
const panes = ['shortcut', 'microphone', 'speech', 'cleanup', 'transcripts', 'appearance'] as const;

async function horizontalText(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity)
      .map(animation => animation.finished.catch(() => {})));
  });
  const receipt = await page.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d')!;
    const visible = (node: Element) => node.getClientRects().length && !node.closest('[hidden], [inert], .sr-only');
    const nodes = Array.from(document.querySelectorAll('button, select, h1, h2, .voice-path__label, .voice-path__detail')).filter(visible);
    const clipped = nodes.flatMap(element => {
      const rects: { left: number; right: number }[] = [];
      if (element instanceof HTMLSelectElement) {
        const style = getComputedStyle(element);
        canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const width = canvas.measureText(element.selectedOptions[0]?.textContent ?? '').width;
        const room = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20;
        return width > room + 1 ? [{ text: element.selectedOptions[0]?.textContent, width, room }] : [];
      }
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim() || !node.parentElement || !visible(node.parentElement)) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        rects.push(...Array.from(range.getClientRects()));
      }
      const clips = [{ left: 0, right: innerWidth }];
      for (let parent: Element | null = element; parent; parent = parent.parentElement) {
        if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(parent).overflowX)) clips.push(parent.getBoundingClientRect());
      }
      return rects.some(rect => clips.some(clip => rect.left < clip.left - 1 || rect.right > clip.right + 1))
        ? [{ text: element.textContent, width: element.clientWidth, room: 0 }] : [];
    });
    return { count: nodes.length, clipped, width: document.documentElement.scrollWidth, viewport: innerWidth };
  });
  expect(receipt.count).toBeGreaterThan(0);
  expect(receipt.width).toBeLessThanOrEqual(receipt.viewport + 1);
  expect(receipt.clipped).toEqual([]);
}

for (const [locale, system] of rtl) for (const colorScheme of ['dark', 'light'] as const) for (const mac of [true, false]) {
  test(`${locale}/${colorScheme}/${mac ? 'Mac' : 'non-Mac'}: production RTL roots, public Large text, live draft and persisted picker`, async ({ browser }, info) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, locale: system, colorScheme, viewport: { width: 640, height: 620 } });
    await context.addInitScript(mac => Object.defineProperty(navigator, 'platform', { value: mac ? 'MacIntel' : 'Win32', configurable: true }), mac);
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('body')).toHaveAttribute('data-appearance-resolved', colorScheme);
    await horizontalText(page);
    await page.locator('.guided-footer .btn.ghost').click();
    for (const index of [0, 1, 2]) {
      await page.locator('.nav-button').nth(index).click();
      await horizontalText(page);
    }
    await page.locator('.dictionary-stage .btn.primary').click();
    const draft = page.locator('#dictionary-word');
    const opaque = 'Home — العربية {constructor} $& v1.2';
    await draft.fill(opaque);
    await expect(draft).toHaveAttribute('dir', 'auto');
    await expect(draft).toHaveCSS('direction', 'ltr');
    const handle = await draft.elementHandle();
    const settings = await context.newPage();
    await settings.goto('/settings.html');
    await expect(settings.locator('body')).toHaveAttribute('data-appearance-resolved', colorScheme);
    await settings.locator('#settings-tab-appearance').click();
    const picker = settings.locator('#settings-ui-language');
    await expect(picker).toHaveValue('system');
    await expect(picker.locator('option')).toHaveCount(22);
    await picker.focus();
    await picker.selectOption('en');
    await expect(picker).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(draft).toHaveValue(opaque);
    expect(await handle!.evaluate(node => node === document.querySelector('#dictionary-word'))).toBe(true);
    await picker.selectOption(locale);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(draft).toHaveValue(opaque);
    // Complete the same synthetic draft, then exercise Large text through the
    // main document's own public control (browser stores are per-document).
    await page.locator('.editor-actions button[type="submit"]').click();
    await expect(page.locator('.term-row__word strong', { hasText: opaque })).toHaveText(opaque);
    await page.locator('.rail-settings').click();
    await page.locator('#settings-tab-appearance').click();
    await page.locator('[aria-labelledby="settings-text-size-label"] [role="radio"]').last().check();
    for (const pane of panes) {
      await page.locator(`#settings-tab-${pane}`).click();
      await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
      await horizontalText(page);
    }
    for (const index of [0, 1, 2]) {
      await page.locator('.nav-button').nth(index).click();
      await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
      await horizontalText(page);
    }
    await page.locator('.nav-button').first().click();
    const documentHandle = await page.locator('html').elementHandle();
    await page.locator('.main > .banner .btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-textsize', 'large');
    expect(await documentHandle!.evaluate(node => node === document.documentElement)).toBe(true);
    await horizontalText(page);
    await page.screenshot({ path: info.outputPath(`${locale}-${colorScheme}-${mac}-large-resumed-setup.png`) });
    await expect(settings.locator('h1')).not.toHaveText('Settings');
    await settings.locator('[aria-labelledby="settings-text-size-label"] [role="radio"]').last().check();
    await expect(settings.locator('html')).toHaveAttribute('data-textsize', 'large');
    for (const pane of panes) {
      await settings.locator(`#settings-tab-${pane}`).click();
      await expect(settings.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(settings.locator(`#settings-panel-${pane}`)).toBeVisible();
      await horizontalText(settings);
    }
    await settings.locator('#settings-tab-speech').click();
    await settings.keyboard.press('ArrowLeft');
    await expect(settings.locator('#settings-tab-cleanup')).toBeFocused();
    await settings.keyboard.press('ArrowRight');
    await expect(settings.locator('#settings-tab-speech')).toBeFocused();
    const axe = await new AxeBuilder({ page: settings }).analyze();
    expect(axe.violations.filter(item => item.impact === 'serious' || item.impact === 'critical')).toEqual([]);
    await settings.screenshot({ path: info.outputPath(`${locale}-${colorScheme}-${mac}-large-settings.png`) });
    await settings.reload();
    await expect(settings.locator('html')).toHaveAttribute('lang', locale);
    await settings.locator('#settings-tab-appearance').click();
    await expect(picker).toHaveValue(locale);
    await context.close();
  });
}
