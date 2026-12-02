import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e', fullyParallel: false, workers: 1, timeout: 45_000,
  expect: { timeout: 8000 }, reporter: [['list'], ['html', { open: 'never' }]],
  use: { browserName: 'chromium', channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true, viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'ru-RU', timezoneId: 'Europe/Warsaw', colorScheme: 'light' },
});
