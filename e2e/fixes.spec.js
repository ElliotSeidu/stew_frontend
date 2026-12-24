// Regression checks for the pre-launch frontend fixes (H1-H6, M2, M3). Local backend + demo data only.
import { test, expect } from '@playwright/test'
import { feeFor, totalFor } from '../src/fee.js'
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
  const fresh = page.waitForResponse((r) => /\/api\/meals\//.test(r.url()))
  await page.goto('/app/checkout')
  await fresh
  await expect(page.getByRole('checkbox', { name: /safety points/i })).toBeVisible()
  await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 0 } })
  try {
    await page.getByRole('checkbox', { name: /safety points/i }).check()
    await page.getByRole('button', { name: /review & confirm/i }).click()
    await page.getByRole('checkbox', { name: /reviewed my order total/i }).check()
    await page.getByRole('button', { name: /pay now with paystack/i }).click()
    const msg = page.getByText(/portion|sold out|no longer available|out of stock/i).first()
    await expect(msg).toBeVisible({ timeout: 20000 })
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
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
  await page.route(/\/api\/reviews\//, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { errors: { orderId: 'You already reviewed this order.' } } }) : r.continue()))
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

test('H1: fee and total match the server rule (HALF_UP on whole pesewas) for every subtotal', () => {
  // server: fee = round_half_up(subtotal * 0.05, 2 places); total = subtotal + fee
  const serverFee = (p) => Math.floor((p * 5 + 50) / 100) // integer pesewas, exact
  for (const v of [2.9, 20.7, 42.3, 47.3, 80.3, 90.3, 95.3]) {
    expect(Math.round(feeFor(v) * 100)).toBe(serverFee(Math.round(v * 100)))
  }
  const bad = []
  for (let p = 1; p <= 20000; p++) {
    const sub = p / 100
    if (Math.round(feeFor(sub) * 100) !== serverFee(p) || Math.round(totalFor(sub) * 100) !== p + serverFee(p)) bad.push(sub)
  }
  expect(bad).toEqual([])
})

test('H2: payout batch is blocked when the amount changed while the dialog was open', async ({ page }) => {
  await loginAs(page, 'admin', '/app/admin/payouts')
  await expect(page.getByRole('heading', { name: 'Who is owed what' })).toBeVisible({ timeout: 20000 })
  const btn = page.getByRole('button', { name: /create payout batch/i })
  if (await btn.isDisabled()) test.skip(true, 'nothing owed on this stack')
  let posted = false
  await page.route(/\/api\/payouts\/batches\//, (r) => { if (r.request().method() === 'POST') posted = true; return r.fallback() })
  let n = 0
  await page.route(/\/api\/admin\/payouts\/preview\//, async (r) => {
    n++
    if (n < 2) return r.fallback()
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, total: Number(j.total) + 1 } })
  })
  await btn.click()
  await page.getByRole('dialog').getByRole('button', { name: /yes, create batch/i }).click()
  await expect(page.getByText(/owed changed/i)).toBeVisible({ timeout: 10000 })
  expect(posted).toBe(false)
})

test('H2: the create button is disabled when the payout preview failed', async ({ page }) => {
  await page.route(/\/api\/admin\/payouts\/preview\//, (r) => r.abort())
  await loginAs(page, 'admin', '/app/admin/payouts')
  await expect(page.getByRole('button', { name: /create payout batch/i })).toBeDisabled({ timeout: 20000 })
})

test('L3: an unreachable server is not reported as the user being offline', async ({ page }) => {
  await page.route(/\/api\/auth\/login\//, (r) => r.abort())
  await page.goto('/app/login')
  await page.locator('input[name="email"]').fill('someone@st.knust.edu.gh')
  await page.locator('input[name="password"]').fill('whatever-123')
  await page.getByRole('button', { name: /log in/i }).first().click()
  await expect(page.getByText(/could not reach stew/i).first()).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(/appear to be offline/i)).toHaveCount(0)
})

const norm = (t) => String(t).replace(/\u00A0/g, ' ')

test('cart: a stale price is refreshed from the server and the page shows one consistent total', async ({ page }) => {
  const cust = await freshCustomer('cart')
  const meal = await pickMeal('v1', 0)
  await useSession(page, cust, null)
  await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), trayFor({ ...meal, price: meal.price + 5 }))
  await page.goto('/app/checkout')
  await expect(page.getByText(/price of .* changed/i)).toBeVisible({ timeout: 15000 })
  const body = norm(await page.locator('body').innerText())
  expect(body).not.toContain(`GH¢ ${(meal.price + 5).toFixed(2)}`)
  const summary = norm(await page.getByText('Total to pay').locator('xpath=..').innerText())
  const button = norm(await page.getByRole('button', { name: /review & confirm/i }).innerText())
  const amount = (summary.match(/GH¢ ([0-9.]+)/) || [])[1]
  expect(amount).toBeTruthy()
  expect(button).toContain(`GH¢ ${amount}`)
})

