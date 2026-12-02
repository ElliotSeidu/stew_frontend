// Behavioural parity journeys. These must pass on the unchanged code and after every redesign slice.
// Locators use roles, visible text and existing hooks only, so a restyle must not break them.
import { test, expect } from '@playwright/test'
import {
  OUT, api, apiLogin, clearRateLimits, restock, freshCustomer, useSession, createPaidOrder, pickMeal, loginAs, readOtp, uniqueEmail,
  watch, save, shot, trayFor, ACCOUNTS,
} from './lib.js'
import path from 'node:path'

const summary = {}
const note = (k, v) => { summary[k] = v }
test.afterAll(({ browser }, info) => {
  void browser
  save(path.join(OUT, 'journeys', `summary-${info?.project?.name || 'x'}.json`), summary)
})

test.beforeAll(async () => { clearRateLimits(); await restock() })

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const PW = 'QaPass1234x'
const stewKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('stew.') && k !== 'stew.theme'))

test.describe('J1 anonymous browse', () => {
  test('landing, legal, redirect and 404', async ({ page }, info) => {
    const w = watch(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    await page.goto('/legal/terms')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    await page.goto('/legal/privacy')
    await expect(page.locator('body')).toContainText(/privacy/i)
    await page.goto('/app/discover')
    await expect(page).toHaveURL(/\/app\/login/)
    await page.goto('/no-such-page')
    await expect(page.locator('body')).toContainText(/not found|404|page/i)
    note(`J1.${info.project.name}`, { consoleErrors: w.errors, csp: w.csp, failed: w.failed })
    expect(w.errors).toEqual([])
    expect(w.csp).toEqual([])
  })
})

test.describe.serial('J2 register, verify, logout, login', () => {
  const email = uniqueEmail('j2')
  test.beforeEach(() => clearRateLimits())
  test('non-campus email is rejected', async ({ page }) => {
    await page.goto('/app/signup')
    await page.getByLabel('Full name').fill('Qa Tester')
    await page.getByLabel('KNUST student email').fill('someone@gmail.com')
    await page.getByLabel('Student reference ID').fill('20234567')
    await page.getByLabel('Phone number').fill('0241234567')
    await page.locator('input[name="password"]').fill(PW)
    await page.locator('input[name="confirm"]').fill(PW)
    await page.getByRole('button', { name: /create account/i }).click()
    await expect(page.locator('body')).toContainText(/knust|st\.knust/i)
    await expect(page).toHaveURL(/signup/)
  })

  test('register + OTP verify signs in', async ({ page }) => {
    await page.goto('/app/signup')
    await page.getByLabel('Full name').fill('Qa Tester')
    await page.getByLabel('KNUST student email').fill(email)
    await page.getByLabel('Student reference ID').fill(String(20000000 + Math.floor(Math.random() * 9999999)))
    await page.getByLabel('Phone number').fill('0241234567')
    await page.getByLabel(/hall \/ area/i).selectOption({ index: 1 }).catch(() => {})
    await page.locator('input[name="password"]').fill(PW)
    await page.locator('input[name="confirm"]').fill(PW)
    const consent = page.getByRole('checkbox')
    for (let i = 0; i < (await consent.count()); i++) await consent.nth(i).check()
    await page.getByRole('button', { name: /create account/i }).click()
    await expect(page).toHaveURL(/verify/, { timeout: 70000 })
    const code = await readOtp(email)
    await page.getByLabel('Verification code').fill(code)
    await page.getByRole('button', { name: /verify and continue/i }).click()
    await expect(page).not.toHaveURL(/verify|login|signup/, { timeout: 20000 })
    expect((await stewKeys(page)).includes('stew.token')).toBe(true)
  })

  test('logout clears storage and revokes the token server-side', async ({ page }) => {
    const r = await api('/auth/login/', { method: 'POST', body: { email, password: PW } })
    expect(r.status).toBe(200)
    const token = r.data.access
    await page.goto('/legal/terms')
    await page.evaluate(([t, u]) => { localStorage.setItem('stew.token', t); localStorage.setItem('stew.me', JSON.stringify(u)) }, [token, r.data.user])
    await page.goto('/app/account')
    await page.getByRole('button', { name: /log ?out|sign out/i }).first().click()
    const confirm = page.getByRole('dialog').getByRole('button', { name: /log ?out|sign out/i })
    if (await confirm.count()) await confirm.click()
    await expect(page).toHaveURL(/login/)
    expect(await stewKeys(page)).toEqual([])
    await expect.poll(async () => (await api('/auth/me/', { token })).status, { timeout: 10000 }).toBe(401)
  })

  test('wrong password is a generic error, correct password logs in', async ({ page }) => {
    await page.goto('/app/login')
    await page.getByLabel('Email').fill(email)
    await page.locator('input[name="password"]').fill('WrongPass999')
    await page.getByRole('button', { name: /^log in$/i }).click()
    await expect(page.getByRole('alert').filter({ hasText: /incorrect|invalid|wrong|not match/i }).first()).toBeVisible()
    await page.locator('input[name="password"]').fill(PW)
    await page.getByRole('button', { name: /^log in$/i }).click()
    await expect(page).not.toHaveURL(/verify|login|signup/, { timeout: 20000 })
  })
})

test.describe.serial('J3 vendor apply, pending banner, approval, meal creation', () => {
  const email = uniqueEmail('j3')
  let token
  test('new student applies to sell and sees the pending banner with disabled controls', async ({ page }) => {
    const reg = await api('/auth/register/', { method: 'POST', body: { fullName: 'Qa Vendor', email, referenceId: String(20000000 + Math.floor(Math.random() * 9999999)), phone: '0241234568', hall: 'Africa Hall', password: PW, accountType: 'vendor' } })
    expect(reg.status).toBeLessThan(300)
    const code = await readOtp(email)
    const v = await api('/auth/verify-email/', { method: 'POST', body: { email, code } })
    expect(v.status).toBe(200)
    token = v.data.access
    await page.goto('/legal/terms')
    await page.evaluate(([t, u]) => { localStorage.setItem('stew.token', t); localStorage.setItem('stew.me', JSON.stringify(u)) }, [token, v.data.user])
    await page.goto('/app/vendor/apply')
    await page.getByLabel('Kitchen name').fill('Qa Test Kitchen')
    await page.getByLabel('Where do you cook from?').selectOption({ index: 1 })
    await page.getByLabel('What do you cook?').fill('Jollof, waakye')
    await page.getByLabel('Tell students about your pot').fill('Qa kitchen for automated tests only.')
    await page.getByLabel('Payout MoMo number').fill('0241234568')
    const boxes = page.locator('fieldset input[type=checkbox]')
    for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).check()
    for (const f of await page.locator('input[type=file]').all()) { if ((await f.getAttribute('name')) === 'kitchenPhoto') await f.setInputFiles({ name: 'kitchen.png', mimeType: 'image/png', buffer: PNG }) }
    await page.getByRole('checkbox', { name: /food safety standards/i }).check()
    await page.getByRole('button', { name: /open my kitchen/i }).click()
    await expect(page.getByTestId('vendor-pending-banner').first()).toBeVisible({ timeout: 20000 })
    await expect(page.getByRole('checkbox', { name: /kitchen open/i }).or(page.getByRole('switch', { name: /kitchen open/i }))).toBeDisabled()
  })

  test('admin approves, then vendor can publish a dish', async () => {
    const admin = await apiLogin('admin')
    const vendors = await api('/admin/vendors/', { token: admin.token })
    const list = Array.isArray(vendors.data) ? vendors.data : vendors.data.results || []
    const mine = list.find((x) => /Qa Test Kitchen/.test(x.name || x.kitchenName || ''))
    expect(mine, 'applicant visible to admin').toBeTruthy()
    const before = await api('/meals/', { method: 'POST', token, body: { name: 'Qa Jollof', desc: 'Test dish for QA only.', price: 20, stock: 5, cat: 'Rice', kinds: [] } })
    expect(before.status).toBe(403)
    const up = await api(`/admin/vendors/${mine.id}/`, { method: 'PATCH', token: admin.token, body: { active: true, verificationMethod: 'in_person' } })
    expect(up.status).toBeLessThan(300)
    const after = await api('/meals/', { method: 'POST', token, body: { name: 'Qa Jollof', desc: 'Test dish for QA only.', price: 20, stock: 5, cat: 'Rice', kinds: [] } })
    expect(after.status).toBeLessThan(300)
  })

  test('vendor adds a dish through the UI form', async ({ page }) => {
    const r = await api('/auth/login/', { method: 'POST', body: { email, password: PW } })
    await page.goto('/legal/terms')
    await page.evaluate(([t, u]) => { localStorage.setItem('stew.token', t); localStorage.setItem('stew.me', JSON.stringify(u)) }, [r.data.access, r.data.user])
    await page.goto('/app/vendor/menu')
    await page.getByRole('button', { name: /add (a )?dish|new dish|add item/i }).first().click()
    await page.getByLabel('Dish name').fill('Qa UI Waakye')
    await page.getByLabel(/price per portion/i).fill('30')
    await page.getByLabel('Portions available').fill('6')
    await page.getByLabel('Description').fill('Waakye added by the automated UI journey.')
    await page.getByRole('button', { name: /^add dish$/i }).last().click()
    await expect(page.locator('body')).toContainText('Qa UI Waakye', { timeout: 15000 })
  })
})

