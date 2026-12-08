import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { emit, openOverlay } from '../fixtures/hudDriver';

const copy = {
  fr: { later: 'Configurer plus tard', settings: 'Réglages', appearance: 'Apparence', language: 'Langue de l’application', dictionary: 'Dictionnaire', history: 'Historique', home: 'Accueil', add: 'Ajouter un mot', word: 'Mot', save: 'Enregistrer', tabs: ['Raccourci', 'Microphone', 'Parole', 'Nettoyage', 'Transcriptions', 'Apparence'] },
  es: { later: 'Configurar más tarde', settings: 'Ajustes', appearance: 'Apariencia', language: 'Idioma de la aplicación', dictionary: 'Diccionario', history: 'Historial', home: 'Inicio', add: 'Añadir una palabra', word: 'Palabra', save: 'Guardar', tabs: ['Atajo', 'Micrófono', 'Voz', 'Limpieza', 'Transcripciones', 'Apariencia'] },
} as const;

async function accessible(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter(item => item.impact === 'serious' || item.impact === 'critical')).toEqual([]);
}
async function fits(page: Page, measureTabText = false) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  const clipped = await page.locator('button, select, .voice-path__label').evaluateAll((elements, measureTabText) => elements.filter(element => {
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || !element.getClientRects().length || element.closest('[hidden]')) return false;
    if (measureTabText && element.matches('.voice-path__stop')) {
      // The tab's knot paints beyond the button; scrollWidth includes that
      // ornament. Only actual text cut by a clipping ancestor is a text defect.
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only, [hidden]')) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.left < -1 || rect.right > innerWidth + 1) return true;
          for (let parent: Element | null = node.parentElement; parent; parent = parent.parentElement) {
            if (!/(hidden|clip|auto|scroll)/.test(getComputedStyle(parent).overflowX)) continue;
            const clip = parent.getBoundingClientRect();
            if (rect.left < clip.left - 1 || rect.right > clip.right + 1) return true;
          }
        }
      }
      return false;
    }
    // Rail halos and the ledger's negative-margin knot deliberately paint
    // beyond their boxes. Measure their actual labels, not the decoration.
    if (element.matches('.nav-button, .ledger-stamp')) {
      const label = element.querySelector('.timestamp, span');
      if (!label) return false;
      const text = document.createRange(); text.selectNodeContents(label);
      const bounds = text.getBoundingClientRect();
      const button = element.getBoundingClientRect();
      return bounds.left < button.left || bounds.right > button.right;
    }
    return element.scrollWidth > element.clientWidth + 2;
  }).map(element => ({ text: element.textContent?.trim(), width: element.clientWidth, scroll: element.scrollWidth })), measureTabText);
  expect(clipped).toEqual([]);
}

for (const locale of ['fr', 'es'] as const) {
  test(`${locale}: System matching, every main/Settings surface, controls, user content and minimum-size accessibility`, async ({ browser }, info) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ locale: locale === 'fr' ? 'fr-CA' : 'es-MX', viewport: { width: 640, height: 620 } });
    const page = await context.newPage();
    const labels = copy[locale];
    await page.goto(info.project.use.baseURL + '/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByRole('button', { name: labels.later })).toBeVisible();
    await accessible(page);
    await fits(page);
    await page.getByRole('button', { name: labels.later }).click();
    for (const name of [labels.home, labels.history, labels.dictionary]) {
      await page.getByRole('button', { name, exact: true }).click();
      await accessible(page);
      await fits(page);
      await page.screenshot({ path: info.outputPath(`${locale}-${name}.png`) });
    }
    // This spelling deliberately collides with an English UI key. It is data,
    // never input to the translator, on save, display or a later language switch.
    await page.getByRole('button', { name: labels.add, exact: true }).click();
    await page.getByRole('textbox', { name: labels.word, exact: true }).fill('Home');
    await page.getByRole('button', { name: labels.save, exact: true }).click();
    await expect(page.locator('.term-row__word strong', { hasText: 'Home' })).toHaveText('Home');
    await page.getByRole('button', { name: labels.settings, exact: true }).click();
    for (const tab of labels.tabs) {
      await page.getByRole('tab', { name: new RegExp(`^${tab}:`) }).click();
      await accessible(page);
      await fits(page);
    }
    await expect(page.getByRole('combobox', { name: labels.language })).toHaveValue('system');
    await page.screenshot({ path: info.outputPath(`${locale}-main-minimum.png`) });
    await page.setViewportSize({ width: 760, height: 660 });
    await page.goto(info.project.use.baseURL + '/settings.html');
    for (const tab of labels.tabs) {
      await page.getByRole('tab', { name: new RegExp(`^${tab}:`) }).click();
      await accessible(page);
      await fits(page);
      await page.screenshot({ path: info.outputPath(`${locale}-settings-${tab}.png`) });
    }
    await context.close();
  });
}

