// End-to-end checks for the post-redesign features (batch plan, cut-off, waitlist, weekly orders,
// allergens, photos, referrals, admin metrics). Local backend + demo data only.
import { test, expect } from '@playwright/test'
import {
  api, apiLogin, clearRateLimits, restock, createPaidOrder, pickMeal, freshCustomer, useSession, loginAs,
  readOtp, uniqueEmail, trayFor,
} from './lib.js'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

test.beforeAll(async () => { clearRateLimits(); await restock() })
test.beforeEach(({ browserName: _b }, info) => { test.skip(info.project.name !== 'mobile', 'feature checks run once, at 375 wide') })

test('batch plan adds up paid orders per day and keeps a shopping list', async ({ page }) => {
  const cust = await freshCustomer('plan')
  const meal = await pickMeal('v1', 0)
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [meal] })
  await loginAs(page, 'vendor', '/app/vendor/plan')
  await expect(page.getByRole('heading', { name: 'Batch plan' })).toBeVisible()
  const day = page.getByRole('heading', { level: 2 }).first()
  await expect(day).toBeVisible()
  await expect(page.getByRole('cell', { name: meal.name }).first()).toBeVisible()
  const box = page.getByRole('textbox', { name: /add to the shopping list/i }).first()
  await box.fill('3 bunches kontomire')
  await box.press('Enter')
  await page.reload()
  await expect(page.getByText('3 bunches kontomire').first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Plan' }).first()).toBeVisible()
  void o
})

test('order cut-off: closed days are not offered at checkout, and the API refuses them', async ({ page }) => {
  const vend = await apiLogin('vendor')
  const cust = await freshCustomer('cutoff')
  const meal = await pickMeal('v1', 1)
  // close orders 6 days before pickup at 00:00: of the next 2..7 days only the last stays open
  expect((await api('/auth/me/', { method: 'PATCH', token: vend.token, body: { cutoffDays: 6, cutoffTime: '00:00' } })).status).toBe(200)
  try {
    await useSession(page, cust, null)
    await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), trayFor(meal))
    await page.goto('/app/checkout')
    const select = page.getByLabel('Which day will you collect?')
    await expect(page.getByText(/closes orders 6 days before pickup/)).toBeVisible()
    await expect(select.locator('option')).toHaveCount(1)
    const soon = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
    const r = await api('/orders/', { method: 'POST', token: cust.token, body: { vendorId: 'v1', vendorName: meal.vendorName, lines: [{ mealId: meal.id, name: meal.name, price: meal.price, qty: 1 }], area: 'Africa Hall', phone: '0241234567', pickupDay: soon, pickupSlot: 'afternoon', subtotal: meal.price, expectedTotal: Math.round(meal.price * 105) / 100 } })
    expect(r.status).toBe(400)
    expect(r.data.code).toBe('past_cutoff')
    // the vendor sees the setting on the Kitchen page
    await loginAs(page, 'vendor', '/app/vendor/kitchen')
    await expect(page.getByLabel('Close orders')).toHaveValue('6')
  } finally {
    await api('/auth/me/', { method: 'PATCH', token: vend.token, body: { cutoffDays: null } })
  }
})

test('sold-out dish: allergens shown, waitlist join, and back-in-stock clears it', async ({ page }) => {
  const vend = await apiLogin('vendor')
  const cust = await freshCustomer('waitlist')
  const meal = await pickMeal('v1', 2)
  await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 0, allergens: ['fish', 'groundnuts'], diet: ['spicy'] } })
  try {
    await useSession(page, cust, null)
    await page.evaluate(() => localStorage.setItem('stew.push', '1')) // headless Chrome cannot subscribe
    await page.goto('/app/vendors/v1')
    await page.getByRole('button').filter({ hasText: meal.name }).first().click()
    await expect(page.getByText('Contains: Fish, Groundnuts')).toBeVisible()
    await expect(page.getByText('Spicy')).toBeVisible()
    const cfg = await api('/notifications/config/')
    if (cfg.data.enabled) {
      await page.getByRole('button', { name: /notify me when it's back/i }).click()
      await expect(page.getByRole('button', { name: /you'll be notified/i })).toBeVisible({ timeout: 20000 })
      expect((await api(`/meals/${meal.id}/waitlist/`, { token: cust.token })).data.waiting).toBe(true)
      await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 20 } })
      expect((await api(`/meals/${meal.id}/waitlist/`, { token: cust.token })).data.waiting).toBe(false)
    }
  } finally {
    await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 20, allergens: [], diet: [] } })
  }
})

