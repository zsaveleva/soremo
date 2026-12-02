import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['report-features.spec.ts', 'information-dossier.spec.ts', 'report-layout.spec.ts'],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://127.0.0.1:53183',
    channel: process.env.PW_CHANNEL ?? 'chrome',
    launchOptions: process.env.PW_EXECUTABLE_PATH ? { executablePath: process.env.PW_EXECUTABLE_PATH } : undefined,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 53183 --strictPort',
    url: 'http://127.0.0.1:53183',
    reuseExistingServer: false,
  },
  reporter: [['list']],
});
