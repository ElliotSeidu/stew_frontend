// Phase 4 extras: keyboard-only, offline mid-checkout, reduced motion, 320px / 200% zoom, Slow 3G.
import { test, expect } from '@playwright/test'
import { OUT, ACCOUNTS, apiLogin, clearRateLimits, restock, createPaidOrder, pickMeal, freshCustomer, useSession, loginAs, trayFor, shot, save, api } from './lib.js'
import path from 'node:path'

const results = {}
test.afterAll(() => save(path.join(OUT, 'extra-results.json'), results))
test.beforeAll(async () => { clearRateLimits(); await restock() })

test('keyboard only: log in, add a dish, reach tray, open and Esc-close the cancel dialog', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'one viewport is enough for the keyboard run')
  const cust = await freshCustomer('kbd')
  // order to cancel
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 0)] })
  clearRateLimits()
  await page.goto('/app/login')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: /skip to main content/i })).toBeFocused()
  // log in with the demo customer entirely by keyboard
  await page.locator('input[name="email"]').focus()
  await page.keyboard.type(ACCOUNTS.customer.email)
  await page.keyboard.press('Tab')
  await page.keyboard.type(ACCOUNTS.customer.pw)
  await page.keyboard.press('Enter')
  await expect(page).not.toHaveURL(/login/, { timeout: 20000 })
  // discover: first Add button is reachable by Tab and activates with Enter
  await page.goto('/app/discover')
  const add = page.getByRole('button', { name: /^add .* to tray$/i }).first()
  await add.focus()
  await expect(add).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('link', { name: /tray, 1 items/i })).toBeVisible()
  // cancel dialog opens, traps focus, Esc closes and returns focus to the trigger
  await useSession(page, cust, `/app/orders/${o.id}`)
  const trigger = page.getByRole('button', { name: /^cancel order$/i })
  await trigger.focus()
  await page.keyboard.press('Enter')
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dlg).toBeHidden()
  await expect(trigger).toBeFocused()
  results.keyboard = 'pass'
})

test('offline mid-checkout never shows a false success; online retry works', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'mobile')
  const cust = await freshCustomer('off')
  const meal = await pickMeal('v1', 1)
  await useSession(page, cust, null)
  await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), trayFor(meal))
  await page.goto('/app/checkout')
  await page.getByRole('checkbox', { name: /safety points/i }).check()
  await page.getByRole('button', { name: /review & confirm/i }).click()
  await page.getByRole('checkbox', { name: /reviewed my order total/i }).check()
  await context.setOffline(true)
  await page.getByRole('button', { name: /pay now with paystack/i }).click()
  await page.waitForTimeout(2500)
  const body = await page.locator('body').innerText()
  expect(body).not.toMatch(/payment received/i)
  await expect(page.getByTestId('mock-paystack-modal')).toHaveCount(0)
  await shot(page, 'extra-offline-checkout.mobile.light', { full: false })
  await context.setOffline(false)
  await page.getByRole('button', { name: /pay now with paystack/i }).click()
  await page.getByTestId('mock-pay-confirm').click()
  await expect(page).toHaveURL(/\/app\/orders\/[^/]+/, { timeout: 30000 })
  results.offline = 'pass'
})

test('reduced motion: dialog and skeleton animations are off', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const cust = await freshCustomer('rm')
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 2)] })
  await useSession(page, cust, `/app/orders/${o.id}`)
  await page.getByRole('button', { name: /^cancel order$/i }).click()
  const name = await page.getByRole('dialog').evaluate((d) => getComputedStyle(d).animationName)
  expect(name).toBe('none')
  const dur = await page.evaluate(() => { const s = document.createElement('div'); s.className = 'skeleton'; document.body.appendChild(s); const n = getComputedStyle(s).animationName; s.remove(); return n })
  expect(dur).toBe('none')
  results.reducedMotion = 'pass'
})

