import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { emit, levels, openOverlay } from '../fixtures/hudDriver';

test('Reduce Motion follows live preference changes without hiding the measured level or wait state', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openOverlay(page);
  const capsule = page.locator('.hud-capsule');
  const bars = page.locator('.wave i');
  const newest = bars.last();
  const ring = capsule.locator('.hud-ring');
  await expect(newest).toHaveCSS('transition-property', 'transform');
  await expect(ring).toHaveCSS('transition-property', 'transform, opacity');
  await expect(ring).toHaveCSS('transition-duration', '0.065s, 0.065s');
  await expect(ring).toHaveCSS('transition-timing-function', 'linear, linear');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(newest).toHaveCSS('transition-duration', '0s');
  await expect(ring).toHaveCSS('transition-duration', '0s');
  const rest = (await ring.boundingBox())!;
  expect(rest).toEqual(await capsule.locator('.hud-signal').boundingBox());
  await expect(ring).toHaveCSS('opacity', '0');
  await levels(page, [1]);
  expect((await newest.boundingBox())!.height).toBe(18);
  await expect(ring).toHaveCSS('opacity', '1');
  const peak = (await ring.boundingBox())!;
  const face = (await capsule.boundingBox())!;
  expect(peak.width).toBeGreaterThan(rest.width);
  // Test the curved end, not just its bounding box. The ring may touch the inner rim.
  const radius = face.height / 2;
  const rim = await capsule.evaluate(node => parseFloat(getComputedStyle(node).borderLeftWidth));
  const offset = Math.hypot(peak.x + peak.width / 2 - (face.x + radius), peak.y + peak.height / 2 - (face.y + radius));
  expect(offset + peak.width / 2).toBeLessThanOrEqual(radius - rim);
  await levels(page, [0]);
  expect((await bars.nth(-2).boundingBox())!.height).toBe(18);
  expect((await newest.boundingBox())!.height).toBe(3);
  expect(await ring.boundingBox()).toEqual(rest);
  await expect(ring).toHaveCSS('opacity', '0');
  expect(await capsule.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  const listeningRing = await ring.elementHandle();
  await emit(page, 'overlay:waveform', { waveform: 'processing' });
  await expect(capsule.locator('.hud-caption')).toHaveText('Transcribing');
  await expect(ring).toHaveCSS('opacity', '1');
  await expect(ring).toHaveCSS('transform', 'matrix(0.707107, -0.707107, 0.707107, 0.707107, 0, 0)');
  expect(await ring.evaluate((node, before) => node === before, listeningRing)).toBe(true);
  const tide = page.locator('[data-form="tide"] i');
  const first = (await tide.first().boundingBox())!;
  const last = (await tide.last().boundingBox())!;
  expect(first.height).toBeCloseTo(2.34);
  expect(last).toMatchObject({ height: first.height, width: first.width, y: first.y });
  expect(first.x - last.x).toBe(16 * 6);
  const crest = await tide.evaluateAll(nodes => nodes.map((node, index) => {
    const light = getComputedStyle(node, '::after');
    return { index, opacity: Number(light.opacity), animation: light.animationName, height: node.getBoundingClientRect().height };
  }).filter(({ opacity }) => opacity > 0));
  expect(crest.length).toBeGreaterThanOrEqual(3);
  expect(crest.length).toBeLessThan(await tide.count());
  for (const [index, segment] of crest.entries()) {
    expect(segment.index).toBe(crest[0].index + index);
    expect(segment.height).toBeGreaterThan(first.height);
    expect(segment.animation).toBe('none');
  }
  expect(await capsule.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(tide.first()).toHaveCSS('animation-name', 'tide-settle, tide-roll');
  await expect(ring).toHaveCSS('animation-name', 'hud-turn');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(tide.first()).toHaveCSS('animation-name', 'none');
  await expect(ring).toHaveCSS('animation-name', 'none');
  await emit(page, 'overlay:waveform', { waveform: 'result-copied', result: 'copied' });
  await expect(capsule).toContainText('Copied');
  await expect(ring).toHaveCount(0);
  expect(await capsule.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test('The pen arc takes over from a loud mic and keeps turning through the wait clock', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await openOverlay(page);
  const signal = page.locator('.hud-signal');
  const ring = signal.locator('.hud-ring');
  await levels(page, [1]);
  await expect(ring).toHaveCSS('transform', 'matrix(1.3, 0, 0, 1.3, 0, 0)');
  const listeningRing = await ring.elementHandle();
  await emit(page, 'overlay:waveform', { waveform: 'processing' });
  await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'processing');
  await expect(signal).toHaveAttribute('aria-hidden', 'true');
  await expect(ring).toBeAttached();
  expect(await ring.evaluate((node, before) => node === before, listeningRing)).toBe(true);
  await expect(ring).toHaveCSS('opacity', '1');
  await expect(ring).toHaveCSS('transition-duration', '0s');
  await expect(ring).toHaveCSS('animation-iteration-count', 'infinite');
  await expect(ring).toHaveCSS('animation-timing-function', 'linear');
  await expect(ring).toHaveCSS('border-width', '2px');
  await expect(ring).toHaveCSS('border-left-color', 'rgba(0, 0, 0, 0)');
  // Rotation must not carry over the live scale, even if release was at full level.
  expect(await ring.evaluate(node => {
    const { a, b } = new DOMMatrixReadOnly(getComputedStyle(node).transform);
    return Math.hypot(a, b);
  })).toBeCloseTo(1);
  const rotation = () => ring.evaluate(node => getComputedStyle(node).transform);
  const initialRotation = await rotation();
  await expect.poll(rotation).not.toBe(initialRotation);
  const startTime = () => ring.evaluate(node => node.getAnimations()[0]?.startTime);
  const start = await startTime();
  expect(start).not.toBeNull();
  expect(start).toBeDefined();
  const clock = page.locator('.hud-clock');
  await expect(clock).toHaveCount(0);
  await page.clock.fastForward(2000);
  await expect(clock).toHaveText(/^0:0[23]$/);
  expect(await startTime()).toBe(start);
  const waitRotation = await rotation();
  await expect.poll(rotation).not.toBe(waitRotation);
  await expect(page.getByRole('status')).toHaveText('Transcribing');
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

const ink = 'rgb(5, 6, 6)';
const edge = 'rgb(116, 122, 118)';
const paper = 'rgb(245, 248, 246)';
const lime = 'rgb(182, 255, 60)';
const cyan = 'rgb(60, 240, 255)';
const track = 'rgb(73, 106, 109)';

for (const theme of ['dark', 'light'] as const) {
  test(`Island colours stay legible across the HUD lifecycle (${theme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await page.clock.install();
    await openOverlay(page);
    const desktop = theme === 'dark' ? 'rgb(14, 17, 20)' : 'rgb(247, 249, 251)';
    await page.addStyleTag({ content: `html { background: ${desktop}; }` });
    const face = page.locator('.hud-capsule');
    const signal = face.locator('.hud-signal');
    const bar = face.locator('.wave i').first();
    await expect(face).toHaveCSS('background-color', ink);
    await expect(face).toHaveCSS('border-color', edge);
    expect(contrast(edge, desktop)).toBeGreaterThanOrEqual(3);
    expect(contrast(edge, ink)).toBeGreaterThanOrEqual(3);
    await expect(signal).toHaveCSS('color', ink);
    await expect(signal).toHaveCSS('background-color', lime);
    await expect(bar).toHaveCSS('background-color', lime);
    const dimmest = Number(await bar.evaluate(node => getComputedStyle(node).opacity));
    const newest = face.locator('.wave i').last();
    expect(dimmest).toBeLessThan(Number(await newest.evaluate(node => getComputedStyle(node).opacity)));
    expect(contrast(lime, ink, dimmest)).toBeGreaterThanOrEqual(3);
    expect(contrast(ink, lime)).toBeGreaterThanOrEqual(3);
    const ring = face.locator('.hud-ring');
    await expect(ring).toHaveCSS('border-color', lime);
    await expect(ring).toHaveCSS('opacity', '0');
    // The mic and bars carry the live state in silence; check the ring during voice.
    await levels(page, [.02]); // Raw RMS; the meter lifts it to a mid-level display sample.
    await expect.poll(async () => {
      const opacity = Number(await ring.evaluate(node => getComputedStyle(node).opacity));
      return contrast(lime, ink, opacity);
    }).toBeGreaterThanOrEqual(3);
    expect((await new AxeBuilder({ page }).include('#root').analyze()).violations).toEqual([]);

    await emit(page, 'overlay:waveform', { waveform: 'processing' });
    await expect(face.locator('.hud-caption')).toHaveCSS('color', paper);
    await page.clock.fastForward(2000);
    await expect(face.locator('.hud-clock')).toHaveCSS('color', cyan);
    await expect(bar).toHaveCSS('background-color', track);
    expect(await bar.evaluate(node => getComputedStyle(node, '::after').backgroundColor)).toBe(cyan);
    await expect(signal).toHaveCSS('color', cyan);
    await expect(signal).toHaveCSS('box-shadow', `${track} 0px 0px 0px 1px inset`);
    await expect(ring).toHaveCSS('border-top-color', cyan);
    expect(contrast(cyan, ink)).toBeGreaterThanOrEqual(3);
    expect(contrast(track, ink)).toBeGreaterThanOrEqual(3);
    expect(contrast(cyan, track)).toBeGreaterThanOrEqual(3);
    for (const text of [paper, cyan]) expect(contrast(text, ink)).toBeGreaterThanOrEqual(4.5);
    // Audit the HUD, not document-landmark conventions for a standalone page.
    expect((await new AxeBuilder({ page }).include('#root').analyze()).violations).toEqual([]);

    await page.setViewportSize({ width: 248, height: 40 });
    for (const [waveform, result, tone] of [
      ['result-copied', 'copied', cyan],
      ['result-unverified', 'maybe-copied', 'rgb(255, 192, 77)'],
      ['result-failed', 'insert-failed', 'rgb(255, 107, 107)'],
    ]) {
      await emit(page, 'overlay:waveform', { waveform, result });
      await expect(face).toHaveCSS('background-color', ink);
      await expect(face).toHaveCSS('border-color', edge);
      await expect(face.locator('.hud-label')).toHaveCSS('color', paper);
      await expect(signal).toHaveCSS('color', ink);
      await expect(signal).toHaveCSS('background-color', tone);
      expect(contrast(tone, ink)).toBeGreaterThanOrEqual(3);
    }
  });

  test(`The onboarding preview shares the opaque face and live lime (${theme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await page.goto(`/tests/fixtures/guided-preview.html?step=4&theme=${theme}`);
    await expect(page.locator('html')).toHaveAttribute('data-appearance-resolved', theme);
    const face = page.locator('.loom-line .hud-preview');
    await expect(face).toHaveCSS('background-color', ink);
    await expect(face).toHaveCSS('border-color', edge);
    await expect(face.locator('.hud-signal')).toHaveCSS('background-color', lime);
    const bars = face.locator('.wave i');
    await expect(bars.first()).toHaveCSS('background-color', lime);
    expect((await bars.last().boundingBox())!.x).toBeLessThan((await bars.first().boundingBox())!.x);
    const ring = face.locator('.hud-ring');
    await expect(ring).toHaveCSS('border-color', lime);
    await expect(ring).toHaveCSS('opacity', '0.64');
    expect(await face.evaluate(node => node.getAnimations({ subtree: true }))).toHaveLength(0);
  });
}

function contrast(foreground: string, background: string, opacity = 1) {
  const rgb = (color: string) => color.match(/\d+/g)!.map(Number);
  const luminance = (channels: number[]) => {
    const [r, g, b] = channels.map(channel => {
      const value = channel / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b;
  };
  const base = rgb(background);
  const composite = rgb(foreground).map((channel, i) => channel * opacity + base[i] * (1 - opacity));
  const [dark, light] = [luminance(composite), luminance(base)].sort((a, b) => a - b);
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
