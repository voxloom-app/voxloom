import { expect, test } from '@playwright/test';
import { emit, levels, openOverlay } from '../fixtures/hudDriver';

for (const platform of ['MacIntel', 'Linux x86_64']) {
  test(`Live meter, transcription and results share a face without stealing focus (${platform})`, async ({ page }) => {
    const modifier = platform === 'MacIntel' ? 'Command' : 'Control';
    await page.addInitScript(value => Object.defineProperty(navigator, 'platform', { value }), platform);
    await openOverlay(page);
    await page.addStyleTag({ content: ':root, html, body { --font: Verdana, sans-serif !important; }' });
    const status = page.getByRole('status');
    const capsule = page.locator('.hud-capsule');
    const signal = page.locator('.hud-signal');
    const interactive = page.locator('button, a, input, [tabindex]');
    await expect(status).toHaveText('');
    await expect(interactive).toHaveCount(0);
    await expect(signal).toHaveAttribute('aria-hidden', 'true');
    await expect(capsule).toHaveCSS('pointer-events', 'none');
    for (const element of [page.locator('html'), page.locator('body')]) {
      await expect(element).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
    const box = await capsule.boundingBox();
    expect(box).toEqual({ x: 24, y: 24, width: 142, height: 28 });
    for (const loc of [capsule, signal, status]) await loc.evaluate(node => node.setAttribute('data-original', 'true'));
    const bars = page.getByRole('img', { name: 'Microphone level' }).locator('i');
    await expect(bars).toHaveCount(17);
    const mic = (await signal.boundingBox())!;
    const newest = (await bars.last().boundingBox())!;
    expect(newest.x).toBeGreaterThan(mic.x + mic.width);
    expect((await bars.first().boundingBox())!.x - newest.x).toBe(16 * 6);
    expect(newest.height).toBeCloseTo(3);
    await emit(page, 'overlay:waveform', { waveform: 'speaking' });
    await levels(page, [1]);
    // Only the new sample responds, not a canned oscillation or a mean across all bars.
    await expect.poll(async () => (await bars.last().boundingBox())!.height).toBe(18);
    expect((await bars.first().boundingBox())!.height).toBeCloseTo(3);
    await levels(page, [0], 0); // stale generation
    expect((await bars.last().boundingBox())!.height).toBe(18);
    await bars.last().evaluate(node => node.setAttribute('data-live-edge', 'true'));
    await emit(page, 'overlay:waveform', { waveform: 'processing' });
    await expect(status).toHaveText('Transcribing');
    expect(await capsule.boundingBox()).toEqual(box);
    const tide = capsule.locator('[data-form="tide"] i');
    await expect(tide).toHaveCount(17);
    await expect(tide.last()).toHaveAttribute('data-live-edge', 'true');
    const heldStyle = await tide.last().getAttribute('style');
    await levels(page, [1, 0]); // late levels neither change the tide nor wake the mic
    await expect(tide.last()).toHaveAttribute('style', heldStyle!);
    await expect(bars).toHaveCount(0);
    await expect(capsule.locator('.hud-caption')).toHaveText('Transcribing');
    await expect(interactive).toHaveCount(0);
    await expect(signal.locator('[data-icon="edit"]')).toBeVisible();
    await page.setViewportSize({ width: 248, height: 40 });
    for (const [waveform, result, spoken] of [
      ['result-copied', 'copied', `Copied. Press ${modifier} V to paste`],
      ['result-unverified', 'maybe-copied', `May have been inserted; also copied. If it's missing, press ${modifier} V to paste.`],
      ['result-failed', 'insert-failed', 'Couldn’t insert'],
      ['result-failed', 'transcribe-failed', 'Couldn’t transcribe'],
    ]) {
      await emit(page, 'overlay:waveform', { waveform, result });
      await expect(status).toHaveText(spoken);
      await expect(bars).toHaveCount(0);
      await expect(capsule.locator('.hud-caption, .hud-clock')).toHaveCount(0);
      await expect(capsule.locator('[data-form="knot"] i').last()).toHaveCSS('animation-name', 'none');
      await expect(capsule.locator('[data-form="knot"] i').last()).toHaveAttribute('data-live-edge', 'true');
      await expect(capsule.locator('[data-form="knot"] i').last()).toHaveCSS('opacity', '0');
      await expect(interactive).toHaveCount(0);
      for (const loc of [capsule, signal, status]) await expect(loc).toHaveAttribute('data-original', 'true');
      const tag = await capsule.boundingBox();
      const label = page.locator('.hud-label');
      await expect(label).toHaveCSS('transform', 'none');
      const words = await label.evaluate(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().toJSON() as DOMRect;
      });
      expect(words.left).toBeGreaterThanOrEqual(tag!.x + 20);
      expect(words.right).toBeLessThanOrEqual(tag!.x + tag!.width - 20);
    }
    await page.setViewportSize({ width: 190, height: 76 });
    await emit(page, 'overlay:waveform', { waveform: 'silent' });
    await expect(status).toHaveText('');
    await expect.poll(async () => (await bars.last().boundingBox())!.height).toBeCloseTo(3);
  });
}

test('The tide holds the last live heights, settles, then rolls left to right', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openOverlay(page);
  await levels(page, [1]);
  const live = page.getByRole('img', { name: 'Microphone level' }).locator('i');
  await expect.poll(async () => (await live.last().boundingBox())!.height).toBe(18);
  const liveSlots = await live.evaluateAll(nodes => nodes.map(node => {
    const { x, height } = node.getBoundingClientRect();
    return { x, height };
  }).sort((a, b) => a.x - b.x));
  await emit(page, 'overlay:waveform', { waveform: 'processing' });
  const bars = page.locator('.wave[data-form="tide"] i');
  await expect(bars).toHaveCount(17);
  const [hold, settled, leftCrest, rightCrest, lull] = await bars.evaluateAll(nodes => {
    const animations = nodes.flatMap(node => node.getAnimations());
    animations.forEach(animation => animation.pause());
    return [0, 390, 950, 1950, 2900].map(time => {
      animations.forEach(animation => { animation.currentTime = time; });
      return nodes.map(node => {
        const { x, height } = node.getBoundingClientRect();
        return { x, height };
      }).sort((a, b) => a.x - b.x);
    });
  });
  expect(hold).toEqual(liveSlots);
  for (const { height } of [...settled, ...lull]) expect(height).toBeCloseTo(2.34);
  expect(leftCrest[0].height).toBeGreaterThan(8);
  expect(leftCrest[1].height).toBeGreaterThan(8); // overlapping shoulders, not a single blinking bar
  expect(leftCrest[12].height).toBeCloseTo(2.34);
  expect(rightCrest[0].height).toBeCloseTo(2.34);
  expect(rightCrest[12].height).toBeGreaterThan(8);
});
