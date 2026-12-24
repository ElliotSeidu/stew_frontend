import { VENDORS, MEALS } from './mockData'
import { CAMPUS, CANCEL_WINDOW, feeFor, totalFor, PAYSTACK_PUBLIC_KEY } from '../config'
import { read, write, uid } from './utils'

const rawBase = (import.meta.env.VITE_API_URL || '').trim()
const BASE = rawBase.replace(/\/+$/, '')
export const MOCK = !import.meta.env.PROD && (import.meta.env.VITE_USE_MOCK === 'true' || !BASE)
// Safety guard: catch misconfigured production builds early
if (import.meta.env.PROD && !BASE) {
  console.error('[STEW] CRITICAL: VITE_API_URL is not set in a production build. Refusing to fall back to mock data.')
}
if (MOCK) {
  console.warn('[STEW] Running in MOCK mode (localStorage stub) — no live backend requests will be sent. Set VITE_API_URL to connect to the Django API.')
}
if (typeof window !== 'undefined' && import.meta.env.PROD && window.location.protocol === 'https:' && BASE.startsWith('http://')) {
  console.warn('[STEW] Mixed content warning: HTTPS frontend is calling an insecure HTTP API URL. Configure VITE_API_URL with HTTPS.')
}
const wait = (ms = 350) => new Promise((r) => setTimeout(r, ms))

let serverClockOffsetMs = 0
export const getServerNowMs = () => Date.now() + serverClockOffsetMs

function firstErrorText(errors) {
  if (!errors || typeof errors !== 'object') return ''
  for (const v of Object.values(errors)) {
    const t = Array.isArray(v) ? v.find((x) => typeof x === 'string') : v
    if (typeof t === 'string' && t) return t
  }
  return ''
}

async function http(path, { method = 'GET', body, timeoutMs = 15000, token: tokenOverride } = {}) {
  if (!BASE) {
    throw Object.assign(new Error('Service configuration error: VITE_API_URL is not set.'), { status: 503 })
  }
  const token = tokenOverride || localStorage.getItem('stew.token')
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
      signal: controller.signal,
    })
    const srvTime = res.headers.get('X-Server-Time')
    if (srvTime) {
      const parsed = Date.parse(srvTime)
      if (!Number.isNaN(parsed)) {
        serverClockOffsetMs = parsed - Date.now()
      }
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      if (res.status === 401 && token && typeof window !== 'undefined' && localStorage.getItem('stew.token') === token) {
        window.dispatchEvent(
          new CustomEvent('stew:unauthorized', {
            detail: { message: data.detail || data.message || 'Your session has expired. Please log in again.' },
          })
        )
      }
      throw Object.assign(new Error(data.code === 'too_many_unpaid' && !(data.detail || data.message) ? 'You have unpaid orders already. Pay or cancel one first.' : data.detail || data.message || firstErrorText(data.errors) || 'Something went wrong'), { code: data.code, status: res.status, fields: data.errors, data })
    }
    const totalHdr = res.headers.get('X-Total-Count')
    if (Array.isArray(data) && totalHdr !== null) {
      Object.defineProperty(data, '_pagination', {
        value: {
          total: Number(totalHdr) || data.length,
          limit: Number(res.headers.get('X-Result-Limit')) || data.length,
          offset: Number(res.headers.get('X-Result-Offset')) || 0,
          truncated: res.headers.get('X-Truncated') === 'true',
        },
        enumerable: false,
        configurable: true,
      })
    }
    return data
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Request timed out. Please check your connection and try again.')
    if (err instanceof TypeError && /fetch|network|load failed/i.test(err.message)) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      throw Object.assign(new Error(offline ? 'You appear to be offline. Check your connection and try again.' : 'Could not reach STEW, check your connection and try again.'), { offline })
    }
    throw err
  } finally {
    clearTimeout(timeoutId)
  }
}
const post = (path, body, opts = {}) => http(path, { method: 'POST', body, ...opts })
const qsPage = (params, extra = {}) => {
  const q = new URLSearchParams()
  Object.entries(extra).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v))
  })
  if (params?.limit) q.set('limit', String(params.limit))
  if (params?.offset) q.set('offset', String(params.offset))
  const s = q.toString()
  return s ? `?${s}` : ''
}

