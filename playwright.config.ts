import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60000,
  retries: 0,
  use: {
    baseURL: process.env.CROWNPRISM_E2E_URL || 'http://127.0.0.1:3000',
    channel: process.env.CI ? undefined : 'chrome',
    headless: true,
    acceptDownloads: true,
    viewport: { width: 1280, height: 800 }
  }
});
