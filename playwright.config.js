import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:4100',
    channel: process.env.PW_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: 'node tests/e2e/test-server.js',
    url: 'http://localhost:4100/api/health',
    reuseExistingServer: false,
    timeout: 20_000,
  },
})
