// Playwright config for STEW QA. Reads gitignored .env.qa (local demo accounts only).
import { defineConfig } from '@playwright/test'
import fs from 'node:fs'

if (fs.existsSync('.env.qa')) {
  for (const line of fs.readFileSync('.env.qa', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]
  }
}

const VIEWPORTS = {
  mobile: { width: 375, height: 812 },
  small: { width: 360, height: 640 },
  desktop: { width: 1280, height: 800 },
}

export default defineConfig({
  testDir: '.',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: process.env.STEW_REPORT || 'test-results/report.json' }]],
  outputDir: process.env.STEW_OUT || 'test-results/artifacts',
  use: {
    baseURL: process.env.STEW_BASE_URL || 'http://localhost:4173',
    trace: 'off',
    serviceWorkers: 'block',
  },
  projects: [
    // Chromium projects use the locally installed Chrome (no browser download).
    ...Object.entries(VIEWPORTS).map(([name, viewport]) => ({
      name,
      use: { viewport, isMobile: false, channel: 'chrome' },
    })),
    // Cross-browser smoke at 375 width (see e2e/crossbrowser.spec.js). Needs: npx playwright install firefox webkit
    { name: 'firefox', use: { browserName: 'firefox', viewport: VIEWPORTS.mobile } },
    { name: 'webkit', use: { browserName: 'webkit', viewport: VIEWPORTS.mobile } },
  ],
})
