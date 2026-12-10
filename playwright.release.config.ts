import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const port = Number(process.env.PW_PORT ?? 1421);
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  outputDir: process.env.PW_OUTPUT_DIR ?? 'test-results-release',
  reporter: [['html', { open: 'never', outputFolder:
    process.env.PW_REPORT_DIR ?? 'playwright-report-release' }], ['list']],
  testDir: 'tests/e2e',
  testMatch: ['release.spec.ts', 'localization.spec.ts', 'localization-rtl.spec.ts', 'localization-rtl-public.spec.ts', 'localization-rtl-hud.spec.ts', 'localization-rtl-hud-width.spec.ts'],
  use: {
    baseURL: url,
    locale: 'en-US',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`,
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    reuseExistingServer: false,
    timeout: 120_000,
    url,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
