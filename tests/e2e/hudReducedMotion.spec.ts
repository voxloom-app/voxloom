import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { emit, levels, openOverlay } from '../fixtures/hudDriver';

test('Reduce Motion follows live preference changes without hiding the measured level or wait state', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openOverlay(page);
  const capsule = page.locator('.hud-capsule');
  const lastBar = page.locator('.wave i').last();
  await expect(lastBar).toHaveCSS('transition-property', 'transform');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(lastBar).toHaveCSS('transition-duration', '0s');
  await levels(page, [1]);
  expect((await lastBar.boundingBox())!.height).toBe(18);
  await emit(page, 'overlay:waveform', { waveform: 'processing' });
  await expect(capsule.locator('.hud-caption')).toHaveText('Transcribing');
  const tide = page.locator('[data-form="tide"] i');
  const first = (await tide.first().boundingBox())!;
  const last = (await tide.last().boundingBox())!;
  expect(first.height).toBeCloseTo(2.34);
  expect(last).toMatchObject({ height: first.height, width: first.width, y: first.y });
  expect(last.x).toBeGreaterThan(first.x);
  expect(await capsule.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(tide.first()).toHaveCSS('animation-name', 'tide-settle, tide-roll');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(tide.first()).toHaveCSS('animation-name', 'none');
  await emit(page, 'overlay:waveform', { waveform: 'result-copied', result: 'copied' });
  await expect(capsule).toContainText('Copied');
  expect(await capsule.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test('The clock is absent on short waits, then measures elapsed time without repeating the announcement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const start = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: start });
  await openOverlay(page);
  await page.clock.pauseAt(new Date(start.getTime() + 10_000));
  await page.addStyleTag({ content: ':root { --font: Verdana, sans-serif !important; }' });
  await emit(page, 'overlay:waveform', { waveform: 'processing' });
  const caption = page.locator('.hud-caption');
  const clock = page.locator('.hud-clock');
  await expect(caption).toHaveText('Transcribing');
  await page.clock.runFor(1_999);
  await expect(clock).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(clock).toHaveText('0:02');
  await expect(clock).toHaveAttribute('aria-hidden', 'true');
  await expect(clock).toHaveCSS('animation-name', 'none');
  await page.clock.fastForward(8_000);
  await expect(clock).toHaveText('0:10');
  await emit(page, 'overlay:waveform', { waveform: 'processing' });
  await page.clock.fastForward(50_000);
  await expect(clock).toHaveText('1:00');
  const words = (await caption.boundingBox())!;
  expect((await clock.boundingBox())!.x).toBeGreaterThan(words.x + words.width);
  await expect(page.getByRole('status')).toHaveText('Transcribing');
  await emit(page, 'overlay:waveform', { waveform: 'silent' });
  await expect(caption).toHaveCount(0);
  await expect(clock).toHaveCount(0);
  await emit(page, 'overlay:waveform', { waveform: 'processing' });
  await expect(caption).toHaveText('Transcribing');
  await expect(clock).toHaveCount(0);
  await page.clock.runFor(2_000);
  await expect(clock).toHaveText('0:02');
});

test('The opaque processing face keeps text and marks legible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await openOverlay(page);
  await emit(page, 'overlay:waveform', { waveform: 'processing' });
  await expect(page.locator('.hud-caption')).toHaveText('Transcribing');
  await page.clock.fastForward(2000);
  await expect(page.locator('.hud-clock')).toHaveCount(1);
  const colors = await page.locator('.hud-capsule').evaluate(face => {
    const style = (selector: string) => getComputedStyle(face.querySelector(selector)!);
    const pen = style('.hud-signal');
    return {
      face: getComputedStyle(face).backgroundImage.match(/rgb\([^)]+\)/g)!,
      caption: style('.hud-caption').color,
      clock: style('.hud-clock').color,
      bar: style('.wave i').backgroundColor,
      pen: pen.color,
      well: pen.backgroundColor,
    };
  });
  for (const stop of colors.face) {
    expect(contrast(colors.caption, stop)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.clock, stop)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.bar, stop)).toBeGreaterThanOrEqual(3);
  }
  expect(contrast(colors.pen, colors.well)).toBeGreaterThanOrEqual(3);
  // Audit the HUD, not document-landmark conventions for a standalone page.
  expect((await new AxeBuilder({ page }).include('#root').analyze()).violations).toEqual([]);
});

function contrast(foreground: string, background: string) {
  const luminance = (color: string) => {
    const [r, g, b] = color.match(/\d+/g)!.map(channel => {
      const value = Number(channel) / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const [dark, light] = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
  return (light + .05) / (dark + .05);
}

test('Reduce Motion does not introduce transitions on HUD document style changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/overlay.html');
  const transitions = await page.evaluate(() => {
    const root = document.getElementById('root')!;
    root.style.color = 'rgb(255, 0, 0)';
    void getComputedStyle(root).color;
    root.style.color = 'rgb(0, 0, 255)';
    return root.getAnimations().map((a) => (a as CSSTransition).transitionProperty);
  });
  expect(transitions).toEqual([]);
});
