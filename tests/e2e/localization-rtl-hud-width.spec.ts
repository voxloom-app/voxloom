import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { OVERLAY_RESULT_PLACEMENT } from '../../src/services/shortcut/constants';
import { emit, openOverlay } from '../fixtures/hudDriver';

test('RTL HUD wider-font intrinsic geometry stays centered before and after a text-fit scroll', async ({ page }, info) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true }));
  await openOverlay(page);
  await page.clock.install();
  await page.setViewportSize(OVERLAY_RESULT_PLACEMENT);
  await page.addStyleTag({ content: '.hud-label, .hud-caption { font-family: Verdana, sans-serif; }' });
  await emit(page, 'overlay:waveform', { locale: 'ar', waveform: 'result-copied', result: 'copied' });
  await expect(page.locator('.hud-label')).toHaveCSS('opacity', '1');
  await page.evaluate(async () => { await document.fonts.ready; });
  const geometry = await page.evaluate(() => {
    const measure = () => ({ viewport: innerWidth, documentWidth: document.documentElement.scrollWidth,
      nodes: ['html', 'body', '#root', '.hud-capsule', '.hud-label', '.wave', '.sr-only'].map(selector => {
        const node = document.querySelector(selector)!;
        const rect = node.getBoundingClientRect(); const style = getComputedStyle(node);
        return { selector, text: selector === '.hud-label' || selector === '.sr-only' ? node.textContent : undefined, left: rect.left, right: rect.right, width: rect.width,
          scrollWidth: node.scrollWidth, clientWidth: node.clientWidth, scrollLeft: node.scrollLeft,
          css: { left: style.left, right: style.right, width: style.width, maxWidth: style.maxWidth, transform: style.transform, direction: style.direction } };
      }) });
    const before = measure();
    const label = document.querySelector('.hud-label')!;
    const hidden = [];
    for (let node = label.parentElement; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.overflowX === 'hidden' || style.overflowY === 'hidden') hidden.push({ node, left: node.scrollLeft, top: node.scrollTop,
        x: style.overflowX === 'hidden', y: style.overflowY === 'hidden' });
    }
    label.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const during = measure();
    for (const row of hidden) { if (row.x) row.node.scrollLeft = row.left; if (row.y) row.node.scrollTop = row.top; }
    return { before, during, after: measure() };
  });
  await info.attach('intrinsic-width-scroll-receipt', { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
  await writeFile(info.outputPath('geometry.json'), JSON.stringify(geometry, null, 2));
  await page.screenshot({ path: info.outputPath('rtl-wide-hud.png') });
  for (const [phase, frame] of Object.entries({ before: geometry.before, after: geometry.after })) {
    expect(frame.documentWidth, phase).toBeLessThanOrEqual(frame.viewport + 1);
    const capsule = frame.nodes.find(node => node.selector === '.hud-capsule')!;
    expect(Math.abs((capsule.left + capsule.right) / 2 - frame.viewport / 2), phase).toBeLessThanOrEqual(1);
  }
});
