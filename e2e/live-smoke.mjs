// Unauthenticated live smoke (no real credentials). node e2e/live-smoke.mjs <outdir>
import { chromium, firefox, webkit } from '@playwright/test'
import fs from 'node:fs'
const L = 'https://stewfrontend.vercel.app'
const out = process.argv[2] || 'docs/redesign/live'
fs.mkdirSync(out, { recursive: true })
const results = []
const ctxs = [['chromium', chromium, { channel: 'chrome' }], ['firefox', firefox, {}], ['webkit', webkit, {}]]
for (const [bn, bt, opts] of ctxs) {
  const browser = await bt.launch(opts)
  for (const [vp, size] of [['375', { width: 375, height: 812 }], ['1280', { width: 1280, height: 800 }]]) {
    if (bn !== 'chromium' && vp === '1280') continue
    for (const theme of bn === 'chromium' ? ['light', 'dark'] : ['light']) {
      const ctx = await browser.newContext({ viewport: size, colorScheme: theme })
      const page = await ctx.newPage()
      const errors = [], csp = [], bad = [], reqs = {}
      page.on('console', (m) => { const t = m.text(); if (/content security policy|violates/i.test(t)) csp.push(t.slice(0, 160)); else if (m.type() === 'error') errors.push(t.slice(0, 160)) })
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 160)))
      page.on('response', (r) => { if (r.status() >= 400 && !/\/analytics\//.test(r.url())) bad.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); const u = new URL(r.url()); if (u.hostname.endsWith('onrender.com')) reqs[u.pathname] = (reqs[u.pathname] || 0) + 1 })
      for (const [name, p] of [['landing', '/'], ['login', '/app/login'], ['signup', '/app/signup']]) {
        await page.goto(L + p, { timeout: 90000, waitUntil: 'load' })
        await page.waitForTimeout(1500)
        const banner = await page.getByTestId('staging-banner').count()
        const title = await page.title()
        const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
        if (bn === 'chromium') await page.screenshot({ path: `${out}/live-${name}.${vp}.${theme}.png`, fullPage: false })
        results.push({ browser: bn, viewport: vp, theme, page: name, banner, title, overflow: ov })
      }
      // wrong-credentials login with a made-up address: proves CORS + error path, no real account touched
      await page.goto(L + '/app/login', { waitUntil: 'load', timeout: 90000 })
      await page.locator('input[name="email"]').fill('nobody.smoke@st.knust.edu.gh')
      await page.locator('input[name="password"]').fill('Not-A-Real-Pass1')
      await page.getByRole('button', { name: /^log in$/i }).click()
      const alert = await page.getByRole('alert').filter({ hasText: /./ }).first().innerText({ timeout: 90000 }).catch((e) => 'NO ALERT ' + e.message.slice(0, 60))
      results.push({ browser: bn, viewport: vp, theme, page: 'bad-login', alert, errors, csp, bad, apiCalls: reqs })
      if (bn === 'chromium' && vp === '375' && theme === 'light') {
        await page.waitForTimeout(3000)
        const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); const keys = await caches.keys(); const urls = []; for (const k of keys) { const c = await caches.open(k); for (const q of await c.keys()) urls.push(new URL(q.url).pathname) } return { registered: !!r, scope: r?.scope, caches: keys.length, cachedUrls: urls.length, apiCached: urls.filter((u) => u.startsWith('/api')) } })
        results.push({ page: 'service-worker', ...sw })
      }
      await ctx.close()
    }
  }
  await browser.close()
}
fs.writeFileSync(`${out}/live-smoke.json`, JSON.stringify(results, null, 1))
for (const r of results) console.log(JSON.stringify(r).slice(0, 330))
