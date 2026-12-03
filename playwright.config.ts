import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Per-run port (PW_PORT) so parallel runs and other agents' dev servers on 1420 don't collide.
const port = Number(process.env.PW_PORT ?? 1420);
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  fullyParallel: false,
  outputDir: process.env.PW_OUTPUT_DIR ?? 'test-results',
  reporter: [['html', { open: 'never', outputFolder: process.env.PW_REPORT_DIR ?? 'playwright-report' }], ['list']],
  testDir: 'tests/e2e',
  testIgnore: 'release.spec.ts',
  use: {
    baseURL: url,
    locale: 'en-US',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    command: `npx vite --host 127.0.0.1 --port ${port} --strictPort`,
    reuseExistingServer: false,
    timeout: 120_000,
    url,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
