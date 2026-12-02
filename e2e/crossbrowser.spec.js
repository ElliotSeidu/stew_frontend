// Smoke at 375 width in Chromium (project "mobile"), Firefox and WebKit.
import { test, expect } from '@playwright/test'
import { OUT, clearRateLimits, restock, loginAs, trayFor, pickMeal, save } from './lib.js'
import path from 'node:path'

const ADMIN_TABS = ['', '/vendors', '/orders', '/disputes', '/moderation', '/compliance', '/payouts', '/audit', '/conversations', '/security', '/users']
const ROUTES = [
  ['landing', null, '/'],
  ['login', null, '/app/login'],
  ['discover', 'customer', '/app/discover'],
  ['cart', 'customer', '/app/cart'],
  ['vendor-orders', 'vendor', '/app/vendor'],
  ...ADMIN_TABS.map((t) => ['admin' + (t || '-overview'), 'admin', '/app/admin' + t]),
]
test.beforeAll(async () => { clearRateLimits(); await restock() })

for (const [name, role, url] of ROUTES) {
  test(`smoke ${name}`, async ({ page }, info) => {
    test.skip(!['mobile', 'firefox', 'webkit'].includes(info.project.name))
    const errs = []
    // Listener is attached after the login prelude: WebKit reports the cancelled /auth/me/ fetch of the
    // throwaway pre-login page as a pageerror, which is a test artifact, not an app error.
    if (role) { await loginAs(page, role, null); await page.waitForTimeout(1500) } // let the prelude page finish its /auth/me/ call
    page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
    if (name === 'cart') {
      const meal = await pickMeal('v1', 0)
      await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), trayFor(meal))
    }
    await page.goto(url)
    await expect(page.locator('main, [role="main"]').first()).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('heading').first()).toBeVisible()
    await page.waitForTimeout(800)
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, title: document.title }))
    save(path.join(OUT, 'crossbrowser', `${info.project.name}-${name}.json`), { ...o, pageErrors: errs })
    expect(o.sw, 'no horizontal scroll').toBeLessThanOrEqual(o.iw + 1)
    expect(errs).toEqual([])
  })
}
