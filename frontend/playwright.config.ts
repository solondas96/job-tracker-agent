import { defineConfig, devices } from '@playwright/test'

const URL = 'http://localhost:4173/job-tracker-agent/'

// The tests use the real build, at the same path as on GitHub Pages, with a data file made by the real collector
// from made-up jobs. Each test gets its own empty browser.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: URL,
    trace: 'retain-on-failure',
    timezoneId: 'Asia/Kolkata',
    locale: 'en-GB',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command:
      'npm run build && (cd ../backend && uv run python -m tests.seed ../frontend/dist/data/jobs.json)' +
      ' && npm run preview -- --port 4173 --strictPort',
    env: { BASE_PATH: '/job-tracker-agent/' },
    url: URL,
    reuseExistingServer: false,
  },
})
