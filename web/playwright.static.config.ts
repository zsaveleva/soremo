import { defineConfig } from '@playwright/test';
import base from './playwright.features.config';

export default defineConfig({
  ...base,
  testMatch: 'workshop-static.spec.ts',
  outputDir: 'test-results/static-workshop',
  timeout: 60_000,
  use: { ...base.use, baseURL: 'http://127.0.0.1:5185' },
  webServer: {
    command: 'node scripts/build-static-data.mjs && VITE_STATIC=1 npm run dev -- --host 127.0.0.1 --port 5185 --strictPort',
    url: 'http://127.0.0.1:5185',
    reuseExistingServer: false,
  },
});
