// Regression checks for the pre-launch frontend fixes (H1-H6, M2, M3). Local backend + demo data only.
import { test, expect } from '@playwright/test'
import {
  api, apiLogin, clearRateLimits, restock, createPaidOrder, pickMeal, freshCustomer, useSession, loginAs, trayFor,
} from './lib.js'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test.beforeAll(async () => { clearRateLimits(); await restock() })
test.beforeEach(({ browserName: _b }, info) => { test.skip(info.project.name !== 'mobile', 'fix checks run once, at 375 wide') })

test('H1: a chef who is also a student sees only their own purchases, and cannot cancel a customer order', async ({ page }) => {
  const both = await apiLogin('both')
  const vid = both.user.vendorId
  test.skip(!vid, 'the both-account has no kitchen on this stack')
  const dishes = await api('/meals/?mine=true', { token: both.token })
  const own = Array.isArray(dishes.data) ? dishes.data.filter((m) => m.on !== false) : []
  test.skip(!own.length, 'the both-account kitchen has no live dish')
  const stud = await freshCustomer('h1')
  await api(`/meals/${own[0].id}/`, { method: 'PATCH', token: both.token, body: { stock: 30 } })
  const kitchenOrder = await createPaidOrder(stud.token, { vendorId: vid, meals: [{ ...own[0], vendorName: own[0].vendorName || 'kitchen' }] })
  const mine = await createPaidOrder(both.token, { vendorId: 'v1', meals: [await pickMeal('v1', 0)] })
  await useSession(page, both, '/app/orders')
  await expect(page.getByText(mine.id).first()).toBeVisible()
  await expect(page.getByText(kitchenOrder.id)).toHaveCount(0)
  // opening the kitchen order through the customer view must not offer buyer-only actions
  await page.goto(`/app/orders/${kitchenOrder.id}`)
  await expect(page.getByRole('heading', { name: /^Order/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /cancel order/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /i received my food/i })).toHaveCount(0)
  // and the list the API gives with scope=customer excludes it
  const list = await api('/orders/?scope=customer', { token: both.token })
  expect(JSON.stringify(list.data)).not.toContain(kitchenOrder.id)
})

test('H2: an order paid in the background flips from Awaiting payment without a manual reload', async ({ page }) => {
  const cust = await freshCustomer('h2')
  const unpaid = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 1)], pay: false })
  await useSession(page, cust, `/app/orders/${unpaid.id}`)
  await expect(page.getByTestId('awaiting-payment-card')).toBeVisible()
  // keep the 1 second countdown ticking for a while first: this is what used to restart the poll
  await page.waitForTimeout(2500)
  const init = await api('/payments/initialize/', { method: 'POST', token: cust.token, body: { orderId: unpaid.id, amount: Math.round(Number(unpaid.total) * 100), currency: 'GHS' } })
  const ver = await api('/payments/verify/', { method: 'POST', token: cust.token, body: { orderId: unpaid.id, reference: init.data.reference } })
  expect(ver.status).toBeLessThan(300)
  await expect(page.getByTestId('awaiting-payment-card')).toHaveCount(0, { timeout: 12000 })
})

test('H3: a first visit with no service worker controller does not reload the page', async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 375, height: 812 } })
  const page = await ctx.newPage()
  try {
    await page.goto('/legal/terms')
    await page.evaluate(() => { window.__noReload = true })
    // wait for the worker to install and claim the page (controllerchange fires on a first install)
    const claimed = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false
      await navigator.serviceWorker.ready
      for (let i = 0; i < 40 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 250))
      await new Promise((r) => setTimeout(r, 1500))
      return !!navigator.serviceWorker.controller
    })
    expect(claimed).toBe(true)
    expect(await page.evaluate(() => window.__noReload === true)).toBe(true)
  } finally {
    await ctx.close()
  }
})