test('cart: quantity is lowered to the portions left, with a message', async ({ page }) => {
  const vend = await apiLogin('vendor')
  const cust = await freshCustomer('clamp')
  const meal = await pickMeal('v1', 1)
  await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 2 } })
  try {
    await useSession(page, cust, null)
    await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), { vendorId: meal.vendorId, lines: [{ meal: { ...meal, left: 9 }, qty: 5, note: '' }] })
    await page.goto('/app/cart')
    await expect(page.getByText(/portions of .* are left/i)).toBeVisible({ timeout: 15000 })
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('stew.cart')).lines[0].qty)).toBe(2)
  } finally { await restock() }
})

test('support: no fake photo field, and ?order= is preselected once orders load', async ({ page }) => {
  const cust = await freshCustomer('support')
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 2)] })
  await useSession(page, cust, `/app/support/new?order=${o.id}&type=missing`)
  await expect(page.getByLabel('Which order?')).toHaveValue(o.id, { timeout: 15000 })
  await expect(page.getByText(/photo evidence/i)).toHaveCount(0)
  await expect(page.locator('input[type=file]')).toHaveCount(0)
})

test('landing hero: static first slide under reduced motion; Escape closes the mobile menu', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 375, height: 812 } })
  const page = await ctx.newPage()
  try {
    await page.goto('/')
    await page.waitForTimeout(1500)
    await expect(page.locator('span[style*="stew-hero-bar"]')).toHaveCount(0)
    await page.waitForTimeout(6500)
    await expect(page.getByRole('button', { name: /go to slide 1/i })).toBeVisible()
    await expect(page.locator('span[style*="width: 100%"]').first()).toBeVisible()
    const menu = page.getByRole('button', { name: 'Menu' })
    await menu.click()
    await expect(menu).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
  } finally { await ctx.close() }
})

test('kitchen page: a 500-letter review word does not widen the page', async ({ page }) => {
  const long = 'W'.repeat(500)
  await page.route(/\/api\/vendors\/v1\/reviews\//, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [{ rating: 5, tags: [], text: long, createdAt: Date.now() }] }) : r.continue()))
  await loginAs(page, 'customer', '/app/vendors/v1')
  await expect(page.getByText(long.slice(0, 40))).toBeVisible({ timeout: 15000 })
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(over).toBeLessThanOrEqual(1)
})

test('review: an already reviewed order is refused; a failed background poll keeps the list with a banner', async ({ page }) => {
  const cust = await freshCustomer('rev')
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 3)] })
  await useSession(page, cust, '/app/orders')
  await expect(page.getByText(o.id).first()).toBeVisible()
  await page.route('**/api/orders/**', (r) => r.abort())
  await expect(page.getByText(/could not refresh just now/i)).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(o.id).first()).toBeVisible()
  await page.unroute('**/api/orders/**')
  await page.route(`**/api/orders/${o.id}/`, async (r) => {
    const res = await r.fetch(); const j = await res.json()
    await r.fulfill({ response: res, json: { ...j, status: 'delivered', reviewed: true } })
  })
  await page.goto(`/app/orders/${o.id}/review`)
  await expect(page.getByText(/already rated this order/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /submit review/i })).toHaveCount(0)
})

test('failures show an error with Retry, never empty or zero data', async ({ page }) => {
  await loginAs(page, 'customer', '/app/discover')
  await page.route('**/api/meals/**', (r) => r.abort())
  await page.goto('/app/favorites')
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('No favorite meals yet')).toHaveCount(0)
  await page.unroute('**/api/meals/**')
  await page.route('**/api/payouts/**', (r) => r.abort())
  await loginAs(page, 'vendor', '/app/vendor/earnings')
  await expect(page.getByText('Could not load your earnings.')).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('GH¢ 0.00')).toHaveCount(0)
  await page.unroute('**/api/payouts/**')
  await page.route('**/api/payouts/**', (r) => r.abort())
  await loginAs(page, 'admin', '/app/admin')
  await expect(page.getByText(/could not load some of these numbers/i)).toBeVisible({ timeout: 15000 })
})

test('dish sheet: Escape closes it and focus returns; a favourite opens it from Favorites', async ({ page }) => {
  const meal = await pickMeal('v1', 0)
  await loginAs(page, 'customer', '/app/vendors/v1')
  const dish = page.getByRole('button').filter({ hasText: meal.name }).first()
  await dish.focus()
  await dish.press('Enter')
  const sheet = page.getByRole('dialog', { name: meal.name })
  await expect(sheet).toBeVisible()
  await expect(sheet).toBeFocused()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement.closest('[role=dialog]'))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(dish).toBeFocused()
  await page.evaluate((id) => localStorage.setItem('stew.favs', JSON.stringify(['m:' + id])), meal.id)
  await page.goto('/app/favorites')
  await page.getByRole('heading', { name: meal.name }).first().click()
  await expect(page.getByRole('dialog', { name: meal.name })).toBeVisible()
})

