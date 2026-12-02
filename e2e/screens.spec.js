// Screenshot + accessibility + console sweep over every route, per role.
// Output: STEW_SHOT_DIR (default docs/redesign/before) and docs/redesign/<dir>/sweep-<project>.json
import { test } from '@playwright/test'
import path from 'node:path'
import {
  OUT, api, apiLogin, clearRateLimits, restock, createPaidOrder, meals, loginAs, shot, axe, watch, save, trayFor,
} from './lib.js'

const THEMES = ['light', 'dark']
let ctx = {}

test.beforeAll(async () => {
  clearRateLimits()
  await restock()
  const cust = await apiLogin('customer')
  const v1 = await meals('v1')
  const paid = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [v1[0]] })
  const unpaid = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [v1[1]], pay: false })
  ctx = { v1meal: v1[0], paidId: paid.id, unpaidId: unpaid.id }
})

const PUBLIC = [
  ['landing', '/'],
  ['legal-terms', '/legal/terms'],
  ['legal-privacy', '/legal/privacy'],
  ['legal-refunds', '/legal/refunds'],
  ['login', '/app/login'],
  ['signup', '/app/signup'],
  ['verify', '/app/verify'],
  ['forgot', '/app/forgot'],
  ['reset', '/app/reset'],
  ['not-found', '/this-page-does-not-exist'],
]
const CUSTOMER = () => [
  ['c-home', '/app'],
  ['c-discover', '/app/discover'],
  ['c-vendor', '/app/vendors/v1'],
  ['c-cart', '/app/cart'],
  ['c-checkout', '/app/checkout'],
  ['c-orders', '/app/orders'],
  ['c-order-paid', `/app/orders/${ctx.paidId}`],
  ['c-order-awaiting', `/app/orders/${ctx.unpaidId}`],
  ['c-order-review', `/app/orders/${ctx.paidId}/review`],
  ['c-favorites', '/app/favorites'],
  ['c-account', '/app/account'],
  ['c-support', '/app/support'],
  ['c-support-new', '/app/support/new'],
]
const VENDOR = [
  ['v-dashboard', '/app/vendor'],
  ['v-menu', '/app/vendor/menu'],
  ['v-kitchen', '/app/vendor/kitchen'],
  ['v-earnings', '/app/vendor/earnings'],
  ['v-settings', '/app/vendor/settings'],
]
const ADMIN = ['', '/vendors', '/orders', '/disputes', '/moderation', '/compliance', '/payouts', '/audit', '/conversations', '/security', '/users']
  .map((s) => ['a-' + (s.slice(1) || 'overview'), '/app/admin' + s])

const ROLE_FOR = (name) => (name.startsWith('c-') ? 'customer' : name.startsWith('v-') ? 'vendor' : name.startsWith('a-') ? 'admin' : name === 'both-account' ? 'both' : null)
const ALL = () => [
  ...PUBLIC, ...CUSTOMER(), ...VENDOR, ['both-account', '/app/account'], ...ADMIN,
]
// Route list is static except for order ids, which are resolved lazily inside each test.
const NAMES = [
  ...PUBLIC, ['c-home', '/app'], ['c-discover', '/app/discover'], ['c-vendor', '/app/vendors/v1'], ['c-cart', '/app/cart'],
  ['c-checkout', '/app/checkout'], ['c-orders', '/app/orders'], ['c-order-paid', 'PAID'], ['c-order-awaiting', 'UNPAID'],
  ['c-order-review', 'REVIEW'], ['c-favorites', '/app/favorites'], ['c-account', '/app/account'], ['c-support', '/app/support'],
  ['c-support-new', '/app/support/new'], ...VENDOR, ['both-account', '/app/account'], ...ADMIN,
]

for (const theme of THEMES) {
  for (const [name, rawUrl] of NAMES) {
    test(`sweep ${theme} ${name}`, async ({ page }, info) => {
      test.skip(info.project.name === 'small', 'sweep runs at 375 and 1280 only')
      const route = ALL().find(([n]) => n === name)
      const url = route[1]
      const w = watch(page)
      await page.addInitScript((t) => localStorage.setItem('stew.theme', t), theme)
      const role = ROLE_FOR(name)
      if (role) await loginAs(page, role, null)
      if (role === 'customer') await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), trayFor(ctx.v1meal))
      await page.goto(url)
      await page.waitForLoadState('networkidle').catch(() => {})
      await page.waitForTimeout(500)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      const violations = await axe(page).catch((e) => [{ id: 'axe-error', impact: 'n/a', nodes: 0, msg: String(e).slice(0, 80) }])
      await shot(page, `${name}.${info.project.name}.${theme}`)
      save(path.join(OUT, 'sweep', `${info.project.name}-${theme}-${name}.json`), {
        name, project: info.project.name, theme, url: url.replace(ctx.paidId || '@@', ':paid').replace(ctx.unpaidId || '@@', ':unpaid'),
        title: await page.title(), overflowX: overflow,
        axeSeriousCritical: violations.filter((v) => ['serious', 'critical'].includes(v.impact)).length,
        axe: violations, consoleErrors: w.errors, csp: w.csp, requests: w.requests, apiCalls: w.byPath, failed: w.failed,
      })
    })
  }
}

// error-state screenshots (API unreachable) and empty state
test('error state: API blocked', async ({ page }, info) => {
  test.skip(info.project.name === 'small')
  await loginAs(page, 'customer', null)
  await page.route('**/api/**', (r) => r.abort())
  await page.goto('/app/discover')
  await page.waitForTimeout(2500)
  await shot(page, `state-error-discover.${info.project.name}.light`)
  await page.goto('/app/orders')
  await page.waitForTimeout(2500)
  await shot(page, `state-error-orders.${info.project.name}.light`)
})

test('loading skeleton: slow API', async ({ page }, info) => {
  test.skip(info.project.name === 'small')
  await loginAs(page, 'customer', null)
  await page.route('**/api/meals/**', async (r) => { await new Promise((x) => setTimeout(x, 4000)); r.continue() })
  await page.route('**/api/vendors/**', async (r) => { await new Promise((x) => setTimeout(x, 4000)); r.continue() })
  await page.goto('/app/discover')
  await page.waitForTimeout(900)
  await shot(page, `state-loading-discover.${info.project.name}.light`, { full: false })
  void api
})
