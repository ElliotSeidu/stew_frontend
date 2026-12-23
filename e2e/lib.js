// Shared helpers for STEW QA. Local backend + demo data only. No secrets are committed:
// credentials come from the gitignored .env.qa (see playwright.config.js).
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import AxeBuilder from '@axe-core/playwright'

// Load gitignored .env.qa when running outside Playwright (e.g. e2e/lighthouse.mjs).
if (fs.existsSync('.env.qa')) {
  for (const line of fs.readFileSync('.env.qa', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2]
  }
}

export const API = process.env.STEW_API_URL || 'http://localhost:8000/api'
export const OUT = process.env.STEW_SHOT_DIR || 'docs/redesign/before'

export const ACCOUNTS = {
  customer: { email: process.env.STEW_QA_CUSTOMER_EMAIL, pw: process.env.STEW_QA_CUSTOMER_PW },
  vendor: { email: process.env.STEW_QA_VENDOR_EMAIL, pw: process.env.STEW_QA_VENDOR_PW },
  both: { email: process.env.STEW_QA_BOTH_EMAIL, pw: process.env.STEW_QA_BOTH_PW },
  admin: { email: process.env.STEW_QA_ADMIN_EMAIL, pw: process.env.STEW_QA_ADMIN_PW },
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Direct API call (setup and assertions). Never logs bodies. */
export async function api(p, { method = 'GET', body, token } = {}) {
  const res = await fetch(API + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

export async function apiLogin(role) {
  const a = ACCOUNTS[role]
  let r = await api('/auth/login/', { method: 'POST', body: { email: a.email, password: a.pw } })
  if (r.status === 429) { clearRateLimits(); r = await api('/auth/login/', { method: 'POST', body: { email: a.email, password: a.pw } }) }
  if (r.status !== 200) throw new Error(`API login failed for ${role}: ${r.status}`)
  return { token: r.data.access, user: r.data.user }
}

/** Clear RateLimitBucket (and failed-login events) on the LOCAL sqlite DB. */
export function clearRateLimits() {
  const be = process.env.STEW_BACKEND_DIR
  // STEW_PYTHON lets isolated test stacks (backend copies without their own venv) reuse one interpreter.
  const py = process.env.STEW_PYTHON || path.join(be, 'venv', 'Scripts', 'python.exe')
  const code = 'from api.models import RateLimitBucket as R; print(R.objects.all().delete()[0])'
  const r = spawnSync(py, ['manage.py', 'shell', '-c', code], {
    cwd: be,
    encoding: 'utf8',
    env: {
      ...process.env,
      DEBUG: 'True', APP_ENV: 'development', PAYSTACK_ALLOW_MOCK: 'True',
      PAYSTACK_SECRET_KEY: '', PAYSTACK_PUBLIC_KEY: '', BREVO_API_KEY: '',
      EMAIL_BACKEND: 'django.core.mail.backends.console.EmailBackend',
    },
  })
  if (r.status !== 0) throw new Error('clearRateLimits failed: ' + (r.stderr || '').slice(0, 200))
}

/** Read the newest 6-digit code the local backend printed for this address. */
export async function readOtp(email, { timeout = 15000 } = {}) {
  const log = process.env.STEW_BACKEND_LOG
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const txt = fs.readFileSync(log, 'utf8')
    const re = new RegExp(`To:\\s+${email.replace(/[.+]/g, '\\$&')}\\s+Code:\\s+(\\d{6})`, 'gi')
    let m, last
    while ((m = re.exec(txt))) last = m[1]
    if (last) return last
    await sleep(300)
  }
  throw new Error('OTP not found in backend log for ' + redact(email))
}

export const redact = (s) =>
  String(s).replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, '<email>').replace(/\b\d{6}\b/g, '<otp>')

export const uniqueEmail = (tag) => `qa.${tag}.${Date.now().toString(36)}@st.knust.edu.gh`

/** Put a logged-in session into the page (token + cached user), then go to url. */
export async function loginAs(page, role, url = '/') {
  const { token, user } = await apiLogin(role)
  await page.goto('/legal/terms')
  await page.evaluate(([t, u]) => {
    localStorage.setItem('stew.token', t)
    localStorage.setItem('stew.me', JSON.stringify(u))
  }, [token, user])
  if (url) await page.goto(url)
  return { token, user }
}

export async function setTheme(page, mode) {
  await page.addInitScript((m) => localStorage.setItem('stew.theme', m), mode)
}

/** Collect console errors/warnings and failed/total requests for a page. */
export function watch(page) {
  const w = { errors: [], warnings: [], csp: [], requests: 0, failed: [], byPath: {} }
  page.on('console', (m) => {
    const t = redact(m.text())
    if (/content security policy|violates the following/i.test(t)) w.csp.push(t.slice(0, 200))
    if (m.type() === 'error') w.errors.push(t.slice(0, 240))
    else if (m.type() === 'warning') w.warnings.push(t.slice(0, 240))
  })
  page.on('pageerror', (e) => w.errors.push('pageerror: ' + redact(e.message).slice(0, 240)))
  page.on('request', (r) => {
    w.requests++
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/') || r.url().startsWith(API)) {
      const k = `${r.method()} ${u.pathname}`
      w.byPath[k] = (w.byPath[k] || 0) + 1
    }
  })
  page.on('requestfailed', (r) => w.failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`))
  page.on('response', (r) => {
    if (r.status() >= 400) w.failed.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)
  })
  return w
}

export function save(name, obj) {
  fs.mkdirSync(path.dirname(name), { recursive: true })
  fs.writeFileSync(name, JSON.stringify(obj, null, 2))
}

export async function shot(page, name, { full = true } = {}) {
  fs.mkdirSync(OUT, { recursive: true })
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full, animations: 'disabled' })
}

export async function axe(page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))
}

/** Create a paid order through the API (customer token) for vendor meal ids. Returns order. */
export async function createPaidOrder(customerToken, { vendorId, meals, pay = true }) {
  const lines = meals.map((m) => ({ mealId: m.id, name: m.name, price: m.price, qty: 1, note: '' }))
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const days = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  const body = {
    vendorId, vendorName: meals[0].vendorName, lines,
    area: 'Unity Hall (Conti)', contactNote: 'qa', phone: '0241234567',
    pickupDay: days, pickupSlot: 'afternoon', orderNote: '', subtotal,
    expectedTotal: Math.round(subtotal * 1.05 * 100) / 100,
  }
  const o = await api('/orders/', { method: 'POST', body, token: customerToken })
  if (o.status >= 300) throw new Error('createOrder failed ' + o.status + ' ' + JSON.stringify(o.data).slice(0, 160))
  if (!pay) return o.data
  const init = await api('/payments/initialize/', { method: 'POST', token: customerToken, body: { orderId: o.data.id, amount: Math.round(Number(o.data.total) * 100), currency: 'GHS' } })
  const v = await api('/payments/verify/', { method: 'POST', token: customerToken, body: { orderId: o.data.id, reference: init.data.reference } })
  if (v.status >= 300) throw new Error('verify failed ' + v.status)
  return v.data
}

export async function meals(vendorId) {
  const r = await api('/meals/')
  return r.data.filter((m) => m.vendorId === vendorId && m.on !== false)
}

/** Seed a localStorage tray with one meal. */
export const trayFor = (meal) => ({ vendorId: meal.vendorId, lines: [{ meal, qty: 1, note: '' }] })

export async function pickMeal(vendorId, i) {
  const l = await meals(vendorId)
  return l[i % l.length]
}

/** Local demo DB only: top the vendor's dishes back up so repeated runs never hit "0 left". */
export async function restock(role = 'vendor', stock = 60) {
  const v = await apiLogin(role)
  const mine = await api('/meals/?mine=true', { token: v.token })
  for (const m of Array.isArray(mine.data) ? mine.data : []) {
    await api(`/meals/${m.id}/`, { method: 'PATCH', token: v.token, body: { stock } })
  }
}

/** A brand-new verified customer (per-user daily caps such as paid cancellations then never leak between runs). */
export async function freshCustomer(tag = 'c') {
  const email = uniqueEmail(tag)
  const pw = 'QaPass1234x'
  let reg
  // the local sqlite file is occasionally "locked" under load; a short retry keeps the harness steady
  for (let i = 0; i < 4; i++) {
    reg = await api('/auth/register/', { method: 'POST', body: { fullName: 'Qa Customer', email, referenceId: String(20000000 + Math.floor(Math.random() * 9999999)), phone: '0241234570', hall: 'Africa Hall', password: pw, accountType: 'customer' } })
    if (reg.status < 500) break
    await sleep(1500)
  }
  if (reg.status >= 300) throw new Error('freshCustomer register failed ' + reg.status)
  const v = await api('/auth/verify-email/', { method: 'POST', body: { email, code: await readOtp(email) } })
  if (v.status !== 200) throw new Error('freshCustomer verify failed ' + v.status)
  return { token: v.data.access, user: v.data.user }
}

/** Put an existing {token,user} session into the page, then go to url. */
export async function useSession(page, s, url = '/') {
  await page.goto('/legal/terms')
  await page.evaluate(([t, u]) => { localStorage.setItem('stew.token', t); localStorage.setItem('stew.me', JSON.stringify(u)) }, [s.token, s.user])
  if (url) await page.goto(url)
}
