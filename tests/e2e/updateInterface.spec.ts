import { expect, test, type Locator, type Page } from '@playwright/test';
import { createRecords, initialSettings } from '../../src/domain/fixtures';
import { serializeHistoryFile } from '../../src/services/history/format';
import { supportedLocales } from '../../src/i18n/locale';
import type { UpdateView } from '../../src/features/updates/useUpdates';
import { serializeSettingsFile } from '../../src/services/settings/format';

const available: UpdateView = {
  revision: 1, automatic: true, phase: 'available', version: '0.8.0',
  notes: 'نص تجريبي\n<img src="invalid"> $& {version}\n' + 'unbroken'.repeat(80),
  progress: null, busy: false, manual: false,
};

// Only the IPC boundary is synthetic. Use the actual entry points, Tauri
// listener registration, settings hydration, locale resolution and rail.
async function desktop(page: Page, theme: 'light' | 'dark', locale = 'en', recording = false) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', entry => { if (entry.type() === 'error') errors.push(entry.text()); });
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  const settings = serializeSettingsFile({ ...initialSettings, uiLanguage: locale, textSize: locale === 'en' ? 'default' : 'large' }, true);
  const historyData = serializeHistoryFile(createRecords(Date.now()));
  await page.addInitScript(({ settings, historyData, recording, available }) => {
    const label = location.pathname === '/settings.html' ? 'settings' : 'main';
    const callbacks = new Map<number, (event: unknown) => void>();
    const listeners = new Map<number, string>();
    let serial = 0;
    let view: UpdateView = { ...available, phase: 'idle', version: null, notes: null, revision: 0 };
    const actions: unknown[] = [];
    Object.assign(window, {
      isTauri: true,
      actions,
      openUpdates() {
        for (const [id, event] of listeners) {
          if (event === 'settings:open') callbacks.get(id)!({ event, id, payload: 'updates' });
        }
      },
      changeUpdate(next: UpdateView) {
        view = next;
        for (const [id, event] of listeners) {
          if (event === 'voxloom-update-changed') callbacks.get(id)!({ event, id, payload: null });
        }
      },
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: (_: string, id: number) => listeners.delete(id) },
      __TAURI_INTERNALS__: {
        metadata: { currentWebview: { label, windowLabel: label }, currentWindow: { label } },
        transformCallback(fn: (event: unknown) => void) { callbacks.set(++serial, fn); return serial; },
        unregisterCallback(id: number) { callbacks.delete(id); },
        async invoke(command: string, args: { handler: number; event: string; action: string }) {
          switch (command) {
            case 'plugin:event|listen': listeners.set(args.handler, args.event); return args.handler;
            case 'settings_load': return settings;
            case 'history_load': return historyData;
            case 'capture_list_devices': case 'stt_list_models': return [];
            case 'capture_status': return recording ? { mode: 'full', generation: 1, request_id: 'synthetic' } : null;
            case 'update_status': return view;
            case 'update_action': {
              actions.push(args);
              if (args.action === 'disable') view = { ...view, automatic: false };
              if (args.action === 'download') view = { ...view, phase: 'downloading', progress: 34 };
              if (args.action === 'later') view = { ...view, phase: 'later' };
              if (args.action === 'check') view = { ...view, phase: view.phase === 'checking' ? 'checking' : 'current', manual: true };
              return { ...view, revision: ++view.revision };
            }
            default: return null;
          }
        },
      },
    });
  }, { settings, historyData, recording, available });
  return errors;
}

const change = (page: Page, view: UpdateView) => page.evaluate(next => {
  (window as unknown as { changeUpdate: (next: UpdateView) => void }).changeUpdate(next);
}, view);
const actions = (page: Page) => page.evaluate(() => (window as unknown as { actions: unknown[] }).actions);

async function fits(container: Locator) {
  const overflow = await container.evaluate(el => {
    const bounds = el.getBoundingClientRect();
    const bad: string[] = [];
    for (const notes of el.querySelectorAll('.update-card__notes')) {
      const box = notes.getBoundingClientRect();
      if (box.height < 48 || box.top < notes.previousElementSibling!.getBoundingClientRect().bottom
        || box.bottom > notes.nextElementSibling!.getBoundingClientRect().top) bad.push('overlapping release notes');
    }
    for (const node of [el, ...el.querySelectorAll('*')]) {
      if (node.scrollWidth > node.clientWidth + 1 && node.clientWidth) bad.push(node.className.toString());
      for (const child of node.childNodes) {
        if (child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(child);
        for (const rect of range.getClientRects()) {
          if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1) bad.push(node.tagName);
        }
      }
    }
    return bad;
  });
  expect(overflow).toEqual([]);
}