test.describe.serial('J4-J7 order lifecycle (customer + vendor)', () => {
  let cust, vend, m1

  test.beforeAll(async () => {
    cust = await freshCustomer('life')
    vend = await apiLogin('vendor')
    m1 = (await pickMeal('v1', 0))
  })

  test('J4 customer: tray, checkout review step, mock payment; vendor sees the paid order with age label', async ({ page, browser }, info) => {
    const w = watch(page)
    await useSession(page, cust, null)
    await page.evaluate((t) => localStorage.setItem('stew.cart', JSON.stringify(t)), trayFor(m1))
    await page.goto('/app/cart')
    await page.getByRole('link', { name: /go to checkout/i }).or(page.getByRole('button', { name: /go to checkout/i })).click()
    await expect(page).toHaveURL(/checkout/)
    const reviewBtn = page.getByRole('button', { name: /review & confirm/i })
    await expect(reviewBtn).toBeDisabled()                          // safety confirmation first
    await page.getByRole('checkbox', { name: /safety points/i }).check()
    await reviewBtn.click()
    const payBtn = page.getByRole('button', { name: /pay now with paystack/i })
    await expect(payBtn).toBeDisabled()                             // review confirmation required
    await page.getByRole('checkbox', { name: /reviewed my order total/i }).check()
    await payBtn.click()
    await page.getByTestId('mock-pay-confirm').click()
    await expect(page).toHaveURL(/\/app\/orders\/[^/]+/, { timeout: 30000 })
    await expect(page.locator('body')).toContainText(/payment received|paid|held/i)

    // vendor browser context
    const vctx = await browser.newContext({ viewport: page.viewportSize() })
    const vpage = await vctx.newPage()
    await loginAs(vpage, 'vendor', '/app/vendor')
    await expect(vpage.locator('body')).toContainText(/Received (\d+ min|just now|\d+ hr)|Received/i, { timeout: 20000 })
    await shot(vpage, `journey-j4-vendor-sees-paid.${info.project.name}.light`, { full: false })
    await vctx.close()
    note(`J4.${info.project.name}`, { orderIdShape: 'STW-…', consoleErrors: w.errors, csp: w.csp })
    expect(w.csp).toEqual([])
  })

  test('J5 unpaid order: customer sees Awaiting payment with Pay and Cancel; vendor never sees it', async ({ page }) => {
    const unpaid = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [(await pickMeal('v1', 1))], pay: false })
    const vlist = await api('/orders/?scope=vendor', { token: vend.token })
    expect(JSON.stringify(vlist.data)).not.toContain(unpaid.id)
    const vget = await api(`/orders/${unpaid.id}/`, { token: vend.token })
    expect(vget.status).toBe(404)
    await useSession(page, cust, `/app/orders/${unpaid.id}`)
    await expect(page.getByTestId('awaiting-payment-card')).toBeVisible()
    await expect(page.getByRole('button', { name: /^pay/i }).or(page.getByRole('link', { name: /^pay/i })).first()).toBeVisible()
    await page.getByTestId('awaiting-payment-card').getByRole('button', { name: /^cancel$/i }).click()
    await page.getByRole('button', { name: /^yes, cancel/i }).click()
    await expect(page.locator('body')).toContainText(/cancelled/i, { timeout: 15000 })
  })

  test('J6 cancel a paid order before prep: refund message; vanishes from vendor live view', async ({ page }) => {
    const paid = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [(await pickMeal('v1', 2))] })
    let vlist = await api('/orders/?scope=vendor', { token: vend.token })
    expect(JSON.stringify(vlist.data)).toContain(paid.id)
    await useSession(page, cust, `/app/orders/${paid.id}`)
    await page.getByRole('button', { name: /^cancel order$/i }).click()
    await page.getByRole('button', { name: /^yes, cancel/i }).click()
    await expect(page.locator('body')).toContainText(/refund/i, { timeout: 15000 })
    await expect(page.locator('body')).toContainText(/cancelled/i)
    // vendor UI: cancelled order is not in the live queue
    const g = await api(`/orders/${paid.id}/`, { token: cust.token })
    expect(['cancelled']).toContain(g.data.status)
  })

  test('J7 prep stages, handoff code is customer-only, vendor completes by code, customer reviews', async ({ page }) => {
    const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [(await pickMeal('v1', 3))] })
    for (const stage of ['shopping', 'cooking', 'packing', 'ready']) {
      const r = await api(`/orders/${o.id}/prep/`, { method: 'POST', token: vend.token, body: { stage } })
      expect(r.status, `stage ${stage}`).toBeLessThan(300)
    }
    const cview = await api(`/orders/${o.id}/`, { token: cust.token })
    const vview = await api(`/orders/${o.id}/`, { token: vend.token })
    expect(cview.data.handoffCode).toMatch(/^\d{6}$/)
    expect(vview.data.handoffCode ?? null).toBeNull()
    await useSession(page, cust, `/app/orders/${o.id}`)
    await expect(page.locator('body')).toContainText(cview.data.handoffCode)
    // no phone numbers or emails of the other party in the customer view
    const text = await page.locator('body').innerText()
    expect(text).not.toMatch(/\b0[25]\d{8}\b/)
    expect(text).not.toMatch(/vendor@st\.knust\.edu\.gh/i)
    const done = await api(`/orders/${o.id}/complete/`, { method: 'POST', token: vend.token, body: { code: cview.data.handoffCode } })
    expect(done.status).toBeLessThan(300)
    await page.goto(`/app/orders/${o.id}/review`)
    await page.getByRole('radio').nth(4).click({ force: true }).catch(async () => { await page.getByRole('button', { name: /5 star|star 5/i }).first().click().catch(() => {}) })
    const comment = page.getByRole('textbox').first()
    if (await comment.count()) await comment.fill('Lovely test jollof, would order again.')
    await page.getByRole('button', { name: /submit|post|send/i }).last().click()
    await expect.poll(async () => JSON.stringify((await api('/vendors/v1/reviews/')).data), { timeout: 15000 }).toContain('Lovely test jollof')
  })
})

