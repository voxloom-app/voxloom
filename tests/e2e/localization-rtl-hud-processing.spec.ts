import { expect, test } from '@playwright/test';
import { OVERLAY_LISTEN_PLACEMENT, OVERLAY_RESULT_PLACEMENT } from '../../src/services/shortcut/constants';
import { ar } from '../../src/i18n/locales/ar';
import { ur } from '../../src/i18n/locales/ur';
import { paArab } from '../../src/i18n/locales/pa-Arab';
import { emit, openOverlay } from '../fixtures/hudDriver';

const catalogs = { ar, ur, 'pa-Arab': paArab, en: null };
for (const locale of ['ar', 'ur', 'pa-Arab', 'en'] as const) for (const mac of [true, false]) {
  test(`${locale}/${mac ? 'Mac' : 'non-Mac'}: native HUD retains complete text and clock clearance under modeled wider fonts`, async ({ browser }, info) => {
    const context = await browser.newContext({ baseURL: info.project.use.baseURL });
    await context.addInitScript(mac => Object.defineProperty(navigator, 'platform', { value: mac ? 'MacIntel' : 'Win32', configurable: true }), mac);
    const page = await context.newPage();
    await openOverlay(page);
    await page.clock.install();
    // These are installed wider macOS faces, not an emulation of Linux fonts.
    // Stress both readouts without changing font sizes, window size or spacing.
    await page.addStyleTag({ content: '.hud-label { font-family: Verdana, sans-serif; } .hud-caption { font-family: Tahoma, sans-serif; } .hud-clock { font-family: Verdana, sans-serif; }' });
    const catalog = catalogs[locale];
    const translated = (source: keyof typeof ar) => catalog?.[source] ?? source;
    const slot = (value: string) => locale === 'en' ? value : `\u2068${value}\u2069`;
    await page.setViewportSize(OVERLAY_RESULT_PLACEMENT);
    for (const [waveform, result, source, spoken] of [
      ['result-copied', 'copied', 'Copied · {paste} to paste', 'Copied. Press {paste} to paste'],
      ['result-unverified', 'maybe-copied', 'Maybe inserted · copied', 'May have been inserted; also copied. If it\'s missing, press {paste} to paste.'],
      ['result-failed', 'insert-failed', 'Couldn’t insert', 'Couldn’t insert'],
      ['result-failed', 'transcribe-failed', 'Couldn’t transcribe', 'Couldn’t transcribe'],
    ] as const) {
      const label = `${locale}/${mac ? 'Mac' : 'non-Mac'}/${result}`;
      await emit(page, 'overlay:waveform', { locale, waveform, result });
      await expect(page.locator('.hud-label'), label).toHaveText(translated(source).replace('{paste}', slot(mac ? '⌘V' : 'Ctrl+V')));
      await expect(page.getByRole('status'), label).toHaveText(translated(spoken).replace('{paste}', slot(translated(mac ? 'Command V' : 'Control V'))));
      await expect(page.locator('.hud-label'), label).toHaveCSS('opacity', '1');
      await expect(page.locator('.hud-label'), label).toHaveCSS('font-size', '13px');
      await page.evaluate(async () => { await document.fonts.ready; });
      const geometry = await page.locator('.hud-label').evaluate(node => {
        const range = document.createRange(); range.selectNodeContents(node);
        const ink = range.getBoundingClientRect(); const capsule = node.parentElement!.getBoundingClientRect();
        return { left: ink.left - capsule.left, right: capsule.right - ink.right,
          capsuleLeft: capsule.left, capsuleRight: capsule.right };
      });
      await info.attach(`${result}-geometry`, { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
      expect(geometry.left, label).toBeGreaterThanOrEqual(20);
      expect(geometry.right, label).toBeGreaterThanOrEqual(20);
      expect(geometry.capsuleLeft, label).toBeGreaterThanOrEqual(4);
      expect(geometry.capsuleRight, label).toBeLessThanOrEqual(OVERLAY_RESULT_PLACEMENT.width - 4);
    }
    await page.setViewportSize(OVERLAY_LISTEN_PLACEMENT);
    await emit(page, 'overlay:waveform', { locale, waveform: 'processing' });
    const started = await page.evaluate(() => performance.now());
    await expect(page.locator('.hud-caption')).toHaveCSS('opacity', '1');
    await expect(page.locator('.hud-caption')).toHaveCSS('font-size', '11.5px');
    await expect(page.locator('.hud-clock')).toHaveCSS('font-size', '10px');
    for (const [seconds, text] of [[2, '0:02'], [10, '0:10'], [60, '1:00']] as const) {
      const label = `${locale}/${mac ? 'Mac' : 'non-Mac'}/processing/${text}`;
      const elapsed = await page.evaluate(() => performance.now()) - started;
      await page.clock.fastForward(Math.max(0, seconds * 1000 + 100 - elapsed));
      await expect(page.locator('.hud-clock'), label).toHaveText(text);
      await expect(page.locator('.hud-clock'), label).toHaveCSS('opacity', '1');
      await expect(page.getByRole('status'), label).toHaveText(translated('Transcribing'));
      const geometry = await page.evaluate(() => {
        const ink = (selector: string) => {
          const node = document.querySelector(selector)!; const range = document.createRange(); range.selectNodeContents(node);
          const rect = range.getBoundingClientRect();
          return { text: node.textContent, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        };
        const caption = ink('.hud-caption'); const clock = ink('.hud-clock');
        const capsule = document.querySelector('.hud-capsule')!.getBoundingClientRect();
        return { caption, clock, gap: document.documentElement.dir === 'rtl' ? caption.left - clock.right : clock.left - caption.right,
          capsule: { left: capsule.left, right: capsule.right, top: capsule.top, bottom: capsule.bottom, width: capsule.width },
          viewport: { width: innerWidth, height: innerHeight }, documentWidth: document.documentElement.scrollWidth };
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
      const { root } = await cdp.send('DOM.getDocument');
      const fonts = [];
      for (const selector of ['.hud-caption', '.hud-clock']) {
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
        fonts.push({ selector, ...await cdp.send('CSS.getPlatformFontsForNode', { nodeId }) });
      }
      await cdp.detach();
      await info.attach(`${seconds}s-measurement`, { body: JSON.stringify({ ...geometry, fonts }, null, 2), contentType: 'application/json' });
      await page.screenshot({ path: info.outputPath(`processing-${seconds}s.png`) });
      expect(geometry.clock.text, label).toBe(text);
      expect(geometry.caption.text, label).toBe(translated('Transcribing'));
      expect(geometry.viewport, label).toEqual({ width: 190, height: 76 });
      expect(geometry.capsule.width, label).toBe(142);
      expect(geometry.documentWidth, label).toBeLessThanOrEqual(OVERLAY_LISTEN_PLACEMENT.width);
      expect(geometry.gap, `${label}: caption/clock clearance`).toBeGreaterThan(0);
      for (const readout of [geometry.caption, geometry.clock]) {
        expect(readout.left, label).toBeGreaterThanOrEqual(geometry.capsule.left);
        expect(readout.right, label).toBeLessThanOrEqual(geometry.capsule.right);
        expect(readout.top, label).toBeGreaterThanOrEqual(geometry.capsule.top);
        expect(readout.bottom, label).toBeLessThanOrEqual(geometry.capsule.bottom);
      }
      expect(fonts.every(row => row.fonts.some(font => font.glyphCount > 0)), label).toBe(true);
      expect(fonts.flatMap(row => row.fonts.map(font => font.familyName)), label).not.toContain('LastResort');
    }
    await context.close();
  });
}
