import { expect, test } from '@playwright/test';
import { STT_MODEL_CATALOG } from '../../src/services/stt/types';

for (const width of [641, 760]) {
  test(`Speech model name and Downloading badge do not overlap at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    const model = { ...STT_MODEL_CATALOG.find(({ id }) => id === 'whisper-tiny.en')!, status: 'downloading' };
    // A synthetic download already in progress; no network or native commands are issued.
    await page.addInitScript((item) => {
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          invoke: async (cmd: string) => cmd === 'stt_list_models' ? [item] : null,
          metadata: { currentWebview: { label: 'main', windowLabel: 'main' }, currentWindow: { label: 'main' } },
          transformCallback: () => 1,
          unregisterCallback: () => {},
        },
        __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      });
    }, model);
    await page.goto('/');
    await page.getByRole('button', { name: 'Set up later' }).click();
    await page.getByRole('button', { exact: true, name: 'Settings' }).click();
    await page.getByRole('tab', { name: /^Speech:/ }).click();
    const card = page.getByRole('listitem').filter({ has: page.getByRole('radio', { name: /Whisper Tiny/ }) });
    await expect(card.getByText('Downloading', { exact: true })).toBeVisible();
    const overlaps = await card.evaluate((el) => {
      const badge = el.querySelector('.badge')!.getBoundingClientRect();
      // Measure the actual text, not a grid cell that can be narrower than its contents.
      const range = document.createRange();
      range.selectNodeContents(el.querySelector('.stt-model-select > span')!);
      return [...range.getClientRects()].some((rect) => rect.left < badge.right && rect.right > badge.left
        && rect.top < badge.bottom && rect.bottom > badge.top);
    });
    expect(overlaps).toBe(false);
  });
}

for (const [width, height] of [[640, 620], [1470, 900]]) {
  test(`Settings leaves room for its controls beside the rail at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (width === 640) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'Linux x86_64' }));
    await page.goto('/');
    if (width === 640) await page.addStyleTag({ content: ':root { --font: Verdana, sans-serif !important; }' });
    await page.getByRole('button', { name: 'Set up later' }).click();
    await page.getByRole('button', { exact: true, name: 'Settings' }).click();
    await expect(page.getByRole('button', { current: 'page', name: 'Settings' })).toBeInViewport();
    await expect(page.getByRole('button', { name: /Change keys$/ })).toBeInViewport({ ratio: 1 });
    const tabs = page.getByRole('tablist', { name: 'Settings sections' });
    await tabs.getByRole('tab', { selected: true }).focus();
    for (const name of ['Microphone', 'Speech', 'Cleanup', 'Output', 'Transcripts', 'Appearance']) {
      await page.keyboard.press('ArrowRight');
      const selected = tabs.getByRole('tab', { selected: true, name: new RegExp(`^${name}:`) });
      await expect(selected).toBeFocused();
      await expect(selected).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('tabpanel', { name: new RegExp(`^${name}:`) })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}
