import { expect, type Locator, test } from '@playwright/test';

test.use({ timezoneId: 'America/New_York' });

// Pasted ties Inserted's knot (2026-11-29): the same solid green wherever knots appear, while
// the words still say Pasted. The stock records hold Inserted and Pasted dictations.
const tie = (knot: Locator) => knot.evaluate((el) => {
  const style = getComputedStyle(el);
  return { background: style.backgroundColor, border: `${style.borderTopWidth} ${style.borderTopStyle}`, radius: style.borderRadius };
});

for (const colorScheme of ['dark', 'light'] as const) {
  test(`Pasted ties Inserted's green knot on History, Home and Recall (${colorScheme})`, async ({ page }) => {
    const green = colorScheme === 'dark' ? 'rgb(127, 240, 122)' : 'rgb(20, 102, 41)';
    const solid = { background: green, border: '0px none', radius: '50%' };
    await page.setViewportSize({ height: 760, width: 1120 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date('2026-11-26T14:00:00-05:00'));
    await page.goto('/');
    await page.getByRole('button', { name: 'Set up later' }).click();

    // Home: the Earlier rows and their key tie both alike; the key still names each in words.
    const earlier = page.getByRole('region', { name: 'Earlier dictations' });
    for (const status of ['inserted', 'pasted']) {
      expect(await tie(earlier.locator(`.recent-row[data-status="${status}"] > .knot`).first()), `Earlier ${status}`).toEqual(solid);
      expect(await tie(earlier.locator(`.earlier__key .knot[data-status="${status}"]`)), `key ${status}`).toEqual(solid);
    }
    await expect(earlier.locator('.recent-row[data-status="pasted"] .sr-only')).toHaveText('Pasted');
    await expect(earlier.locator('.earlier__key > span[data-status="pasted"]')).toHaveText(/^\d+ pasted$/);
    // The weft's knot (an Inserted pick here) ties the same when its pick is Pasted.
    const weft = page.locator('.pick__weft > .knot');
    await expect(weft).toHaveAttribute('data-status', 'inserted');
    const inserted = await tie(weft);
    await weft.evaluate((el) => { el.dataset.status = 'pasted'; });
    expect(await tie(weft)).toEqual(inserted);
    expect(inserted.background).toBe(green);

    // History: Pasted rows' knots match the Inserted rows', and the time button says Pasted.
    await page.getByRole('button', { name: 'History', exact: true }).click();
    for (const status of ['inserted', 'pasted']) {
      expect(await tie(page.locator(`.history-row[data-status="${status}"] .ledger-knot`).first()), `History ${status}`).toEqual(solid);
    }
    const stamp = page.locator('.history-row[data-status="pasted"]').first().getByRole('button', { name: /^Recording details/ });
    await expect(stamp).toHaveAccessibleName(/, Pasted$/);

    // Recall: the list's knots, with the row's surface behind them.
    await page.getByRole('combobox', { name: 'Recall what you said' }).click();
    const results = page.getByRole('listbox', { name: 'Recall results' });
    await expect(results).toBeVisible();
    const recall = (status: string) => tie(results.locator(`.recall__opt[data-status="${status}"] .recall__knot`).first());
    expect(await recall('pasted')).toEqual(await recall('inserted'));
    expect((await recall('pasted')).background).toBe(green);
    await expect(results.locator('.recall__opt[data-status="pasted"]').first()).toHaveText(/, pasted$/);
  });
}