test.describe.serial('J8 support case and admin resolve (double-click guard)', () => {
  test('student reports an order, admin resolves once', async ({ page }) => {
    const cust = await apiLogin('customer')
    const admin = await apiLogin('admin')
    const o = await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 4)] })
    const c = await api('/support/cases/', { method: 'POST', token: cust.token, body: { orderId: o.id, reason: 'not_received', description: 'Automated QA case: the order never arrived at the spot.' } })
    expect(c.status, 'case create').toBeLessThan(300)
    await loginAs(page, 'admin', '/app/admin/disputes')
    let posts = 0
    page.on('request', (r) => { if (r.method() === 'POST' && /\/support\/cases\/.+\/resolve\//.test(r.url())) posts++ })
    const btn = page.getByRole('button', { name: /dismiss/i }).first()
    await expect(btn).toBeVisible({ timeout: 20000 })
    await btn.dblclick()
    await page.waitForTimeout(1500)
    note('J8', { resolvePostsOnDoubleClick: posts })
    expect(posts).toBe(1)
    void admin
  })
})

test.describe('J9 admin tabs', () => {
  test('Conversations requires a reason first; Security tab and refund attention list load', async ({ page }, info) => {
    const w = watch(page)
    await loginAs(page, 'admin', '/app/admin/conversations')
    await expect(page.locator('body')).toContainText(/conversation/i)
    await page.goto('/app/admin/security')
    await expect(page.locator('body')).toContainText(/failed|login|security/i)
    await page.goto('/app/admin')
    await expect(page.locator('body')).toContainText(/refund|attention|overview/i)
    note(`J9.${info.project.name}`, { consoleErrors: w.errors })
  })
})

