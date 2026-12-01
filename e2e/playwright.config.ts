import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (spec section 13) against the running stack:
 *   pnpm db:seed && pnpm dev   (API :3000, back-office :3001, PWA :8081, Mailpit :8025)
 *   pnpm test:e2e
 * Tests change seed data, so re-seed before each run.
 */
export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'en-GB' },
  projects: [
    {
      name: 'mobile',
      testMatch: /(mobile|approval|a11y|step1|step2|step3)\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        baseURL: process.env.APP_URL ?? 'http://localhost:8081',
      },
    },
    {
      name: 'admin',
      testMatch: /admin\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.ADMIN_URL ?? 'http://localhost:3001',
      },
    },
  ],
});