const frame = (page: Page) => page.locator('.brand, .sidebar nav, .rail-today, .rail-run, .rail-tools').evaluateAll(nodes =>
  nodes.map(el => el.getBoundingClientRect().toJSON()));

test('Settings can join a background check and reports a broken offer once', async ({ page }) => {
  const errors = await desktop(page, 'dark');
  await page.goto('/');
  await expect(page.locator('.dictate__button')).toBeEnabled();
  await page.evaluate(() => (window as unknown as { openUpdates: () => void }).openUpdates());
  const background = { ...available, version: null, notes: null, phase: 'checking' } as const;
  await change(page, background);
  const check = page.getByRole('button', { name: 'Check for updates' });
  await expect(page.getByText('Checking for updates…')).toHaveCount(0);
  await check.click();
  await expect(page.getByText('Checking for updates…')).toBeVisible();
  await expect(check).toBeDisabled();
  await change(page, { ...background, manual: true, phase: 'checkFailed', revision: 3 });
  await expect(page.getByText('Couldn’t check for updates.')).toBeVisible();
  await expect(page.getByText('Voxloom is up to date.')).toHaveCount(0);
  await expect(check).toBeEnabled();
  expect(await actions(page)).toEqual([{ action: 'check', version: null }]);
  expect(errors).toEqual([]);
});