const real = {
  register: (p) => post('/auth/register/', p, { timeoutMs: 60000 }),
  verify: (p) => post('/auth/verify-email/', p),
  resend: (p) => post('/auth/resend-code/', p, { timeoutMs: 60000 }),
  login: (p) => post('/auth/login/', p, { timeoutMs: 60000 }),
  forgot: (p) => post('/auth/forgot-password/', p, { timeoutMs: 60000 }),
  reset: (p) => post('/auth/reset-password/', p),
  requestLoginCode: (p) => post('/auth/login-code/request/', p, { timeoutMs: 60000 }),
  loginWithCode: (p) => post('/auth/login-code/verify/', p),
  logout: () => post('/auth/logout/', {}),
  checkReference: (p) => post('/auth/check-reference/', p),
  me: () => http('/auth/me/'),
  updateMe: (p) => http('/auth/me/', { method: 'PATCH', body: p }),
  deleteAccount: () => http('/auth/delete-account/', { method: 'DELETE' }),
  vendors: (params) => http('/vendors/' + qsPage(params)),
  vendor: (id) => http(`/vendors/${encodeURIComponent(id)}/`),
  meals: (params) => http('/meals/' + qsPage(params)),
  myMeals: (params) => http('/meals/' + qsPage(params, { mine: 'true' })),
  createMeal: (p) => post('/meals/', p),
  updateMeal: (id, p) => http(`/meals/${encodeURIComponent(id)}/`, { method: 'PATCH', body: p }),
  deleteMeal: (id) => http(`/meals/${encodeURIComponent(id)}/`, { method: 'DELETE' }),
  createOrder: (p) => post('/orders/', p),
  orders: (params) => http('/orders/' + qsPage(params, params?.scope ? { scope: params.scope } : {})),
  order: (id) => http(`/orders/${id}/`),
  cancelOrder: (id) => post(`/orders/${id}/cancel/`),

  // --- payments (Paystack) -------------------------------------------------
  // Your backend must: create a Paystack transaction with the SECRET key, return the
  // access_code/reference, then verify with Paystack's /transaction/verify/:reference
  // webhook before marking the order paid. The browser only ever sees the public key.
  initPayment: (p) => post('/payments/initialize/', p),
  verifyPayment: (p) => post('/payments/verify/', p),
  // chef payout ledger: menu price gross, platform fee, net payable
  payouts: () => http('/payouts/'),
  // --- meetup agreement ----------------------------------------------------
  proposeMeetup: (id, p) => post(`/orders/${id}/meetup/propose/`, p),
  confirmMeetup: (id) => post(`/orders/${id}/meetup/confirm/`),
  declineMeetup: (id) => post(`/orders/${id}/meetup/decline/`),

  // Escrow: STEW holds the student's money until they confirm collection, then
  // releases it to the chef. Your back end implements the actual movement of funds.
  markCollected: (id) => post(`/orders/${id}/collected/`),
  nudgeCollection: (id) => post(`/orders/${id}/collection-nudge/`),

  // --- batch cooking progress + customer/chef messages ----------------------
  setPrepStage: (id, stage) => post(`/orders/${id}/prep/`, { stage }),
  sendMessage: (id, p) => post(`/orders/${id}/messages/`, p),

  // --- handoff: the fulfilment completion event (project.md §29.3, §30) ------
  orderPolicy: () => http('/orders/policy/'),
  completeByCode: (id, code) => post(`/orders/${id}/complete/`, { code }),

  // --- reviews: done by the back end, never by the browser -------------------
  reviews: (arg) => {
    const vendorId = typeof arg === 'object' ? arg?.vendorId : arg
    const includeHidden = typeof arg === 'object' && arg?.includeHidden
    const extra = includeHidden ? { includeHidden: 'true' } : {}
    return http(`/vendors/${encodeURIComponent(vendorId || '')}/reviews/${qsPage(typeof arg === 'object' ? arg : null, extra)}`)
  },
  moderationQueue: (params) => http('/admin/reviews/queue/' + qsPage(params)),
  moderateReview: (orderId, decision, reason) => post(`/admin/reviews/${orderId}/moderate/`, { decision, reason }),

  // --- vendor compliance evidence (FDA permit) ------------------------------
  saveCompliance: (p) => post('/vendor/compliance/', p),
  compliance: () => http('/vendor/compliance/'),
  allCompliance: (params) => http('/admin/compliance/' + qsPage(params)),

  // --- payout batches: aggregate settlements, not per-order transfers -------
  payoutBatches: (params) => http('/payouts/batches/' + qsPage(params)),
  createPayoutBatch: (expectedTotal) => post('/payouts/batches/', typeof expectedTotal === 'number' ? { expectedTotal } : {}),
  payoutPreview: () => http('/admin/payouts/preview/'),

  createCase: (p) => post('/support/cases/', p),
  cases: (params) => http('/support/cases/' + qsPage(params)),
  resolveCase: (code, action) => post(`/support/cases/${encodeURIComponent(code)}/resolve/`, { action }),
  adminVendors: (params) => http('/admin/vendors/' + qsPage(params)),
  updateAdminVendor: (id, p) => http(`/admin/vendors/${encodeURIComponent(id)}/`, { method: 'PATCH', body: p }),
  adminUsers: (params) => http('/admin/users/' + qsPage(params)),
  updateAdminUser: (id, p) => http(`/admin/users/${encodeURIComponent(id)}/`, { method: 'PATCH', body: p }),
  auditLogs: (params) => http('/admin/audit/' + qsPage(params)),
  adminConversations: (params = {}) => {
    const sp = new URLSearchParams()
    if (params.q) sp.set('q', params.q)
    if (params.limit != null) sp.set('limit', String(params.limit))
    if (params.offset != null) sp.set('offset', String(params.offset))
    const q = sp.toString()
    return http('/admin/conversations/' + (q ? `?${q}` : ''))
  },
  adminConversationMessages: (orderId, reason) =>
    http(`/admin/conversations/${encodeURIComponent(orderId)}/messages/?reason=${encodeURIComponent(reason)}`),
  adminFailedLogins: (params = {}) => {
    const sp = new URLSearchParams()
    if (params.email) sp.set('email', params.email)
    if (params.ip) sp.set('ip', params.ip)
    if (params.reason) sp.set('reason', params.reason)
    if (params.sinceHours != null) sp.set('sinceHours', String(params.sinceHours))
    if (params.limit != null) sp.set('limit', String(params.limit))
    if (params.offset != null) sp.set('offset', String(params.offset))
    const q = sp.toString()
    return http('/admin/security/failed-logins/' + (q ? `?${q}` : ''))
  },
  adminRefundsAttention: () => http('/admin/refunds/attention/'),
  createReview: (p) => post('/reviews/', p),
  applyVendor: (p) => post('/vendor/apply/', p),
  markVendor: () => post('/vendor/activate/'),
  pushConfig: () => http('/notifications/config/'),
  dishAlert: (method = 'GET') => http('/notifications/dish-alert/', { method }),
  mealWaitlist: (id, method = 'GET') => http(`/meals/${encodeURIComponent(id)}/waitlist/`, { method }),
  standingOrders: () => http('/standing-orders/'),
  createStandingOrder: (orderId) => post('/standing-orders/', { orderId }),
  deleteStandingOrder: (id) => http(`/standing-orders/${encodeURIComponent(id)}/`, { method: 'DELETE' }),
  myReferrals: () => http('/referrals/me/'),
  adminReferrals: () => http('/admin/referrals/'),
  adminMetrics: () => http('/admin/metrics/'),
  subscribePush: (p) => post('/notifications/subscribe/', p),
  unsubscribePush: (p, token) => post('/notifications/unsubscribe/', p, token ? { token } : {}),
  // anonymous analytics: no auth header, no cookies
  track: (p) => fetch(BASE + '/analytics/events/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), keepalive: true, credentials: 'omit' }),
}

// ---------- MOCK (runs when VITE_API_URL is empty). Never ship passwords in localStorage in production. ----------
// Batch cooking means the order's state is whatever the chef's last progress tap said.
// Nothing is inferred from elapsed time: a pot of soup takes a week, not 45 seconds.
const ACTIVE_STAGES = ['accepted', 'shopping', 'cooking', 'packing']
const withStatus = (o) => {
  if (o.cancelledAt) return { ...o, status: 'cancelled' }
  const stage = o.prepStage || 'accepted'
  if (stage === 'collected') return { ...o, status: 'delivered' }
  return { ...o, status: ACTIVE_STAGES.includes(stage) ? 'preparing' : 'ready' }}
const withMeetup = (o) => ({ ...o, meetup: o.meetup || null })
const withBatch = (o) => ({ ...o, prepStage: o.prepStage || 'accepted', messages: o.messages || [] })
const full = (o) => withBatch(withMeetup(withStatus(o)))
const roleFor = (e) => ((e.startsWith('vendor') || e.startsWith('both')) ? 'vendor' : 'customer')
const accountFor = (email) => {
  const u = read('stew.users', []).find((x) => x.email === email)
  if (u) return { isVendor: Boolean(u.isVendor || u.role === 'vendor'), isAdmin: Boolean(u.isAdmin), ...u }
  if (/^(demo|vendor|both)@/.test(email)) {
    const role = roleFor(email)
    const isBoth = email.startsWith('both')
    const accountType = isBoth ? 'both' : role
    return {
      id: email, fullName: email.split('@')[0], email, role,
      accountType,
      isVendor: role === 'vendor', isAdmin: false,
      kitchenName: role === 'vendor' ? "Auntie Ama's Soup Pot" : undefined,
      area: CAMPUS.areas[0], phone: '0240000000', referenceId: '20000000',
    }
  }
  throw new Error('No account found for this email')
}
const session = (u) => {
  // eslint-disable-next-line no-unused-vars
  const { password, ...user } = u
  return { access: 'mock-token', user }
}
const unverified = () => Object.assign(new Error('Please verify your email first'), { code: 'unverified' })
const SAMPLE_ORDERS = []

const SAMPLE_REVIEWS = []

const getOrders = () => {
  const saved = read('stew.orders', null)
  if (saved === null) {
    write('stew.orders', SAMPLE_ORDERS)
    return SAMPLE_ORDERS
  }
  return saved
}

const getReviews = () => {
  const saved = read('stew.reviews', null)
  if (saved === null) {
    write('stew.reviews', SAMPLE_REVIEWS)
    return SAMPLE_REVIEWS
  }
  return saved
}

const patch = (id, next) => {
  const all = getOrders()
  const o = all.find((x) => x.id === id)
  if (!o) throw new Error('Order not found')
  const merged = { ...o, ...next }
  write('stew.orders', all.map((x) => (x.id === id ? merged : x)))
  return merged
}

// ---------------------------------------------------------------------------
// Audit log
//
// project.md §42 and §21.8 require every privileged and financial action to leave an
// append-only trail. In mock mode it is a capped array in localStorage; on a real back
// end this is an append-only table with a database rule preventing updates or deletes.
// ---------------------------------------------------------------------------
const AUDIT_KEY = 'stew.audit'
export const audit = (actor, action, entityType, entityId, extra = {}) => {
  try {
    const log = read(AUDIT_KEY, [])
    const entry = {
      id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actor: actor || 'system',
      action,
      entityType,
      entityId,
      at: Date.now(),
      ...extra,
    }
    write(AUDIT_KEY, [entry, ...log].slice(0, 500))
    return entry
  } catch {
    return null
  }
}
export const auditLog = () => read(AUDIT_KEY, [])

// A short code the student shows and the chef enters to prove the handover happened.
// project.md §36 says not to store a plaintext code where a hash will do; a real back end
// should store a hash and compare against it. This is a mock.
const handoffCode = () => String(Math.floor(100000 + Math.random() * 900000))

const mock = {
  async register(p) {
    await wait()
    const users = read('stew.users', [])
    if (users.some((u) => u.email === p.email)) throw Object.assign(new Error('An account with this email already exists'), { fields: { email: 'An account with this email already exists' } })
    // accountType is chosen on the signup form: 'customer', 'vendor', or 'both'
    const wantsVendor = p.accountType === 'vendor' || p.accountType === 'both'
    const kitchen = (p.kitchenName || '').trim()
    write('stew.users', [...users, {
      ...p,
      id: uid(),
      role: wantsVendor ? 'vendor' : 'customer',
      accountType: p.accountType,
      isVendor: wantsVendor,
      isAdmin: false,
      kitchenName: kitchen || undefined,
      sells: p.sells || undefined,
      verified: false,
    }])
    return { email: p.email }
  },
  async verify({ email, code }) {
    await wait()
    if (code !== '123456') throw new Error('Invalid or expired code')
    write('stew.users', read('stew.users', []).map((u) => (u.email === email ? { ...u, verified: true } : u)))
    return { ok: true }
  },
  async resend() { await wait(); return { ok: true } },
  async checkReference({ referenceId }) {
    await wait(250)
    if (referenceId === '00000000') throw Object.assign(new Error('We could not find this reference ID in the KNUST student list'), { status: 404 })
    return { ok: true }
  },
  async login({ email, password }) {
    await wait()
    const u = accountFor(email.toLowerCase())
    if (u.password !== undefined && u.password !== password) throw new Error('Incorrect email or password')
    if (u.verified === false) throw unverified()
    return session(u)
  },
  async requestLoginCode() { await wait(); return { ok: true } },
  async loginWithCode({ email, code }) {
    await wait()
    if (code !== '123456') throw new Error('Invalid or expired code')
    const u = accountFor(email.toLowerCase())
    if (u.verified === false) throw unverified()
    return session(u)
  },
  async logout() { return { ok: true } },
  async forgot() { await wait(); return { ok: true } }, // never reveal whether an account exists
  async reset({ email, code, password }) {
    await wait()
    if (code !== '123456') throw new Error('Invalid or expired code')
    write('stew.users', read('stew.users', []).map((u) => (u.email === email.toLowerCase() ? { ...u, password } : u)))
    return { ok: true }
  },
  async me() {
    const u = read('stew.me')
    if (!u) throw new Error('Unauthorized')
    return u
  },
  async updateMe(p) {
    await wait(300)
    const u = read('stew.me')
    if (!u) throw new Error('Unauthorized')
    const next = { ...u, ...p, area: p.area ?? p.hall ?? u.area }
    write('stew.me', next)
    write('stew.users', read('stew.users', []).map((x) => (x.email === u.email ? { ...x, ...p } : x)))
    return next
  },
  async vendors() { await wait(250); return VENDORS },
  async vendor(id) {
    await wait(200)
    const v = VENDORS.find((x) => x.id === id)
    if (!v) throw new Error('Kitchen not found')
    return v
  },
  async meals() { await wait(300); return MEALS },

  async createOrder(p) {
    await wait(600)
    const subtotal = Number(p.subtotal) || 0
    const fee = feeFor(subtotal)
    const o = {
      ...p,
      id: 'STW-' + Math.floor(1000 + Math.random() * 9000),
      createdAt: Date.now(),
      subtotal,
      fee,
      total: totalFor(subtotal),
      // The student presents this code at handover; the chef enters it to complete the order.
      // That is the fulfilment completion event required by the spec (§37 invariant 2).
      handoffCode: handoffCode(),
      // money moves in the app: the chef is never handed cash at the meetup
      payment: { status: 'pending', provider: 'paystack', reference: null, paidAt: null },
      meetup: null,
      // batch cooking: the chef taps through these so the student can follow progress
      prepStage: 'accepted',
      prepAt: { accepted: Date.now() },
      messages: [],
    }
    write('stew.orders', [o, ...getOrders()])
    audit(p.email || 'customer', 'order_created', 'order', o.id, { after: { total: o.total, vendor: o.vendorName } })
    return full(o)
  },
  async orders() { await wait(250); return getOrders().map(full) },
  async order(id) {
    await wait(150)
    const o = getOrders().find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    return full(o)
  },
  async cancelOrder(id) {
    await wait(300)
    const all = getOrders()
    const o = all.find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    // Cancellable only before the chef starts cooking, and only for a short window.
    if (o.prepStage && o.prepStage !== 'accepted') throw new Error('The kitchen has already started on this order')
    if (Date.now() - o.createdAt > CANCEL_WINDOW * 1000) throw new Error('This order can no longer be cancelled')
    const wasPaid = o.payment?.status === 'paid' || o.payment?.status === 'released'
    const next = {
      ...o,
      cancelledAt: Date.now(),
      // Money we are still holding can go straight back; money already released to the
      // chef has to be clawed back, so it becomes a refund we have to action.
      payment: { ...(o.payment || {}), status: wasPaid && o.settlement?.status === 'released' ? 'refund_pending' : wasPaid ? 'refunded' : 'cancelled', refundedAt: wasPaid && o.settlement?.status !== 'released' ? Date.now() : undefined },
    }
    write('stew.orders', all.map((x) => (x.id === id ? next : x)))
    audit('system', 'order_cancelled', 'order', id, { after: { status: 'cancelled' } })
    return full(next)
  },

  // Paystack: the browser opens the popup with the PUBLIC key; the backend creates and
  // verifies the transaction with the SECRET key. In mock mode we simulate the round trip
  // so the whole flow is testable without keys. Nothing here is a real charge.
  async initPayment({ orderId }) {
    await wait(500)
    const o = getOrders().find((x) => x.id === orderId)
    if (!o) throw new Error('Order not found')
    if ((o.payment?.status) === 'paid') throw new Error('This order is already paid')
    const reference = 'PSK-' + Math.random().toString(36).slice(2, 10).toUpperCase()
    patch(orderId, { payment: { ...(o.payment || {}), status: 'pending', provider: 'paystack', reference, publicKey: PAYSTACK_PUBLIC_KEY, amount: Math.round((Number(o.total) || 0) * 100), currency: 'GHS', email: o.email } })
    return { reference, amount: Math.round((Number(o.total) || 0) * 100), currency: 'GHS', publicKey: PAYSTACK_PUBLIC_KEY, mock: true }
  },
  async verifyPayment({ orderId, reference }) {
    await wait(700)
    const o = getOrders().find((x) => x.id === orderId)
    if (!o) throw new Error('Order not found')
    if (o.payment?.reference !== reference) throw new Error('That payment reference does not match this order')
    const next = patch(orderId, { payment: { ...(o.payment || {}), status: 'paid', paidAt: Date.now() } })
    return full(next)
  },
  async proposeMeetup(id, p) {
    await wait(400)
    const o = getOrders().find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    const next = patch(id, { meetup: { place: p.place, note: p.note || '', proposedBy: p.proposedBy, proposedAt: Date.now(), confirmedBy: [], agreed: false } })
    return full(next)
  },
  async confirmMeetup(id) {
    await wait(350)
    const o = getOrders().find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    if (!o.meetup?.place) throw new Error('Nobody has proposed a meeting point yet')
    const who = read('stew.me')?.role || 'student'
    const confirmedBy = Array.from(new Set([...(o.meetup.confirmedBy || []), who]))
    const both = confirmedBy.includes('student') && confirmedBy.includes('vendor')
    const next = patch(id, { meetup: { ...o.meetup, confirmedBy, agreed: both, agreedAt: both ? Date.now() : null } })
    return full(next)
  },
  async declineMeetup(id) {
    await wait(350)
    const next = patch(id, { meetup: null })
    return full(next)
  },

  // ---- escrow: STEW holds the money until the student confirms collection ------
  // The student confirming is what releases the chef's payout. Until then the money
  // is held, which is the whole point: nobody is paid for food that was never handed over.
  async markCollected(id) {
    await wait(600)
    const o = getOrders().find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    if (o.cancelledAt) throw new Error('This order was cancelled')
    if (o.payment?.status !== 'paid') throw new Error('This order was never paid for')
    if (o.collectedAt) return full(o)
    const now = Date.now()
    const next = patch(id, {
      collectedAt: now,
      // Marking collection is also the chef's last progress step.
      prepStage: 'collected',
      prepAt: { ...(o.prepAt || {}), collected: now },
      // Settlement is what actually moves the chef's money. In mock mode it is instant;
      // a real provider settles on its own schedule.
      settlement: { status: 'released', releasedAt: now, net: Number(o.subtotal) || 0 },
      payment: { ...(o.payment || {}), status: 'released', releasedAt: now },
    })
    audit('customer', 'collection_confirmed', 'order', id, { before: { payment: 'held' }, after: { payment: 'released' } })
    return full(next)
  },

  // The chef entering the student's handoff code is the authoritative completion event.
  async completeByCode(id, code) {
    await wait(500)
    const o = getOrders().find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    if (o.cancelledAt) throw new Error('This order was cancelled')
    if (o.payment?.status !== 'paid' && o.payment?.status !== 'released') throw new Error('This order was never paid for')
    if (!o.handoffCode) throw new Error('This order has no handoff code')
    if (String(code || '').trim() !== String(o.handoffCode)) throw new Error('That code does not match this order')
    if (o.collectedAt) return full(o)
    const now = Date.now()
    const next = patch(id, {
      collectedAt: now,
      collectedVia: 'handoff_code',
      prepStage: 'collected',
      prepAt: { ...(o.prepAt || {}), collected: now },
      settlement: { status: 'released', releasedAt: now, net: Number(o.subtotal) || 0 },
      payment: { ...(o.payment || {}), status: 'released', releasedAt: now },
    })
    audit('vendor', 'handoff_code_verified', 'order', id, { after: { collectedVia: 'handoff_code' } })
    return full(next)
  },
  // A chef asking us to chase a student who never confirmed.
  async nudgeCollection(id) {
    await wait(300)
    const o = getOrders().find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    const next = patch(id, { collectionNudgedAt: Date.now() })
    return full(next)
  },
  // What the chef is owed: held while cooking, released once collected.
  async payouts() {
    await wait(250)
    const mine = getOrders().filter((o) => !o.cancelledAt)
    const paidOrders = mine.filter((o) => o.payment?.status && o.payment.status !== 'pending')
    const sum = (list) => list.reduce((s, o) => s + (Number(o.subtotal) || 0), 0)
    const released = paidOrders.filter((o) => o.settlement?.status === 'released')
    const held = paidOrders.filter((o) => o.payment?.status === 'paid' && o.settlement?.status !== 'released')
    return {
      held: sum(held),
      released: sum(released),
      heldCount: held.length,
      releasedCount: released.length,
      collected: sum(paidOrders),
      fees: paidOrders.reduce((s, o) => s + (Number(o.fee) || 0), 0),
      note: 'STEW holds each payment until the student confirms collection, then releases it to you. You keep the full menu price; the 5% fee is added to the student\'s total.',
    }
  },

  // ---- batch cooking: the chef's progress taps -----------------------------
  async setPrepStage(id, stage) {
    await wait(300)
    const o = getOrders().find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    if (o.cancelledAt) throw new Error('This order was cancelled')
    const next = patch(id, { prepStage: stage, prepAt: { ...(o.prepAt || {}), [stage]: Date.now() } })
    return full(next)
  },

  // ---- messages between the student and the chef ---------------------------
  async sendMessage(id, { text, from }) {
    await wait(250)
    const o = getOrders().find((x) => x.id === id)
    if (!o) throw new Error('Order not found')
    const clean = String(text || '').trim().slice(0, 500)
    if (!clean) throw new Error('Type a message first')
    const messages = [...(o.messages || []), { from, text: clean, at: Date.now() }]
    const next = patch(id, { messages })
    return full(next)
  },

  async createCase(p) {
    await wait(500)
    const c = { ...p, code: 'CASE-' + Math.floor(1000 + Math.random() * 9000), createdAt: Date.now() }
    write('stew.cases', [c, ...read('stew.cases', [])])
    return c
  },
  async cases() { await wait(200); return read('stew.cases', []) },
  async applyVendor(p) { await wait(600); write('stew.vendorApp', p); return { status: 'pending' } },
  // Called once the student finishes the "become a vendor" application: from then on the
  // account can open the kitchen dashboard as well as ordering.
  async markVendor() {
    await wait(400)
    const u = read('stew.me')
    if (u) {
      const accountType = u.accountType === 'customer' ? 'both' : (u.accountType || 'vendor')
      const next = { ...u, isVendor: true, role: u.isAdmin ? u.role : 'vendor', accountType }
      write('stew.me', next)
      write('stew.users', read('stew.users', []).map((x) => (x.email === u.email ? { ...x, isVendor: true, role: next.role, accountType } : x)))
      return next
    }
    return { isVendor: true, role: 'vendor', accountType: 'vendor' }
  },
  async deleteAccount() {
    await wait(400)
    const u = read('stew.me')
    if (u?.isAdmin) {
      throw new Error('Admin accounts cannot be deleted.')
    }
    if (u) {
      write('stew.users', read('stew.users', []).filter((x) => x.email !== u.email))
      localStorage.removeItem('stew.me')
      localStorage.removeItem('stew.token')
      localStorage.removeItem('stew.cart')
    }
    return { ok: true }
  },
  async pushConfig() { return { enabled: true, publicKey: '' } },
  async mealWaitlist(id, method = 'GET') { const k = 'stew.wl.' + id; if (method === 'POST') write(k, 1); if (method === 'DELETE') localStorage.removeItem(k); return { waiting: !!read(k) } },
  async standingOrders() { return read('stew.standing', []) },
  async createStandingOrder(orderId) { const o = read('stew.orders', []).find((x) => x.id === orderId); if (!o) throw new Error('Order not found'); const so = { id: uid(), vendorId: o.vendorId, vendorName: o.vendorName, vendorOpen: true, weekday: new Date(o.pickupDay + 'T12:00').getDay() === 0 ? 6 : new Date(o.pickupDay + 'T12:00').getDay() - 1, pickupSlot: o.pickupSlot, active: true, lines: (o.lines || []).map((l) => ({ mealId: l.mealId, qty: l.qty, note: l.note || '', name: l.name, price: l.price, available: true })) }; so.weekdayName = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][so.weekday]; write('stew.standing', [so, ...read('stew.standing', [])]); return so },
  async deleteStandingOrder(id) { write('stew.standing', read('stew.standing', []).filter((s) => s.id !== id)); return { ok: true } },
  async myReferrals() { return { code: 'STEWDEMO1', joined: 0, verified: 0 } },
  async adminReferrals() { return [] },
  async adminMetrics() { return { weeks: [], last30: { orders: 0, cancelled: 0, cancellationRate: 0 }, customers: { buyers: 0, repeat: 0, repeatRate: 0 }, halls: [], topDishes: [], kitchens: { active: 0, open: 0, pending: 0 }, students: 0 } },
  async dishAlert(method = 'GET') { if (method === 'POST') write('stew.dishAlert', 1); if (method === 'DELETE') localStorage.removeItem('stew.dishAlert'); return { waiting: !!read('stew.dishAlert') } },
  async subscribePush(p) { await wait(200); write('stew.pushSub', p); return { ok: true } },
  async unsubscribePush() { await wait(200); localStorage.removeItem('stew.pushSub'); return { ok: true } },
  async orderPolicy() {
    return { customerCancelUntilPrepStarts: true, customerCancelWindowSeconds: 120, customerPaidCancelsPerDay: 5 }
  },

  // ---- reviews: only a completed order may be reviewed, and moderation gates display ----
  // project.md §21.4 (verified completed orders only) and ADM-005 (moderator hides or keeps).
  async createReview(p) {
    await wait(400)
    const order = getOrders().find((o) => o.id === p.orderId)
    if (!order) throw new Error('Order not found')
    if (!order.collectedAt && order.prepStage !== 'collected') throw new Error('You can only review an order you have collected')
    const existing = getReviews().find((r) => r.orderId === p.orderId)
    if (existing) throw new Error('You have already reviewed this order')
    const review = { ...p, vendorId: order.vendorId, createdAt: Date.now(), moderationStatus: 'pending' }
    write('stew.reviews', [review, ...getReviews()])
    audit('customer', 'review_submitted', 'review', p.orderId, { after: { rating: p.rating } })
    return review
  },
  async reviews({ vendorId, includeHidden } = {}) {
    await wait(200)
    const all = getReviews()
    // Public reads only see moderated-visible reviews.
    const mine = all.filter((r) => (vendorId ? r.vendorId === vendorId : true))
    return includeHidden ? mine : mine.filter((r) => (r.moderationStatus || 'pending') === 'visible')
  },
  async moderationQueue() {
    await wait(200)
    return getReviews().filter((r) => (r.moderationStatus || 'pending') === 'pending')
  },
  async moderateReview(orderId, decision, reason) {
    await wait(300)
    const all = getReviews()
    const r = all.find((x) => x.orderId === orderId)
    if (!r) throw new Error('Review not found')
    const next = { ...r, moderationStatus: decision, moderationReason: reason || '', moderatedAt: Date.now() }
    write('stew.reviews', all.map((x) => (x.orderId === orderId ? next : x)))
    audit('moderator', decision === 'visible' ? 'review_kept' : 'review_hidden', 'review', orderId, { after: { moderationStatus: decision } })
    return next
  },

  // ---- vendor compliance evidence (FDA food hygiene permit, project.md §14.6 / ADM-007) ----
  async saveCompliance(p) {
    await wait(400)
    const me = read('stew.me') || {}
    const record = { ...p, vendorId: me.email || 'me', updatedAt: Date.now() }
    write('stew.compliance', record)
    audit('vendor', 'compliance_submitted', 'vendor_compliance', record.vendorId, { after: { type: p.type, number: p.number } })
    return record
  },
  async compliance() { await wait(200); return read('stew.compliance', null) },
  async allCompliance() {
    await wait(200)
    const one = read('stew.compliance', null)
    return one ? [one] : []
  },
  async myMeals() { return read('stew.myMenu', []) },
  async createMeal(p) {
    const next = { id: uid(), ...p }
    write('stew.myMenu', [next, ...read('stew.myMenu', [])])
    return next
  },
  async updateMeal(id, p) {
    const list = read('stew.myMenu', []).map((x) => (x.id === id ? { ...x, ...p } : x))
    write('stew.myMenu', list)
    return list.find((x) => x.id === id)
  },
  async deleteMeal(id) {
    write('stew.myMenu', read('stew.myMenu', []).filter((x) => x.id !== id))
    return { ok: true }
  },
  async resolveCase(code) {
    write('stew.cases', read('stew.cases', []).filter((c) => c.code !== code))
    return { ok: true }
  },
  async adminVendors() { return read('stew.vendors', VENDORS) },
  async updateAdminVendor(id, p) {
    const list = read('stew.vendors', VENDORS).map((v) => (v.id === id ? { ...v, ...p } : v))
    write('stew.vendors', list)
    return list.find((v) => v.id === id)
  },
  async adminUsers() { return read('stew.users', []) },
  async updateAdminUser(id, p) {
    const list = read('stew.users', []).map((u) => (u.id === id ? { ...u, ...p } : u))
    write('stew.users', list)
    return list.find((u) => u.id === id)
  },
  async auditLogs() { return read(AUDIT_KEY, []) },
  async adminConversations() { return { results: [], count: 0, hasMore: false, nextOffset: null } },
  async adminConversationMessages(orderId, reason) { return { orderId, reason, messages: [] } },
  async adminFailedLogins() {
    return {
      summary: { total24h: 0, uniqueIps24h: 0, topTargetedEmails: [] },
      results: [],
      count: 0,
      hasMore: false,
      nextOffset: null,
    }
  },
  async adminRefundsAttention() { return { results: [], count: 0 } },

  // ---- payout batches: aggregate, do not transfer per order (project.md §16.5) ----
  async payoutPreview() { return { rows: [], total: 0 } },
  async payoutBatches() { await wait(150); return read('stew.payoutBatches', []) },
  async createPayoutBatch(_expectedTotal) {
    await wait(700)
    const orders = getOrders()
    const releasable = orders.filter((o) => o.settlement?.status === 'released' && !o.payoutBatchId && !o.cancelledAt)
    if (!releasable.length) throw new Error('Nothing to settle yet — no released orders waiting')
    const amount = releasable.reduce((s, o) => s + (Number(o.subtotal) || 0), 0)
    const batch = {
      id: 'PAY-' + Math.floor(1000 + Math.random() * 9000),
      amount,
      currency: 'GHS',
      status: 'paid',
      orderCount: releasable.length,
      periodStart: Math.min(...releasable.map((o) => o.collectedAt || o.createdAt)),
      periodEnd: Math.max(...releasable.map((o) => o.collectedAt || o.createdAt)),
      createdAt: Date.now(),
      paidAt: Date.now(),
      provider: 'paystack',
      providerReference: 'TRF-' + Math.random().toString(36).slice(2, 10).toUpperCase(),
    }
    write('stew.payoutBatches', [batch, ...read('stew.payoutBatches', [])])
    write('stew.orders', orders.map((o) => (releasable.some((r) => r.id === o.id) ? { ...o, payoutBatchId: batch.id } : o)))
    audit('finance', 'payout_batch_created', 'payout_batch', batch.id, { after: { amount, orders: releasable.length } })
    return batch
  },

  async track() {},
}
export const api = MOCK ? mock : real