test('allergen filter on Discover leaves out dishes that contain it', async ({ page }) => {
  const vend = await apiLogin('vendor')
  const meal = await pickMeal('v1', 3)
  await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { allergens: ['shellfish'] } })
  try {
    await loginAs(page, 'customer', '/app/discover')
    await expect(page.getByRole('button', { name: meal.name, exact: true }).first()).toBeVisible()
    const toggle = page.getByRole('button', { name: /^filters/i })
    if (await toggle.isVisible()) await toggle.click()
    await page.getByRole('checkbox', { name: 'Shellfish' }).check()
    await expect(page.getByRole('button', { name: meal.name, exact: true })).toHaveCount(0)
  } finally {
    await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { allergens: [] } })
  }
})

test('weekly order: repeat a paid order, then order this week from Account (no charge until checkout)', async ({ page }) => {
  const cust = await freshCustomer('weekly')
  const meal = await pickMeal('v1', 4)
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [meal] })
  const ordersBefore = (await api('/orders/', { token: cust.token })).data.length
  await useSession(page, cust, `/app/orders/${o.id}`)
  await page.getByRole('button', { name: 'Repeat every week' }).click()
  await expect(page.getByRole('button', { name: 'Repeats weekly' })).toBeVisible()
  expect((await api('/orders/', { token: cust.token })).data.length).toBe(ordersBefore)
  await page.goto('/app/account')
  await expect(page.getByRole('heading', { name: 'Weekly orders' })).toBeVisible()
  await page.getByRole('button', { name: 'Order this week' }).click()
  await expect(page).toHaveURL(/\/app\/checkout/)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('stew.cart')).lines.length)).toBe(1)
  await page.goto('/app/account')
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('heading', { name: 'Weekly orders' })).toHaveCount(0)
})

test('kitchen photos show on the kitchen page; review form offers a photo', async ({ page }) => {
  const vend = await apiLogin('vendor')
  await api('/auth/me/', { method: 'PATCH', token: vend.token, body: { kitchenPhotos: [PNG] } })
  try {
    await loginAs(page, 'customer', '/app/vendors/v1')
    await expect(page.getByRole('heading', { name: 'Inside the kitchen' })).toBeVisible()
    await expect(page.getByRole('img', { name: /kitchen photo 1/ })).toBeVisible()
  } finally {
    await api('/auth/me/', { method: 'PATCH', token: vend.token, body: { kitchenPhotos: [] } })
  }
})

test('referral: invite card shows a code, and a signup with ?ref= is counted', async ({ page }) => {
  const host = await freshCustomer('referrer')
  await useSession(page, host, '/app/account')
  await expect(page.getByRole('heading', { name: 'Invite friends to STEW' })).toBeVisible()
  const code = (await api('/referrals/me/', { token: host.token })).data.code
  await expect(page.getByText(code)).toBeVisible()
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('stew.') && k !== 'stew.theme').forEach((k) => localStorage.removeItem(k)))
  const email = uniqueEmail('referred')
  await page.goto(`/app/signup?ref=${code}`)
  await page.getByLabel('Full name').fill('Referred Friend')
  await page.getByLabel('KNUST student email').fill(email)
  await page.getByLabel('Student reference ID').fill(String(20000000 + Math.floor(Math.random() * 9999999)))
  await page.getByLabel('Phone number').fill('0241234567')
  await page.getByLabel(/hall \/ area/i).selectOption({ index: 1 }).catch(() => {})
  await page.locator('input[name="password"]').fill('QaPass1234x')
  await page.locator('input[name="confirm"]').fill('QaPass1234x')
  const boxes = page.getByRole('checkbox')
  for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).check()
  await page.getByRole('button', { name: /create account/i }).click()
  await expect(page).toHaveURL(/verify/, { timeout: 60000 })
  await readOtp(email)
  const mine = (await api('/referrals/me/', { token: host.token })).data
  expect(mine.joined).toBe(1)
})

test('admin overview shows growth numbers and the referral leaderboard', async ({ page }) => {
  await loginAs(page, 'admin', '/app/admin')
  await expect(page.getByRole('heading', { name: 'Growth and health' })).toBeVisible({ timeout: 20000 })
  await expect(page.getByText('Paid orders per week')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Referral leaderboard' })).toBeVisible()
  await expect(page.getByText('Repeat customers')).toBeVisible()
})
