// Lighthouse mobile preset on anonymous pages (standalone CLI via npx; never added to package.json),
// plus Web Vitals through Playwright (CDP 4x CPU + ~1.6 Mbps/150 ms network, mobile viewport) for signed-in pages,
// because Lighthouse attached to a Playwright-driven Chrome hung in this environment.
// Usage: node e2e/lighthouse.mjs <out.json>
import { chromium } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apiLogin } from './lib.js'

for (const line of fs.readFileSync('.env.qa', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]
}
const BASE = process.env.STEW_BASE_URL || 'http://localhost:4173'
const out = process.argv[2] || 'lighthouse.json'
const results = {}
if (process.env.SKIP_LH) console.log('skipping lighthouse section')

// 1) Lighthouse on anonymous pages
for (const [name, p] of process.env.SKIP_LH ? [] : [['landing', '/'], ['login', '/app/login'], ['signup', '/app/signup']]) {
  const file = path.join(os.tmpdir(), `lh-${name}-${Date.now()}.json`)
  spawnSync('npx', ['--yes', 'lighthouse@13.6.0', BASE + p, '--only-categories=performance,accessibility,best-practices,seo',
    '--output=json', `--output-path=${file}`, '--chrome-flags=--headless=new', '--quiet'], { shell: true, timeout: 300000, encoding: 'utf8' })
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'))
    const a = j.audits
    results[name] = {
      tool: 'lighthouse 13.6.0 mobile', url: p, role: 'anonymous',
      performance: Math.round(j.categories.performance.score * 100),
      accessibility: Math.round(j.categories.accessibility.score * 100),
      bestPractices: Math.round(j.categories['best-practices'].score * 100),
      seo: Math.round(j.categories.seo.score * 100),
      fcpMs: Math.round(a['first-contentful-paint'].numericValue),
      lcpMs: Math.round(a['largest-contentful-paint'].numericValue),
      tbtMs: Math.round(a['total-blocking-time'].numericValue),
      cls: Number(a['cumulative-layout-shift'].numericValue.toFixed(3)),
      transferKB: Math.round(a['total-byte-weight'].numericValue / 1024),
      failedA11y: j.categories.accessibility.auditRefs.filter((r) => a[r.id].score === 0).map((r) => r.id),
    }
  } catch { results[name] = { error: 'lighthouse produced no report' } }
  console.log(name, JSON.stringify(results[name]))
}

// 2) Web Vitals for signed-in pages
const browser = await chromium.launch({ channel: 'chrome' })
for (const [name, p, role] of [['discover', '/app/discover', 'customer'], ['orders', '/app/orders', 'customer'], ['vendor-orders', '/app/vendor', 'vendor']]) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const { token, user } = await apiLogin(role)
  await page.addInitScript(([t, u]) => { localStorage.setItem('stew.token', t); localStorage.setItem('stew.me', JSON.stringify(u)) }, [token, user])
  await page.addInitScript(() => {
    window.__v = { lcp: 0, cls: 0, longTasks: 0 }
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__v.cls += e.value }).observe({ type: 'layout-shift', buffered: true })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.longTasks += Math.max(0, e.duration - 50) }).observe({ type: 'longtask', buffered: true })
  })
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 })
  let bytes = 0, reqs = 0
  page.on('response', async (r) => { reqs++; try { bytes += (await r.body()).length } catch { /* streaming or redirect */ } })
  await page.goto(BASE + p, { waitUntil: 'load', timeout: 90000 })
  await page.waitForTimeout(4000)
  const v = await page.evaluate(() => window.__v)
  results[name] = { tool: 'playwright web-vitals (4x CPU, 1.6Mbps/150ms)', url: p, role, lcpMs: Math.round(v.lcp), cls: Number(v.cls.toFixed(3)), tbtApproxMs: Math.round(v.longTasks), transferKB: Math.round(bytes / 1024), requests: reqs }
  console.log(name, JSON.stringify(results[name]))
  await ctx.close()
}
await browser.close()
fs.writeFileSync(out, JSON.stringify(results, null, 2))
