import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/mobile',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['line'],
    ['html', { outputFolder: 'playwright-report/mobile', open: 'never' }]
  ],
  use: {
    baseURL: 'http://127.0.0.1:4190',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  webServer: {
    command: 'npm exec vite -- --config vite.mobile.config.ts --host 127.0.0.1 --port 4190 --strictPort',
    url: 'http://127.0.0.1:4190/?overlay=1',
    reuseExistingServer: false,
    timeout: 120_000
  }
})