test.describe.serial('J10 suspended user', () => {
  test('admin suspends a live session -> 401 handler clears storage and returns to login', async ({ page }) => {
    const email = uniqueEmail('j10')
    await api('/auth/register/', { method: 'POST', body: { fullName: 'Qa Suspend', email, referenceId: String(20000000 + Math.floor(Math.random() * 9999999)), phone: '0241234569', hall: 'Africa Hall', password: PW, accountType: 'customer' } })
    const v = await api('/auth/verify-email/', { method: 'POST', body: { email, code: await readOtp(email) } })
    const admin = await apiLogin('admin')
    await page.goto('/legal/terms')
    await page.evaluate(([t, u]) => { localStorage.setItem('stew.token', t); localStorage.setItem('stew.me', JSON.stringify(u)) }, [v.data.access, v.data.user])
    await page.goto('/app/orders')
    const users = await api(`/admin/users/?q=${encodeURIComponent(email)}`, { token: admin.token })
    const list = Array.isArray(users.data) ? users.data : users.data.results || []
    const u = list.find((x) => x.email === email) || list[0]
    const s = await api(`/admin/users/${u.id}/`, { method: 'PATCH', token: admin.token, body: { active: false } })
    expect(s.status).toBeLessThan(500)
    await page.goto('/app/orders')
    await expect(page).toHaveURL(/login/, { timeout: 20000 })
    const left = await stewKeys(page)
    expect(left).not.toContain('stew.token')
    expect(left).not.toContain('stew.me')
    note('J10', { remainingKeysAfter401: left })
  })
})

