import { expect, type Page, test, type TestInfo } from '@playwright/test';

async function textFits(page: Page, selector: string, info: TestInfo, name: string) {
  // Entrance transitions must finish before text-range geometry or screenshots.
  await page.waitForTimeout(400);
  const geometry = await page.locator(selector).evaluateAll(elements => elements.map(element => {
    const box = element.getBoundingClientRect();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const rects = [];
    let node;
    while ((node = walker.nextNode())) {
      if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only, [aria-hidden="true"].sr-only')) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      rects.push(...Array.from(range.getClientRects()).map(rect => ({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom })));
    }
    // Font ink/ranges can extend below a tight heading line box without being
    // clipped. For vertical fit use the viewport and actual clipping ancestors,
    // not the heading's own visible-overflow line box.
    const clips: { top: number; bottom: number }[] = [];
    for (let parent: Element | null = element; parent; parent = parent.parentElement) {
      if (!/(hidden|clip|auto|scroll)/.test(getComputedStyle(parent).overflowY)) continue;
      const bounds = parent.getBoundingClientRect();
      clips.push({ top: bounds.top, bottom: bounds.bottom });
    }
    return { text: element.textContent, box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom }, rects, clips,
      clipped: rects.some(rect => rect.left < box.left - 1 || rect.right > box.right + 1 || rect.top < -1 || rect.bottom > innerHeight + 1
        || clips.some(clip => rect.top < clip.top - 1 || rect.bottom > clip.bottom + 1)) };
  }));
  await info.attach(`${name}-geometry`, { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
  expect(geometry.length).toBeGreaterThan(0);
  expect(geometry.filter(item => item.clipped)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const locale of ['en', 'fr', 'es'] as const) {
  test(`${locale}: follow-up recovery and shortcut vocabulary fit the minimum window`, async ({ browser }, info) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ locale, baseURL: info.project.use.baseURL, viewport: { width: 640, height: 620 } });
    // This scenario models macOS right-side single-key setup. Pin the platform
    // before app modules load rather than inheriting the Linux CI runner's labels.
    await context.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true }));
    const page = await context.newPage();
    for (const conflict of [false, true]) {
      await page.goto(`/tests/fixtures/localized-recovery-preview.html?conflict=${conflict ? 1 : 0}`);
      const words = page.locator('.run-tag__words');
      await expect(words).toContainText(locale === 'fr' ? 'Le texte peut être copié' : locale === 'es' ? 'El texto se puede copiar' : 'Text is available');
      if (!conflict) await expect(words).toContainText('AXError -25200');
      await expect(page.locator('.toast')).toHaveCSS('opacity', '1');
      await expect(page.locator('#home-title kbd')).toHaveText(`⌥ (${locale === 'fr' ? 'droite' : locale === 'es' ? 'derecha' : 'right'})`);
      await textFits(page, '#home-title, .run-tag__words, .toast', info, `${locale}-recovery-${conflict ? 'conflict' : 'failed'}`);
    }

    await page.goto('/tests/fixtures/localized-recovery-preview.html?toast=0');
    await expect(page.locator('#home-title kbd')).toBeVisible();
    await textFits(page, '#home-title, .run-tag__words', info, `${locale}-home-unobscured`);

    // Real guided setup and recorder, on the existing synthetic setup boundary.
    await page.goto('/tests/fixtures/guided-preview.html?step=2&shortcut=AltRight');
    await expect(page.locator('.guided-setup')).toBeVisible();
    const suffix = locale === 'fr' ? 'droite' : locale === 'es' ? 'derecha' : 'right';
    await expect(page.locator('.setup-thread__ties').nth(1)).toContainText(`⌥ (${suffix})`);
    await page.locator('.shortcut-card__change').click();
    await page.keyboard.down('AltRight');
    await expect(page.locator('.shortcut-card__recorder')).toContainText(`⌥ (${suffix})`);
    await textFits(page, '.shortcut-card__recorder, .setup-thread__ties em', info, `${locale}-right-preview`);
    await page.keyboard.up('AltRight');
    await expect(page.locator('.shortcut-card__message')).toContainText(locale === 'fr' ? 'Option droite (⌥)' : locale === 'es' ? 'Opción derecha (⌥)' : 'Right Option (⌥)');
    await textFits(page, '.shortcut-card__message, .shortcut-card__link', info, `${locale}-saved`);

    // A native collision result is modeled only at the public recorder-store
    // boundary; the real card and canonical copy producers still present it.
    await page.evaluate(async () => {
      const storePath = '/src/features/settings/recorderStore.ts';
      const copyPath = '/src/features/settings/shortcutCopy.ts';
      const store = await import(storePath);
      const copy = await import(copyPath);
      store.setRecorderStatus({ kind: 'in-use', combo: 'ShiftRight', kept: 'Ctrl + Shift + Space', tone: 'error',
        text: copy.inUseText('ShiftRight', 'Ctrl + Shift + Space', true) });
    });
    await expect(page.locator('.shortcut-card__message')).toContainText(locale === 'fr' ? 'Majuscule droite (⇧)' : locale === 'es' ? 'Mayús derecha (⇧)' : 'Right Shift (⇧)');
    await expect(page.locator('.shortcut-card__message')).toContainText(locale === 'fr' ? '⌃⇧Espace' : locale === 'es' ? '⌃⇧Espacio' : '⌃⇧Space');
    await textFits(page, '.shortcut-card__message, .shortcut-card__link', info, `${locale}-collision`);
    await context.close();
  });
}