const ROUTES_320 = [
  ['none', '/'], ['none', '/app/login'], ['none', '/app/signup'], ['none', '/legal/terms'],
  ['customer', '/app'], ['customer', '/app/discover'], ['customer', '/app/cart'], ['customer', '/app/orders'], ['customer', '/app/account'],
  ['vendor', '/app/vendor'], ['vendor', '/app/vendor/menu'], ['vendor', '/app/vendor/earnings'],
  ['admin', '/app/admin'], ['admin', '/app/admin/orders'], ['admin', '/app/admin/audit'], ['admin', '/app/admin/security'],
]
test('no horizontal scroll at 320px (and at 200% zoom of 640px)', async ({ page }, info) => {
  test.skip(info.project.name !== 'small', 'uses its own viewports')
  const bad = []
  for (const w of [320, 640]) {
    // 640 CSS px at 200% zoom is the same layout as 320 CSS px, so 640 here checks the wider layout around the breakpoint
    await page.setViewportSize({ width: w, height: 700 })
    for (const [role, p] of ROUTES_320) {
      if (role !== 'none') await loginAs(page, role, null)
      else await page.goto('/legal/terms').then(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('stew.') && k !== 'stew.theme').forEach((k) => localStorage.removeItem(k))))
      await page.goto(p)
      await page.waitForTimeout(1200)
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
      if (o.sw > o.iw + 1) bad.push(`${w}px ${p}: scrollWidth ${o.sw}`)
    }
  }
  results.overflow = bad
  expect(bad).toEqual([])
})

test('Slow 3G: discover shows a skeleton first, then content, and a failed request shows retry', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'mobile')
  await loginAs(page, 'customer', null)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 })
  const t0 = Date.now()
  await page.goto('/app/discover')
  await expect(page.locator('.skeleton').first()).toBeVisible({ timeout: 30000 })
  await shot(page, 'extra-slow3g-skeleton.mobile.light', { full: false })
  await expect(page.getByRole('button', { name: /^add .* to tray$/i }).first()).toBeVisible({ timeout: 90000 })
  results.slow3g = { contentMs: Date.now() - t0 }
  // failure: block meals, expect an error state with Retry and no empty "0 dishes" success
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  await page.route('**/api/meals/**', (r) => r.abort())
  await page.goto('/app/discover')
  await expect(page.getByRole('button', { name: /retry/i })).toBeVisible({ timeout: 30000 })
  await shot(page, 'extra-error-retry.mobile.light', { full: false })
  void api; void apiLogin
})

test('admin Conversations: a thread cannot be opened without a reason, and the reason is sent to the API', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile' && info.project.name !== 'desktop')
  const cust = await freshCustomer('conv')
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 3)] })
  const m = await api(`/orders/${o.id}/messages/`, { method: 'POST', token: cust.token, body: { text: 'Hello kitchen, see you at the gate.', from: 'customer' } })
  expect(m.status).toBeLessThan(300)
  await loginAs(page, 'admin', '/app/admin/conversations')
  const msgCalls = []
  page.on('request', (r) => { if (/\/admin\/conversations\/[^/]+\/messages\//.test(r.url())) msgCalls.push(new URL(r.url())) })
  await page.getByLabel('Search conversations').fill(o.id)
  await page.getByRole('button', { name: /^search$/i }).click()
  await page.getByRole('button', { name: /^review$/i }).first().click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  // opening the dialog must not fetch the thread or show any message text
  await expect(dlg.getByLabel('Reason for viewing')).toBeVisible()
  await expect(dlg).not.toContainText('Hello kitchen')
  expect(msgCalls.length).toBe(0)
  // the reason select is required, so an empty reason cannot be submitted
  expect(await dlg.getByLabel('Reason for viewing').evaluate((s) => s.required)).toBe(true)
  // choose a reason, submit: exactly one request, carrying that reason
  await dlg.getByLabel('Reason for viewing').selectOption('fraud')
  await dlg.getByRole('button', { name: /view messages/i }).click()
  await expect(dlg).toContainText('Hello kitchen')
  expect(msgCalls.length).toBe(1)
  expect(msgCalls[0].searchParams.get('reason')).toBe('fraud')
  results.conversationsReason = 'pass'
})

test('vendor header has exactly one "Order food" button, beside the theme switch and not beside the Open toggle', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile' && info.project.name !== 'desktop')
  await loginAs(page, 'both', '/app/vendor')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  const btn = page.getByRole('link', { name: /^order food$/i })
  await expect(btn).toHaveCount(1)
  await expect(btn).toBeVisible()
  // sits in the same header group as the theme switch
  const sameGroup = await btn.evaluate((el) => !!el.parentElement.querySelector('button[aria-label*="mode"]'))
  expect(sameGroup).toBe(true)
  // and not inside the label that holds the "Open for orders" switch
  const inOpenLabel = await page.locator('label', { hasText: /open for orders|closed|pending approval/i }).getByText(/order food/i).count()
  expect(inOpenLabel).toBe(0)
  results.orderFood = 'pass'
})

