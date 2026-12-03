import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const locale of ['fr', 'es'] as const) {
  test(`${locale}: all guided steps and both practice modes fit the minimum main window`, async ({ browser }, info) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ locale: `${locale}-${locale === 'fr' ? 'FR' : 'ES'}`, baseURL: info.project.use.baseURL, viewport: { width: 640, height: 620 } });
    const page = await context.newPage();
    for (const query of ['step=0', 'step=1&mic=off&access=off&ready=0', 'step=1&pack=downloading', 'step=2', 'step=3', 'step=3&practice=tap', 'step=4']) {
      await page.goto(`/tests/fixtures/guided-preview.html?${query}`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('.guided-setup')).toBeVisible();
      await expect(page.getByRole('main')).toHaveAccessibleName(locale === 'fr' ? 'Configurer Voxloom' : 'Configurar Voxloom');
      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations.filter(item => item.impact === 'serious' || item.impact === 'critical')).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      const footer = await page.locator('.guided-footer').boundingBox();
      expect(footer!.y + footer!.height).toBeLessThanOrEqual(621);
      const clipped = await page.locator('.guided-footer button').evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.textContent));
      expect(clipped).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${locale}-${query.replace(/[^\w]/g, '-')}.png`) });
    }
    await context.close();
  });
}

test('a locale update does not remount or alter an open practice note', async ({ page, context }) => {
  await page.goto('/tests/fixtures/guided-preview.html?step=3');
  const field = page.getByRole('textbox', { name: 'Practice dictation field' });
  await field.fill('Home — synthetic user content');
  const original = await field.elementHandle();
  const settings = await context.newPage();
  await settings.goto('/settings.html');
  await settings.getByRole('tab', { name: /^Appearance:/ }).click();
  await settings.locator('#settings-ui-language').selectOption('fr');
  await expect(page.getByRole('textbox', { name: 'Champ de dictée d’essai' })).toHaveValue('Home — synthetic user content');
  expect(await original!.evaluate(element => element.isConnected)).toBe(true);
  await expect(page.locator('.guided-setup')).toHaveAttribute('data-step', '3');
  await settings.close();
});
