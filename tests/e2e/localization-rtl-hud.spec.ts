import { expect, test } from '@playwright/test';
import { OVERLAY_LISTEN_PLACEMENT, OVERLAY_RESULT_PLACEMENT } from '../../src/services/shortcut/constants';
import { emit, openOverlay } from '../fixtures/hudDriver';

for (const locale of ['ar', 'ur', 'pa-Arab']) for (const colorScheme of ['dark', 'light'] as const) for (const mac of [true, false]) {
  test(`${locale}/${colorScheme}/${mac ? 'Mac' : 'non-Mac'}: mirrored providerless HUD at native sizes, every result and delayed clock`, async ({ browser }, info) => {
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, colorScheme });
    await context.addInitScript(mac => Object.defineProperty(navigator, 'platform', { value: mac ? 'MacIntel' : 'Win32', configurable: true }), mac);
    const page = await context.newPage();
    await openOverlay(page);
    await page.clock.install();
    await page.evaluate(() => {
      const target = window as unknown as { __TAURI_INTERNALS__: { invoke: (...args: unknown[]) => Promise<unknown> }; __rtlInvokes: string[] };
      target.__rtlInvokes = [];
      const invoke = target.__TAURI_INTERNALS__.invoke;
      target.__TAURI_INTERNALS__.invoke = (...args) => { target.__rtlInvokes.push(String(args[0])); return invoke(...args); };
    });
    await page.setViewportSize(OVERLAY_RESULT_PLACEMENT);
    for (const [waveform, result] of [['result-copied', 'copied'], ['result-unverified', 'maybe-copied'],
      ['result-failed', 'insert-failed'], ['result-failed', 'transcribe-failed']] as const) {
      await emit(page, 'overlay:waveform', { locale, waveform, result });
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.locator('.hud-label')).toHaveCSS('opacity', '1');
      await page.evaluate(async () => { await document.fonts.ready; });
      const geometry = await page.locator('.hud-label').evaluate(node => {
        const range = document.createRange(); range.selectNodeContents(node);
        const ink = range.getBoundingClientRect(); const capsule = node.parentElement!.getBoundingClientRect();
        return { text: node.textContent, left: ink.left - capsule.left, right: capsule.right - ink.right,
          edgeLeft: capsule.left, edgeRight: capsule.right };
      });
      await info.attach(`${result}-geometry`, { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
      expect(geometry.text).not.toBe('');
      expect(geometry.left, `${locale}/${result}: left inset`).toBeGreaterThanOrEqual(20);
      expect(geometry.right, `${locale}/${result}: right inset`).toBeGreaterThanOrEqual(20);
      expect(geometry.edgeLeft).toBeGreaterThanOrEqual(4);
      expect(geometry.edgeRight).toBeLessThanOrEqual(OVERLAY_RESULT_PLACEMENT.width - 4);
      await expect(page.getByRole('status')).toHaveCount(1);
      if (result === 'copied') await expect(page.locator('.hud-label')).toContainText(mac ? '⌘V' : 'Ctrl+V');
      if (result === 'maybe-copied') await expect(page.getByRole('status')).toContainText('V');
      await page.screenshot({ path: info.outputPath(`${locale}-${mac}-${result}.png`) });
    }
    await page.setViewportSize(OVERLAY_LISTEN_PLACEMENT);
    await emit(page, 'overlay:waveform', { locale, waveform: 'speaking' });
    await expect(page.locator('.hud-label, .hud-clock')).toHaveCount(0);
    await emit(page, 'overlay:waveform', { locale, waveform: 'processing' });
    const started = await page.evaluate(() => performance.now());
    await expect(page.locator('.hud-caption')).toHaveCSS('opacity', '1');
    for (const [seconds, clock] of [[2, '0:02'], [10, '0:10'], [60, '1:00']] as const) {
      const elapsed = await page.evaluate(() => performance.now()) - started;
      await page.clock.fastForward(Math.max(0, seconds * 1000 + 100 - elapsed));
      await expect(page.locator('.hud-clock')).toHaveText(clock);
      await expect(page.locator('.hud-clock')).toHaveCSS('opacity', '1');
      const geometry = await page.evaluate(() => {
        const rect = (selector: string) => {
          const node = document.querySelector(selector)!;
          const range = document.createRange(); range.selectNodeContents(node);
          const box = range.getBoundingClientRect();
          return { text: node.textContent, left: box.left, right: box.right };
        };
        const caption = rect('.hud-caption'); const clock = rect('.hud-clock');
        const capsule = document.querySelector('.hud-capsule')!.getBoundingClientRect();
        return { caption, clock, gap: caption.left - clock.right, left: capsule.left, right: capsule.right };
      });
      await info.attach(`${seconds}s-clock-geometry`, { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
      expect(geometry.clock.text).toBe(clock);
      expect(geometry.gap, `${locale}/${clock}: RTL caption/clock clearance`).toBeGreaterThan(0);
      expect(geometry.clock.left).toBeGreaterThanOrEqual(geometry.left);
      expect(geometry.caption.right).toBeLessThanOrEqual(geometry.right);
      await page.screenshot({ path: info.outputPath(`${locale}-${mac}-processing-${seconds}s.png`) });
    }
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const fonts = [];
    for (const selector of ['.hud-caption', '.hud-clock']) {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
      fonts.push({ selector, ...await cdp.send('CSS.getPlatformFontsForNode', { nodeId }) });
    }
    await info.attach('painted-fonts', { body: JSON.stringify(fonts, null, 2), contentType: 'application/json' });
    expect(fonts.every(row => row.fonts.some(font => font.glyphCount > 0))).toBe(true);
    expect(fonts.flatMap(row => row.fonts.map(font => font.familyName))).not.toContain('LastResort');
    await cdp.detach();
    await emit(page, 'ui:locale', { locale: 'en' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'processing');
    for (const bad of ['AR', 'ar-EG', 'ur-PK', 'pa-PK', 'pa-Arab-IN', { locale }, [locale]]) {
      await emit(page, 'ui:locale', { locale: bad });
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    }
    expect(await page.evaluate(() => (window as unknown as { __rtlInvokes: string[] }).__rtlInvokes)).toEqual([]);
    await expect(page.locator('button, select')).toHaveCount(0);
    await context.close();
  });
}