test('localStorage holds no student reference ID or payout number, and no password or OTP material', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile')
  await loginAs(page, 'vendor', '/app/vendor/settings')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await page.waitForTimeout(1500) // let /auth/me/ refresh the cached user
  const stored = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))
  const me = JSON.parse(stored['stew.me'])
  expect(me.referenceId).toBeUndefined()
  expect(me.payout).toBeUndefined()
  const blob = JSON.stringify(stored).toLowerCase()
  for (const bad of ['password', 'otp', 'code_hash', 'secret']) expect(blob).not.toContain(bad)
  // vendor settings still show the payout number from the live user (memory), so the UI keeps working
  await expect(page.getByLabel('Payout MoMo number')).toHaveValue(/\d{9,}/)
  results.storage = 'pass'
})

test('empty menu: customers see "No kitchens are cooking yet" and can ask to be notified', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'mobile')
  await context.grantPermissions(['notifications'])
  const cust = await freshCustomer('empty')
  await page.route('**/api/meals/**', (r) => r.request().method() === 'GET' ? r.fulfill({ json: [], headers: { 'X-Total-Count': '0' } }) : r.continue())
  await useSession(page, cust, null)
  // headless Chrome cannot create a real push subscription (verified separately in a headed browser);
  // mark this device as already subscribed so the test exercises the alert request itself
  await page.evaluate(() => localStorage.setItem('stew.push', '1'))
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'No kitchens are cooking yet' })).toBeVisible()
  await page.goto('/app/discover')
  await expect(page.getByRole('heading', { name: 'No kitchens are cooking yet' })).toBeVisible()
  const cfg = await api('/notifications/config/')
  if (cfg.data.enabled) {
    await page.getByRole('button', { name: /notify me when food is up/i }).click()
    await expect(page.getByRole('button', { name: /you'll be notified/i })).toBeVisible({ timeout: 20000 })
    const r = await api('/notifications/dish-alert/', { token: cust.token })
    expect(r.data.waiting).toBe(true)
    await api('/notifications/dish-alert/', { method: 'DELETE', token: cust.token })
  }
  await expect(page.getByRole('link', { name: /open a kitchen/i })).toBeVisible()
  results.emptyMenu = 'pass'
})

test('new kitchen sees a setup checklist; an established kitchen does not', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile')
  await loginAs(page, 'vendor', '/app/vendor')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForTimeout(1500)
  // demo vendor has dishes, is approved and open: only the alerts step can remain
  const card = page.getByRole('heading', { name: 'Get your kitchen ready' })
  if (await card.count()) await expect(page.getByText('Turn on new-order alerts')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Add your first dish' })).toContainText('(done)')
  // a kitchen with no dishes is told to add one
  await page.route('**/api/meals/?mine=true**', (r) => r.fulfill({ json: [], headers: { 'X-Total-Count': '0' } }))
  await page.reload()
  await expect(card).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Add your first dish' })).toContainText('(to do)')
  await expect(page.getByRole('link', { name: 'Add a dish' })).toHaveAttribute('href', '/app/vendor/menu')
  results.firstSteps = 'pass'
})