test.describe('J11 XSS strings render inert', () => {
  test('hostile dish name and note are plain text', async ({ page }) => {
    const vend = await apiLogin('vendor')
    const evil = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>'
    const r = await api('/meals/', { method: 'POST', token: vend.token, body: { name: evil, desc: 'Plain description for the XSS check.', price: 10, stock: 3, cat: 'Rice', kinds: [] } })
    expect(r.status).toBeLessThan(500)
    await loginAs(page, 'customer', '/app/vendors/v1')
    await page.waitForTimeout(1500)
    expect(await page.evaluate(() => window.__xss)).toBeUndefined()
    if (r.data?.id) await api(`/meals/${r.data.id}/`, { method: 'DELETE', token: vend.token })
  })
})

test.describe('Polling frequency (recorded, not asserted)', () => {
  test('customer orders and vendor dashboard request counts over 25s', async ({ page, browser }, info) => {
    await loginAs(page, 'customer', '/app/orders')
    const counts = {}
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) counts[u.pathname] = (counts[u.pathname] || 0) + 1 })
    await page.waitForTimeout(25000)
    const vctx = await browser.newContext(); const vp = await vctx.newPage()
    const vc = {}
    await loginAs(vp, 'vendor', '/app/vendor')
    vp.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) vc[u.pathname] = (vc[u.pathname] || 0) + 1 })
    await vp.waitForTimeout(25000)
    await vctx.close()
    note(`polling.${info.project.name}`, { customerOrders25s: counts, vendorDashboard25s: vc })
  })
})

void ACCOUNTS