test('H5: saving the kitchen profile keeps kitchen photos the chef did not touch', async ({ page }) => {
  const vend = await apiLogin('vendor')
  await api('/auth/me/', { method: 'PATCH', token: vend.token, body: { kitchenPhotos: [PNG] } })
  try {
    // the cached user never has photos (they are not stored), so this is the "fresh login" shape
    await loginAs(page, 'vendor', '/app/vendor/kitchen')
    await expect(page.getByRole('img', { name: /kitchen photo 1/i })).toBeVisible({ timeout: 15000 })
    const bio = page.getByLabel(/about your pot/i).first()
    await bio.fill('Fixes spec: photos must survive a save ' + Date.now())
    await page.getByRole('button', { name: /save kitchen profile/i }).click()
    await expect(page.getByText('Kitchen profile saved')).toBeVisible()
    const me = await api('/auth/me/', { token: vend.token })
    expect(me.data.kitchenPhotos?.length).toBe(1)
    // if the fresh profile cannot be loaded, Save stays off so nothing can be wiped
    await page.route('**/api/auth/me/', (r) => (r.request().method() === 'GET' ? r.abort() : r.continue()))
    await page.goto('/app/vendor/kitchen')
    await expect(page.getByRole('button', { name: /save kitchen profile/i })).toBeDisabled()
    await expect(page.getByText(/saving is switched off/i)).toBeVisible()
    expect((await api('/auth/me/', { token: vend.token })).data.kitchenPhotos?.length).toBe(1)
  } finally {
    await api('/auth/me/', { method: 'PATCH', token: vend.token, body: { kitchenPhotos: [] } })
  }
})

test('H6: a sold-out dish at checkout shows the real reason, not "Something went wrong"', async ({ page }) => {
  const vend = await apiLogin('vendor')
  const cust = await freshCustomer('h6')
  const meal = await pickMeal('v1', 2)
  await useSession(page, cust, null)
  await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), trayFor(meal))
  await page.goto('/app/checkout')
  await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 0 } })
  try {
    await page.getByRole('checkbox', { name: /safety points/i }).check()
    await page.getByRole('button', { name: /review & confirm/i }).click()
    await page.getByRole('checkbox', { name: /reviewed my order total/i }).check()
    await page.getByRole('button', { name: /pay now with paystack/i }).click()
    const alert = page.getByRole('alert').filter({ hasText: /.+/ }).first()
    await expect(alert).toBeVisible({ timeout: 20000 })
    await expect(alert).not.toContainText('Something went wrong')
    await expect(alert).toContainText(/left|sold out|available|stock|portion/i)
  } finally {
    await restock()
  }
})

test('M2: editing a dish after it sold does not overwrite its stock', async ({ page }) => {
  const vend = await apiLogin('vendor')
  const meal = await pickMeal('v1', 3)
  await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 20 } })
  await loginAs(page, 'vendor', '/app/vendor/menu')
  const row = page.getByRole('listitem').filter({ hasText: meal.name }).first()
  await expect(row).toBeVisible({ timeout: 15000 })
  await row.getByRole('button', { name: /^edit$/i }).click()
  // portions sell while the form is open
  await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 7 } })
  const desc = page.getByLabel(/description/i).first()
  await desc.fill('Edited description ' + Date.now())
  await page.getByRole('button', { name: /^save/i }).last().click()
  await expect(page.getByText('Dish updated')).toBeVisible({ timeout: 15000 })
  const after = (await api('/meals/?mine=true', { token: vend.token })).data.find((m) => m.id === meal.id)
  expect(after.left).toBe(7)
  await restock()
})

test('M3: a failed review submit shows the error and keeps the form', async ({ page }) => {
  const cust = await freshCustomer('m3')
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 0)] })
  await useSession(page, cust, `/app/orders/${o.id}/review`)
  // the review page only opens for collected orders; stub the order and the review call
  await page.route(`**/api/orders/${o.id}/`, async (r) => {
    const res = await r.fetch()
    const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, status: 'delivered' } })
  })
  await page.route('**/api/reviews/**', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { errors: { orderId: 'You already reviewed this order.' } } }) : r.continue()))
  await page.goto(`/app/orders/${o.id}/review`)
  await page.getByRole("radio", { name: "5 out of 5" }).click()
  await page.getByRole('button', { name: /submit review/i }).click()
  await expect(page.getByText('You already reviewed this order.')).toBeVisible({ timeout: 10000 })
  await expect(page.getByRole('button', { name: /submit review/i })).toBeVisible()
})

test('toasts show above an open dialog; admin payouts lists who is owed what', async ({ page }) => {
  await loginAs(page, 'admin', '/app/admin/payouts')
  await expect(page.getByRole('heading', { name: 'Who is owed what' })).toBeVisible({ timeout: 20000 })
  await page.getByRole('button', { name: /create payout batch/i }).click()
  await expect(page.getByRole('heading', { name: /create this payout batch/i })).toBeVisible()
  await page.getByRole('button', { name: /go back/i }).click()
  // the toast region is a top-layer popover so it is never hidden behind a modal
  expect(await page.evaluate(() => document.querySelector('[popover]')?.matches(':popover-open'))).toBe(true)
})

test('M1: sign-out drops the push subscription (needs a real service worker and push service)', async () => {
  test.skip(true, 'Push subscriptions only exist in headed Chrome with a real push service; not reproducible headless. Covered by code review.')
})