test('explicit overrides switch live across roots, persist on relaunch and retain focus', async ({ page, context }, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Set up later', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: /^Appearance:/ }).click();
  const picker = page.locator('#settings-ui-language');
  await picker.focus();
  await picker.selectOption('fr');
  await expect(picker).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Réglages', exact: true })).toBeVisible();
  const secondary = await context.newPage();
  await secondary.goto('/settings.html');
  await expect(secondary.locator('html')).toHaveAttribute('lang', 'fr');
  await secondary.getByRole('tab', { name: /^Apparence:/ }).click();
  await expect(secondary.locator('#settings-ui-language')).toHaveValue('fr');
  await secondary.locator('#settings-ui-language').selectOption('es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(picker).toHaveValue('es');
  await expect(page.getByRole('heading', { name: 'Ajustes', exact: true })).toBeVisible();
  await expect(secondary).toHaveTitle('Apariencia');
  await page.reload();
  await expect(page.getByRole('main', { name: 'Configurar Voxloom' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByText('Less typing.', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('spanish-relaunch.png') });
  await secondary.close();
});

test('tab text-fit oracle ignores a decorative knot but rejects actual clipped text', async ({ page }) => {
  await page.setContent('<style>.voice-path__stop{position:relative;width:120px;font:16px sans-serif}.voice-path__stop::after{position:absolute;left:125px;width:20px;content:"◆"}</style><button class="voice-path__stop">Systeem</button>');
  await expect(fits(page)).rejects.toThrow();
  await fits(page, true);
  await page.addStyleTag({ content: '.voice-path__stop{width:20px;overflow:hidden}' });
  await expect(fits(page, true)).rejects.toThrow();
});

for (const colorScheme of ['dark', 'light'] as const) {
  test(`batch four/${colorScheme}: public Settings choices persist in development and production`, async ({ browser }, info) => {
    const context = await browser.newContext({ locale: 'en-US', colorScheme, viewport: { width: 640, height: 620 } });
    const page = await context.newPage();
    await page.goto(info.project.use.baseURL + '/settings.html');
    for (const [locale, heading, title] of [
      ['pl', 'Ustawienia', 'Wygląd'], ['nl', 'Instellingen', 'Weergave'],
      ['uk', 'Налаштування', 'Вигляд'], ['ru', 'Настройки', 'Оформление'],
    ]) {
      await page.locator('#settings-tab-appearance').click();
      const picker = page.locator('#settings-ui-language');
      await picker.selectOption(locale);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      await expect(page).toHaveTitle(title);
      await fits(page, true);
      await accessible(page);
      await page.screenshot({ path: info.outputPath(`${locale}-${colorScheme}-public-settings.png`) });
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await page.locator('#settings-tab-appearance').click();
      await expect(picker).toHaveValue(locale);
    }
    await context.close();
  });
}

for (const colorScheme of ['dark', 'light'] as const) for (const mac of [true, false]) {
  test(`batch five/${colorScheme}/${mac ? 'Mac' : 'non-Mac'}: public Settings choices persist in development and production`, async ({ browser }, info) => {
    const context = await browser.newContext({ locale: 'en-US', colorScheme, viewport: { width: 640, height: 620 } });
    await context.addInitScript(mac => Object.defineProperty(navigator, 'platform', { value: mac ? 'MacIntel' : 'Win32', configurable: true }), mac);
    const page = await context.newPage();
    await page.goto(info.project.use.baseURL + '/settings.html');
    for (const [locale, name, heading, title] of [
      ['id', 'Bahasa Indonesia', 'Pengaturan', 'Tampilan'],
      ['hi', 'हिन्दी', 'सेटिंग्स', 'दिखावट'],
      ['bn', 'বাংলা', 'সেটিংস', 'চেহারা'],
      ['pa-Guru', 'ਪੰਜਾਬੀ (ਗੁਰਮੁਖੀ)', 'ਸੈਟਿੰਗਾਂ', 'ਦਿੱਖ'],
    ]) {
      await page.locator('#settings-tab-appearance').click();
      const picker = page.locator('#settings-ui-language');
      await expect(picker.locator('option')).toHaveCount(19);
      await expect(picker.locator(`option[value="${locale}"]`)).toHaveText(name);
      await picker.focus();
      await picker.selectOption(locale);
      await expect(picker).toBeFocused();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      await expect(page).toHaveTitle(title);
      await fits(page, true);
      await accessible(page);
      await page.screenshot({ path: info.outputPath(`${locale}-${colorScheme}-${mac}-public-settings.png`) });
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await page.locator('#settings-tab-appearance').click();
      await expect(picker).toHaveValue(locale);
      expect(await page.evaluate(() => localStorage.getItem('voxloom.ui-language.v1'))).toBe(locale);
    }
    await context.close();
  });
}

for (const colorScheme of ['dark', 'light'] as const) {
  test(`nl/${colorScheme}: public Settings details fit their columns under modeled wider-font stress`, async ({ browser }, info) => {
    const context = await browser.newContext({ locale: 'en-US', colorScheme, viewport: { width: 640, height: 620 } });
    // Scope non-Mac input to this regression, independently of host typography.
    await context.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'Linux x86_64', configurable: true }));
    const page = await context.newPage();
    await page.goto(info.project.use.baseURL + '/settings.html');
    await page.locator('#settings-tab-appearance').click();
    await page.locator('#settings-ui-language').selectOption('nl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'nl');
    await expect(page.locator('body')).toHaveAttribute('data-appearance-resolved', colorScheme);
    // Reuse the existing Settings/voice-path Verdana stress, not Linux font emulation.
    // Change only detail typography; labels, values, viewport and product DOM stay real.
    await page.addStyleTag({ content: '.voice-path__detail { font-family: Verdana, sans-serif; }' });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => {})));
    });
    await expect(page.locator('#settings-tab-appearance .voice-path__detail')).toHaveText('Standaardtekst');
    await expect(page.locator('#settings-tab-shortcut .key-combo__caps')).toHaveText('CtrlShiftSpatie');
    const geometry = await page.evaluate(() => ({
      platform: navigator.platform, viewport: { width: innerWidth, height: innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      stops: Array.from(document.querySelectorAll('.voice-path__stop')).map(stop => {
        const box = stop.getBoundingClientRect();
        const detail = stop.querySelector('.voice-path__detail')!;
        const range = document.createRange(); range.selectNodeContents(detail);
        const knot = stop.querySelector('.voice-path__thread i')!.getBoundingClientRect();
        return { text: detail.textContent, left: box.left, right: box.right,
          font: getComputedStyle(detail).fontFamily, knotY: knot.top + knot.height / 2,
          lines: Array.from(range.getClientRects()).map(rect => ({ left: rect.left, right: rect.right })) };
      }),
    }));
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#settings-tab-appearance .voice-path__detail' });
    const fonts = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    await info.attach('dutch-detail-font-stress', { body: JSON.stringify({ geometry, fonts }, null, 2), contentType: 'application/json' });
    await page.screenshot({ path: info.outputPath(`nl-${colorScheme}-detail-font-stress.png`) });
    expect(geometry.platform).toBe('Linux x86_64');
    expect(fonts.fonts.some(font => font.glyphCount > 0)).toBe(true);
    await fits(page, true);
    expect(geometry.stops).toHaveLength(6);
    for (const stop of geometry.stops) {
      expect(stop.lines.length, stop.text!).toBeGreaterThan(0);
      for (const line of stop.lines) {
        expect(line.left, stop.text!).toBeGreaterThanOrEqual(stop.left - 1);
        expect(line.right, stop.text!).toBeLessThanOrEqual(stop.right + 1);
      }
    }
    expect(Math.max(...geometry.stops.map(stop => stop.knotY)) - Math.min(...geometry.stops.map(stop => stop.knotY))).toBeLessThanOrEqual(1);
    await accessible(page);
    await page.locator('#settings-tab-speech').click();
    await expect(page.locator('#settings-panel-speech')).toBeVisible();
    await page.keyboard.press('End');
    await expect(page.locator('#settings-tab-appearance')).toBeFocused();
    await expect(page.locator('#settings-panel-appearance')).toBeVisible();
    await fits(page, true);
    await context.close();
  });
}

