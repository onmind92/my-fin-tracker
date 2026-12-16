import { defineConfig } from '@playwright/test'

const baseURL = process.env.E2E_BASE_URL
if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) {
  throw new Error('Run the browser suite through the Go integration harness')
}

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  metadata: {
    captureDemo: process.env.CAPTURE_DEMO === '1',
    captureReview: process.env.CAPTURE_REVIEW === '1',
  },
  forbidOnly: true,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    actionTimeout: 10_000,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    timezoneId: 'UTC',
    serviceWorkers: 'block',
  },
})