test('vendor without a kitchen can log out from Apply; vendor cards show the pickup slot', async ({ page }) => {
  const cust = await freshCustomer('apply')
  await useSession(page, cust, '/app/vendor/apply')
  await page.getByRole('button', { name: /^log out$/i }).click()
  await expect(page).toHaveURL(/login/)
  const buyer = await freshCustomer('slot')
  await createPaidOrder(buyer.token, { vendorId: 'v1', meals: [await pickMeal('v1', 4)] })
  await loginAs(page, 'vendor', '/app/vendor')
  await expect(page.getByText(/Pickup .*·.*(Afternoon|Morning|Evening|noon)/i).first()).toBeVisible({ timeout: 20000 })
})

test('Order again with a sold-out dish does not claim it was added; login returns to the requested page', async ({ page }) => {
  const vend = await apiLogin('vendor')
  const cust = await freshCustomer('again')
  const meal = await pickMeal('v1', 3)
  const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [meal] })
  await api(`/meals/${meal.id}/`, { method: 'PATCH', token: vend.token, body: { stock: 0 } })
  try {
    await useSession(page, cust, `/app/orders/${o.id}`)
    await page.getByRole('button', { name: 'Order again' }).click()
    await expect(page.getByText(/sold out or no longer on the menu/i)).toBeVisible()
    await expect(page.getByText('Items added to your tray')).toHaveCount(0)
    // signed out, ask for a deep link, log in, land on it
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('stew.') && k !== 'stew.theme').forEach((k) => localStorage.removeItem(k)))
    await page.goto(`/app/support/new?order=${o.id}`)
    await expect(page).toHaveURL(/login/)
    await page.getByLabel(/email/i).first().fill(cust.user.email)
    await page.locator('input[type=password]').first().fill('QaPass1234x')
    await page.getByRole('button', { name: /^log in$/i }).click()
    await expect(page).toHaveURL(new RegExp(`support/new\\?order=${o.id}`), { timeout: 30000 })
  } finally { await restock() }
})

test('toasts stay visible above an open dialog', async ({ page }) => {
  await loginAs(page, 'customer', '/app/account')
  await page.getByRole('button', { name: /log out/i }).first().click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  const res = await page.evaluate(async () => {
    window.dispatchEvent(new CustomEvent('stew:unauthorized', { detail: {} }))
    await new Promise((r) => setTimeout(r, 300))
    const t = [...document.querySelectorAll('[popover] div')].find((d) => /session expired/i.test(d.textContent))
    if (!t) return { found: false }
    const box = document.querySelector('[popover]')
    box.style.pointerEvents = 'auto'
    t.style.pointerEvents = 'auto'
    const b = t.getBoundingClientRect()
    const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
    return { found: true, onTop: !!hit?.closest('[popover]') }
  })
  expect(res).toEqual({ found: true, onTop: true })
})

test('layout: no sideways scroll and no clipped buttons at 320, 360 and 375 wide', async ({ page }) => {
  const cust = await freshCustomer('layout')
  const meal = await pickMeal('v1', 0)
  for (const w of [320, 360, 375]) {
    await page.setViewportSize({ width: w, height: 800 })
    await useSession(page, cust, null)
    await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), trayFor(meal))
    for (const path of ['/app/cart', '/app/discover']) {
      await page.goto(path)
      await page.waitForTimeout(1200)
      const m = await page.evaluate(() => {
        const bad = []
        for (const b of document.querySelectorAll('article button, article a[role=button], main button')) {
          const r = b.getBoundingClientRect()
          if (!r.width) continue
          let p = b.parentElement
          while (p && p !== document.body) {
            const cs = getComputedStyle(p)
            if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') {
              const pr = p.getBoundingClientRect()
              if (r.right > pr.right + 1 || r.left < pr.left - 1) bad.push((b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 20))
              break
            }
            p = p.parentElement
          }
        }
        return { over: document.documentElement.scrollWidth - window.innerWidth, bad }
      })
      expect(m.over, `${path} at ${w}`).toBeLessThanOrEqual(1)
      expect(m.bad, `${path} at ${w}`).toEqual([])
    }
  }
})

test('M1: sign-out drops the push subscription (needs a real service worker and push service)', async () => {
  test.skip(true, 'Push subscriptions only exist in headed Chrome with a real push service; not reproducible headless. Covered by code review.')
})
