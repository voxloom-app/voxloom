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

test('RTL history and dictionary threads remain attached to their mirrored knots', async ({ page }, info) => {
  await page.setViewportSize({ width: 640, height: 620 });
  await page.addInitScript(() => localStorage.setItem('voxloom.ui-language.v1', 'ar'));
  await page.goto('/');
  await page.locator('.guided-footer .btn.ghost').click();
  await page.locator('.nav-button').nth(1).click();
  const history = await page.locator('.history-row').evaluateAll(rows => rows.map(row => {
    const box = row.getBoundingClientRect();
    const knot = row.querySelector('.ledger-knot')!.getBoundingClientRect();
    const thread = getComputedStyle(row, '::before');
    return { thread: box.left + parseFloat(thread.left) + parseFloat(thread.width) / 2, knot: knot.left + knot.width / 2 };
  }));
  await page.locator('.nav-button').nth(2).click();
  const guide = page.locator('.dictionary-guide');
  if (!(await guide.getAttribute('open') === '')) await guide.locator('summary').click();
  const dictionary = await page.locator('.guide-steps li').evaluateAll(rows => rows.map(row => ({
    right: parseFloat(getComputedStyle(row, '::before').right), padding: getComputedStyle(row).paddingRight,
  })));
  await info.attach('mirrored-threads', { body: JSON.stringify({ history, dictionary }, null, 2), contentType: 'application/json' });
  expect(history.length).toBeGreaterThan(0);
  for (const row of history) expect(Math.abs(row.thread - row.knot), 'history thread/knot alignment').toBeLessThanOrEqual(1);
  for (const row of dictionary) expect(row.right, 'dictionary knot at inline start').toBe(0);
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
