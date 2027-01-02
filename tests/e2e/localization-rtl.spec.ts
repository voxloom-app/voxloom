import { expect, test } from '@playwright/test';

test('RTL main keeps Recall within the mirrored rail and opens its drawer toward content', async ({ page }, info) => {
  await page.setViewportSize({ width: 640, height: 620 });
  await page.addInitScript(() => localStorage.setItem('voxloom.ui-language.v1', 'ar'));
  await page.goto('/');
  await page.locator('.guided-footer .btn.ghost').click();
  const rail = await page.locator('.sidebar').boundingBox();
  const main = await page.locator('.main').boundingBox();
  const field = await page.locator('.recall__field').boundingBox();
  await page.screenshot({ path: info.outputPath('rtl-main-rail.png') });
  expect(rail!.x).toBeGreaterThan(main!.x);
  expect(field!.x).toBeGreaterThanOrEqual(rail!.x);
  expect(field!.x + field!.width).toBeLessThanOrEqual(rail!.x + rail!.width);
  await page.locator('.recall__field').focus();
  const drawer = await page.locator('.recall__sheet').boundingBox();
  expect(drawer!.x + drawer!.width).toBeLessThanOrEqual(rail!.x + 1);
});

test.describe('RTL history and dictionary threads', () => {
  test.use({ timezoneId: 'UTC' });

  // The sample records are relative to now. At 01:40 only the oldest falls on the previous day.
  for (const { time, daySizes } of [{ time: '14:00', daySizes: [6] }, { time: '01:40', daySizes: [5, 1] }]) {
    test(`remain attached to their mirrored knots (${time} UTC)`, async ({ page }, info) => {
      await page.clock.setFixedTime(new Date(`2026-11-26T${time}:00Z`));
      await page.setViewportSize({ width: 640, height: 620 });
      await page.addInitScript(() => localStorage.setItem('voxloom.ui-language.v1', 'ar'));
      await page.goto('/');
      await page.locator('.guided-footer .btn.ghost').click();
      await page.locator('.nav-button').nth(1).click();
      const history = await page.locator('.history-list').evaluateAll(days => days.map(day =>
        Array.from(day.querySelectorAll('.history-row'), row => {
          const box = row.getBoundingClientRect();
          const knot = row.querySelector('.ledger-knot')!.getBoundingClientRect();
          const thread = getComputedStyle(row, '::before');
          return {
            knot: knot.left + knot.width / 2,
            thread: thread.content === 'none' ? null : box.left + parseFloat(thread.left) + parseFloat(thread.width) / 2,
          };
        }),
      ));
      await page.locator('.nav-button').nth(2).click();
      const guide = page.locator('.dictionary-guide');
      if (!(await guide.getAttribute('open') === '')) await guide.locator('summary').click();
      const dictionary = await page.locator('.guide-steps li').evaluateAll(rows => rows.map(row => ({
        right: parseFloat(getComputedStyle(row, '::before').right), padding: getComputedStyle(row).paddingRight,
      })));
      await info.attach('mirrored-threads', { body: JSON.stringify({ history, dictionary }, null, 2), contentType: 'application/json' });
      expect(history.map(day => day.length)).toEqual(daySizes);
      for (const day of history) {
        for (const row of day) {
          if (day.length === 1) expect(row.thread, 'no connector for a single knot').toBeNull();
          else {
            expect(row.thread, 'connected history row').not.toBeNull();
            expect(Math.abs(row.thread! - row.knot), 'history thread/knot alignment').toBeLessThanOrEqual(1);
          }
        }
      }
      expect(dictionary.length).toBeGreaterThan(0);
      for (const row of dictionary) expect(row.right, 'dictionary knot at inline start').toBe(0);
    });
  }
});

test('RTL geometry: rail alignment, connected-script spacing and shortcut token order', async ({ page }, info) => {
  await page.setViewportSize({ width: 640, height: 620 });
  await page.addInitScript(() => localStorage.setItem('voxloom.ui-language.v1', 'ar'));
  await page.goto('/settings.html');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.evaluate(async () => { await document.fonts.ready; });
  const receipt = await page.evaluate(() => ({
    label: getComputedStyle(document.querySelector('.voice-path__label')!).letterSpacing,
    caps: getComputedStyle(document.querySelector('.key-combo__caps')!).direction,
    tabs: Array.from(document.querySelectorAll('[role="tab"]')).map(tab => ({ id: tab.id, x: tab.getBoundingClientRect().x })),
  }));
  await info.attach('rtl-geometry', { body: JSON.stringify(receipt, null, 2), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('rtl-settings.png') });
  expect(receipt.tabs[0].x).toBeGreaterThan(receipt.tabs[1].x);
  expect(receipt.label).toBe('normal');
  expect(receipt.caps).toBe('ltr');
});
