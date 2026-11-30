import { expect, type Page, test, type TestInfo } from '@playwright/test';
import { validateWord } from '../../src/domain/dictionary';

async function openDictionary(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Set up later', exact: true }).click();
  await page.getByRole('button', { name: 'Dictionary', exact: true }).click();
}

async function openAdd(page: Page, word: string) {
  await page.getByRole('button', { name: 'Add a word', exact: true }).click();
  await page.getByRole('textbox', { name: 'Word', exact: true }).fill(word);
}

async function recordEditor(page: Page, testInfo: TestInfo, name: string) {
  const geometry = await page.locator('.overlay__panel').evaluate((panel) => {
    const box = (element: Element) => {
      const { bottom, height, left, right, top, width } = element.getBoundingClientRect();
      return { bottom, height, left, right, top, width };
    };
    const error = panel.querySelector<HTMLElement>('[role="alert"]')!;
    return {
      panel: { ...box(panel), clientHeight: panel.clientHeight, clientWidth: panel.clientWidth, scrollHeight: panel.scrollHeight, scrollWidth: panel.scrollWidth },
      error: { ...box(error), clientHeight: error.clientHeight, scrollHeight: error.scrollHeight },
      controls: [...panel.querySelectorAll('input, .editor-actions button')].map((element) => {
        const bounds = box(element);
        const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2);
        return { ...bounds, hit: hit === element || element.contains(hit) };
      }),
      viewport: { height: innerHeight, width: innerWidth },
    };
  });
  await testInfo.attach(`${name}-geometry`, { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
  return geometry;
}

for (const viewport of [{ height: 620, width: 640 }, { height: 760, width: 1120 }]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`rename returns to the row action at ${viewport.width}x${viewport.height} ${colorScheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await openDictionary(page);
      const original = page.getByRole('button', { name: 'Edit JSON', exact: true });
      await original.click();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(original).toBeFocused();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Escape');
      await expect(original).toBeFocused();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await expect(original).toBeFocused();
      await page.keyboard.press('Enter');
      await page.getByRole('textbox', { name: 'Word', exact: true }).fill('JSONplus');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await testInfo.attach('rename-focus', { body: JSON.stringify(await page.evaluate(() => ({
        activeTag: document.activeElement?.tagName,
        activeLabel: document.activeElement?.getAttribute('aria-label'),
        rootInert: document.querySelector<HTMLElement>('#root')?.inert,
      }))), contentType: 'application/json' });
      await page.screenshot({ path: testInfo.outputPath('after-rename.png') });
      await expect(page.getByRole('button', { name: 'Edit JSONplus', exact: true })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Delete JSONplus', exact: true })).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('textbox', { name: 'Word', exact: true })).toHaveValue('JSONplus');
      await page.keyboard.press('Escape');
      const longWord = 'Z'.repeat(8192);
      expect(validateWord(longWord, []).ok).toBe(true);
      await page.getByRole('button', { name: 'Edit JSONplus', exact: true }).click();
      await page.getByRole('textbox', { name: 'Word', exact: true }).fill(longWord);
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      const longEdit = page.getByRole('button', { name: `Edit ${longWord}`, exact: true });
      await expect(longEdit).toBeFocused();
      await expect(longEdit).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath('after-long-rename.png') });
      await page.keyboard.press('Enter');
      await expect(page.getByRole('textbox', { name: 'Word', exact: true })).toHaveValue(longWord);
      await page.keyboard.press('Escape');
      await expect(longEdit).toBeFocused();
    });

    test(`filtered rename uses a stable Dictionary fallback at ${viewport.width}x${viewport.height} ${colorScheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await openDictionary(page);
      const search = page.getByRole('searchbox', { name: 'Search dictionary', exact: true });
      await search.fill('JSON');
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Edit JSON', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      await page.getByRole('textbox', { name: 'Word', exact: true }).fill('Hidden replacement');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await testInfo.attach('filtered-rename-focus', { body: JSON.stringify(await page.evaluate(() => ({
        activeTag: document.activeElement?.tagName,
        activeText: document.activeElement?.textContent,
      }))), contentType: 'application/json' });
      await page.screenshot({ path: testInfo.outputPath('after-filtered-rename.png') });
      const add = page.getByRole('button', { name: 'Add a word', exact: true });
      await expect(add).toBeFocused();
      await expect(add).toBeInViewport();
      await expect(search).toHaveValue('JSON');
      await expect(page.getByText('No words found.', { exact: true })).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(search).toBeFocused();
      await search.fill('Hidden replacement');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('textbox', { name: 'Word', exact: true })).toHaveValue('Hidden replacement');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Edit Hidden replacement', exact: true })).toBeFocused();
    });

    test(`duplicate errors keep all controls inside the sheet at ${viewport.width}x${viewport.height} ${colorScheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await openDictionary(page);
      // No saved-spelling length cap exists. These are bounded valid samples,
      // not maxima; all data enters through the real memory-only preview UI.
      for (const length of [32, 64, 8192]) {
        const word = 'A'.repeat(length);
        expect(validateWord(word, [])).toEqual({ ok: true, word });
        await openAdd(page, word);
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await expect(page.getByRole('button', { name: `Edit ${word}`, exact: true })).toHaveCount(1);
        await openAdd(page, word);
        const field = page.getByRole('textbox', { name: 'Word', exact: true });
        await page.keyboard.press('Enter');
        await expect(field).toHaveValue(word);
        await expect(field).toHaveAttribute('aria-invalid', 'true');
        await expect(field).toHaveAccessibleDescription(`${word} is already in your dictionary.`);
        const geometry = await recordEditor(page, testInfo, `duplicate-${length}`);
        expect.soft(geometry.panel.scrollWidth, 'error must not widen the form').toBeLessThanOrEqual(geometry.panel.clientWidth + 1);
        expect.soft(geometry.panel.scrollHeight, 'error must not push actions below the visible panel').toBeLessThanOrEqual(geometry.panel.clientHeight + 1);
        for (const control of geometry.controls) {
          expect.soft(control.left).toBeGreaterThanOrEqual(geometry.panel.left);
          expect.soft(control.right).toBeLessThanOrEqual(geometry.panel.right);
          expect.soft(control.top).toBeGreaterThanOrEqual(geometry.panel.top);
          expect.soft(control.bottom).toBeLessThanOrEqual(Math.min(geometry.panel.bottom, viewport.height));
          expect.soft(control.hit, 'control center must be pointer-reachable').toBe(true);
        }
        await page.keyboard.press('Tab');
        if (geometry.error.scrollHeight > geometry.error.clientHeight) {
          // Chromium makes a scrollable error keyboard-reachable. Its full
          // contents remain available before continuing to the action row.
          const error = page.getByRole('alert');
          await expect(error).toBeFocused();
          await page.keyboard.press('End');
          await expect.poll(() => error.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
          await page.keyboard.press('Tab');
        }
        await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: 'Add a word', exact: true })).toBeFocused();
      }
    });
  }
}
