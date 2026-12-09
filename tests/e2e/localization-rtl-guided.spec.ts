import { expect, test } from '@playwright/test';

const sizes = [
  { width: 640, height: 620 },
  { width: 900, height: 760 },
  { width: 1120, height: 640 },
  { width: 1120, height: 760 },
];

for (const locale of ['ar', 'ur', 'pa-Arab', 'en']) for (const size of sizes) {
  test(`${locale} timing cues stay with key presses at ${size.width}x${size.height}`, async ({ page }, info) => {
    const rtl = locale !== 'en';
    await page.addInitScript(language => localStorage.setItem('voxloom.ui-language.v1', language), locale);
    await page.setViewportSize(size);
    await page.goto('/tests/fixtures/guided-preview.html?step=2&theme=dark');
    await expect(page.locator('html')).toHaveAttribute('dir', rtl ? 'rtl' : 'ltr');
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => {})));
    });
    await expect(page.locator('.setup-thread__ties em > [aria-hidden="true"]')).toHaveCSS('direction', 'ltr');
    const geometry = await page.locator('.shortcut-ways .gesture-score__keys').evaluateAll(tracks => {
      const box = (node: Element) => {
        const { left, right, top, bottom, width, height } = node.getBoundingClientRect();
        return { left, right, top, bottom, width, height };
      };
      return {
        container: box(document.querySelector('.guided-main.stage')!),
        tracks: tracks.map(track => {
          const [start, end] = Array.from(track.querySelectorAll('.gesture-score__cue'));
          const presses = Array.from(track.querySelectorAll('i'));
          return { track: box(track), start: box(start), end: box(end), presses: presses.map(box),
            position: getComputedStyle(end).position, transform: getComputedStyle(end).transform };
        }),
      };
    });
    const label = `${locale}-${size.width}x${size.height}`;
    await info.attach(`timing-${label}`, { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
    await page.screenshot({ path: info.outputPath(`timing-${label}.png`) });
    expect(geometry.tracks).toHaveLength(2);
    for (const [index, cue] of geometry.tracks.entries()) {
      const context = `${label} ${index === 0 ? 'hold' : 'tap'}`;
      if (rtl) expect.soft(cue.start.left, `${context}: start cue is on the right with first press`).toBeGreaterThan(cue.end.left);
      else expect.soft(cue.start.left, `${context}: start cue is on the left with first press`).toBeLessThan(cue.end.left);
      const overlapWidth = Math.max(0, Math.min(cue.start.right, cue.end.right) - Math.max(cue.start.left, cue.end.left));
      const overlapHeight = Math.max(0, Math.min(cue.start.bottom, cue.end.bottom) - Math.max(cue.start.top, cue.end.top));
      expect.soft(overlapWidth * overlapHeight, `${context}: cue boxes must not intersect`).toBe(0);
      for (const [name, rect] of [['start', cue.start], ['end', cue.end]] as const) {
        expect.soft(rect.left, `${context} ${name}: within track left edge`).toBeGreaterThanOrEqual(cue.track.left - 1);
        expect.soft(rect.right, `${context} ${name}: within track right edge`).toBeLessThanOrEqual(cue.track.right + 1);
      }
      expect(cue.position, `${context}: layout follows stage container width`).toBe(geometry.container.width <= 720 ? 'static' : 'absolute');
      if (cue.position === 'absolute') {
        const lastPress = cue.presses.at(-1)!;
        // The tap's final press ends at 89%; the held bar ends at 86%.
        // Both cue anchors intentionally use 89%, leaving a 3% gap for hold.
        const holdGap = index === 0 ? cue.track.width * .03 : 0;
        const edge = rtl ? cue.end.left : cue.end.right;
        const anchor = rtl ? lastPress.left - holdGap : lastPress.right + holdGap;
        expect.soft(Math.abs(edge - anchor), `${context}: end cue stays at the last-press anchor`).toBeLessThanOrEqual(1);
      }
    }
  });
}