test('native menu lands on the check result without sending a second request', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 620 });
  const errors = await desktop(page, 'light');
  await page.goto('/');
  await expect(page.locator('.dictate__button')).toBeEnabled();
  await page.evaluate(() => (window as unknown as { openUpdates: () => void }).openUpdates());
  await change(page, { ...available, version: null, notes: null, manual: true, phase: 'current' });
  await expect(page.getByText('Voxloom is up to date.')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { name: 'App updates' })).toBeFocused();
  await page.locator('.sidebar nav').getByRole('button', { name: 'History' }).click();
  await page.locator('button.settings-stop-link', { hasText: 'Transcripts' }).click();
  await expect(page.locator('#settings-tab-transcripts')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Transcripts & privacy' })).toBeInViewport();
  expect(await actions(page)).toEqual([]);
  expect(errors).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`minimum Home keeps the last and earlier dictations still · ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 640, height: 620 });
    const errors = await desktop(page, theme);
    await page.goto('/');
    await expect(page.locator('.pick__words')).toBeVisible();
    await expect(page.locator('.recent-row').first()).toBeVisible();
    await expect(page.locator('.dictate__button')).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    const positions = () => page.locator('.pick__words, .dictate__button, .recent-row, .rail-settings')
      .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
    const before = await positions();
    await change(page, available);
    const card = page.locator('.sidebar .update-card');
    await expect(card.getByRole('button', { name: 'Update', exact: true })).toBeInViewport({ ratio: 1 });
    expect(await positions()).toEqual(before);
    await page.screenshot({ path: info.outputPath('populated.png') });
    await card.getByRole('button', { name: 'What’s new' }).click();
    await expect(card.locator('.update-card__notes')).toBeVisible();
    expect(await positions()).toEqual(before);
    await change(page, { ...available, phase: 'downloading', progress: 42, revision: 2 });
    await expect(card.getByRole('progressbar')).toHaveAttribute('value', '42');
    expect(await positions()).toEqual(before);
    await expect(page.locator('.dictate__button')).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test(`quiet rail to explicit download at design size · ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1120, height: 760 });
    const errors = await desktop(page, theme);
    await page.goto('/');
    await expect(page.locator('body')).toHaveAttribute('data-appearance-resolved', theme);
    await expect(page.locator('.rail-settings')).toBeInViewport();
    const before = await frame(page);
    await change(page, available);
    const card = page.locator('.sidebar .update-card');
    await expect(card).toBeInViewport({ ratio: 1 });
    await expect(card).toContainText('0.8.0 available');
    const box = (await card.boundingBox())!;
    await info.attach('rail-geometry', { body: JSON.stringify({ box, before, after: await frame(page) }), contentType: 'application/json' });
    expect(box.height).toBeLessThanOrEqual(120);
    expect(box.y + box.height).toBeLessThan((await page.locator('.rail-tools').boundingBox())!.y);
    expect(await frame(page)).toEqual(before);
    await fits(card);
    await page.screenshot({ path: info.outputPath('available.png') });
    const disclosure = card.getByRole('button', { name: 'What’s new' });
    await disclosure.press('Enter');
    await expect(disclosure).toBeFocused();
    await expect(card.locator('.update-card__notes')).toHaveText(available.notes!);
    await expect(card.locator('img, a')).toHaveCount(0);
    expect(await frame(page)).toEqual(before);
    expect(await actions(page)).toEqual([]);
    await card.getByRole('button', { name: 'Update', exact: true }).click();
    await expect(card.getByRole('progressbar')).toHaveAttribute('value', '34');
    expect(await actions(page)).toEqual([{ action: 'download', version: '0.8.0' }]);
    expect(await frame(page)).toEqual(before);
    expect(errors).toEqual([]);
  });

  for (const locale of supportedLocales) {
    const rtl = ['ar', 'ur', 'pa-Arab'].includes(locale);
    test(`minimum main, recording and Privacy · ${theme} · ${locale}`, async ({ page }, info) => {
      await page.setViewportSize({ width: 640, height: 620 });
      const errors = await desktop(page, theme, locale, true);
      await page.goto('/');
      await page.locator('.rail-settings').click();
      await page.locator('#settings-tab-transcripts').click();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('html')).toHaveAttribute('dir', rtl ? 'rtl' : 'ltr');
      await expect(page.locator('html')).toHaveAttribute('data-textsize', locale === 'en' ? 'default' : 'large');
      await expect(page.locator('body')).toHaveAttribute('data-appearance-resolved', theme);
      await expect(page.locator('.rail-run')).toBeInViewport({ ratio: 1 });
      const before = await frame(page);
      const version = locale === 'en' ? '0.8.0' : '0.8.0-preview.12345678901234567890';
      const card = page.locator('.sidebar .update-card');
      const prefs = page.locator('.update-settings');
      await change(page, { ...available, version, busy: true });
      await expect(card).toContainText(version);
      await expect(prefs).toContainText(version);
      await fits(card);
      await fits(prefs);
      if (rtl) expect(await card.textContent()).toContain(`\u2068${version}\u2069`);
      const [icon, title] = await card.locator(':scope > .icon, :scope > [role="status"]').evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().x));
      expect(icon > title).toBe(rtl);
      await card.locator('.update-card__disclosure').press('Space');
      await expect(card.locator('.update-card__notes')).toBeVisible();
      await fits(card);
      expect(await frame(page)).toEqual(before);
      await change(page, { ...available, version, busy: true, phase: 'ready', revision: 2 });
      const buttons = card.locator('.update-card__actions button');
      await expect(buttons.last()).toBeDisabled();
      await expect(buttons.first()).toBeEnabled();
      await fits(card);
      await fits(prefs);
      await card.locator('.update-card__disclosure').press('Space');
      await expect(card.locator('.update-card__notes')).toHaveCount(0);
      expect(await frame(page)).toEqual(before);
      for (const target of ['.rail-run__stop', '.rail-run__cancel', '.rail-settings']) {
        await expect(page.locator(target)).toBeInViewport({ ratio: 1 });
        await page.locator(target).click({ trial: true });
      }
      expect(await actions(page)).toEqual([]);
      await buttons.first().focus();
      await expect(buttons.first()).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath('busy.png') });
      await buttons.first().press('Enter');
      await expect(card).toHaveCount(0);
      await expect(prefs.locator('.update-card__actions button')).toHaveCount(1);
      await prefs.getByRole('switch').click();
      await expect(prefs.getByRole('switch')).not.toBeChecked();
      await prefs.scrollIntoViewIfNeeded();
      await expect(prefs.locator('.update-card__actions button')).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath('later.png') });
      expect(await actions(page)).toEqual([{ action: 'later', version }, { action: 'disable', version: null }]);
      expect(await frame(page)).toEqual(before);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(640);
      expect(errors).toEqual([]);
    });
  }

  test(`standalone Privacy opt-out and manual check · ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 760, height: 660 });
    const errors = await desktop(page, theme);
    await page.goto('/settings.html');
    await page.locator('#settings-tab-transcripts').click();
    const toggle = page.getByRole('switch', { name: 'Check automatically' });
    await expect(toggle).toBeChecked();
    await toggle.press('Space');
    await expect(toggle).not.toBeChecked();
    await page.getByRole('button', { name: 'Check for updates' }).click();
    await expect(page.getByText('Voxloom is up to date.')).toBeVisible();
    expect(await actions(page)).toEqual([{ action: 'disable', version: null }, { action: 'check', version: null }]);
    await change(page, { ...available, automatic: false, revision: 3 });
    await expect(page.getByText('0.8.0 available')).toBeVisible();
    await page.locator('.update-settings').scrollIntoViewIfNeeded();
    await fits(page.locator('.update-settings'));
    await page.screenshot({ path: info.outputPath('privacy.png') });
    expect(errors).toEqual([]);
  });
}