test('the production HUD follows supported locale metadata with no new native authority or clipped result', async ({ page }, info) => {
  await openOverlay(page);
  await page.setViewportSize({ width: 296, height: 76 });
  for (const locale of ['fr', 'es'] as const) {
    for (const [waveform, outcome, expected] of [
      ['result-copied', 'copied', locale === 'fr' ? 'Copié' : 'Copiado'],
      ['result-unverified', 'maybe-copied', locale === 'fr' ? 'Peut-être inséré' : 'Quizá insertado'],
      ['result-failed', 'insert-failed', locale === 'fr' ? 'Insertion impossible' : 'No se pudo insertar'],
      ['result-failed', 'transcribe-failed', locale === 'fr' ? 'Transcription impossible' : 'No se pudo transcribir'],
    ]) {
      await emit(page, 'overlay:waveform', { locale, waveform, result: outcome });
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      const result = page.locator('.hud-label');
      await expect(result).toContainText(expected);
      await expect(result).toHaveCSS('transform', 'none');
      await expect(result).toHaveCSS('opacity', '1');
      const insets = await result.evaluate(element => {
        const range = document.createRange(); range.selectNodeContents(element);
        const words = range.getBoundingClientRect();
        const capsule = element.parentElement!.getBoundingClientRect();
        return { left: words.left - capsule.left, right: capsule.right - words.right, fits: capsule.left >= 4 && capsule.right <= innerWidth - 4 };
      });
      expect(insets.left).toBeGreaterThanOrEqual(20);
      expect(insets.right).toBeGreaterThanOrEqual(20);
      expect(insets.fits).toBe(true);
      await fits(page);
      await page.screenshot({ path: info.outputPath(`${locale}-hud-${outcome}.png`) });
    }
  }
  await emit(page, 'overlay:waveform', { locale: 'es', waveform: 'result-copied', result: 'copied' });
  // A locale-only event must preserve a currently visible result and its phase.
  await emit(page, 'ui:locale', { locale: 'fr' });
  await expect(page.locator('.hud-capsule')).toHaveAttribute('data-waveform', 'result-copied');
  await expect(page.getByRole('status')).toContainText('Copié.');
  await emit(page, 'ui:locale', { locale: '<invalid>' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
});
