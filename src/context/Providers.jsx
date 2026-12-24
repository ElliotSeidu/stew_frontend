import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { read, write, uid } from '../lib/utils'
import { releasePushForSignOut } from '../lib/push'

const ThemeCtx = createContext()
const AuthCtx = createContext()
const CartCtx = createContext()
const FavCtx = createContext()
const ToastCtx = createContext()

export const useTheme = () => useContext(ThemeCtx)
export const useAuth = () => useContext(AuthCtx)
export const useCart = () => useContext(CartCtx)
export const useFavs = () => useContext(FavCtx)
export const useToast = () => useContext(ToastCtx)

function ThemeProvider({ children }) {
  const [mode, setMode] = useState(() => localStorage.getItem('stew.theme') || 'system')
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const d = mode === 'dark' || (mode === 'system' && mq.matches)
      document.documentElement.classList.toggle('dark', d)
      // Keep browser UI (form controls, scrollbars) in step with the chosen theme.
      document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', mode === 'system' ? 'light dark' : mode)
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', d ? '#12100c' : '#0E7490')
      setDark(d)
    }
    apply()
    localStorage.setItem('stew.theme', mode)
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [mode])
  return <ThemeCtx.Provider value={{ mode, setMode, dark }}>{children}</ThemeCtx.Provider>
}

function ToastProvider({ children }) {
  const [list, setList] = useState([])
  const boxRef = useRef(null)
  // A manual popover lives in the top layer, so toasts show above an open modal <dialog>.
  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof el.showPopover !== 'function') return
    try {
      if (el.matches(':popover-open')) el.hidePopover()
      el.showPopover() // stays open (empty and click-through) so the live region keeps announcing
    } catch { /* top-layer toasts are a progressive enhancement */ }
  }, [list])
  const toast = useCallback((msg, tone = 'ok') => {
    const id = uid()
    setList((l) => [...l, { id, msg, tone }])
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 5000)
  }, [])
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div ref={boxRef} popover="manual" role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] top-auto z-[60] m-0 flex h-auto w-auto flex-col items-center gap-2 overflow-visible border-0 bg-transparent px-4 py-0 md:bottom-6">
        {list.map((t) => (
          <div key={t.id} className={`max-w-md rounded-xl px-4 py-3 text-sm font-semibold shadow-lg ${t.tone === 'bad' ? 'bg-bad text-on-solid' : 'bg-ink text-canvas'}`}>
            <span className="sr-only">{t.tone === 'bad' ? 'Problem: ' : ''}</span>{t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// What is kept in localStorage between visits. The student reference ID and the payout MoMo number
// stay in memory only (they are re-fetched from /auth/me/ on load), so they are not left at rest in the browser.
// Kitchen photos are large, so they are not cached either.
function forStorage(u) {
  if (!u || typeof u !== 'object') return u
  // eslint-disable-next-line no-unused-vars
  const { referenceId, payout, kitchenPhotos, ...rest } = u
  return rest
}

function sanitizeCachedUser(u) {
  if (!u || typeof u !== 'object') return null
  // Never persist passwords or verification hashes in localStorage
  // eslint-disable-next-line no-unused-vars
  const { password, verification_code_hash, reset_code_hash, login_code_hash, ...safe } = u
  return {
    id: safe.id,
    email: safe.email,
    fullName: safe.fullName,
    role: safe.role,
    accountType: safe.accountType,
    isVendor: safe.isVendor,
    isAdmin: safe.isAdmin,
    verified: safe.verified,
    area: safe.area ?? safe.hall,
    hall: safe.hall ?? safe.area,
    phone: safe.phone,
    referenceId: safe.referenceId,
    kitchenName: safe.kitchenName,
    sells: safe.sells,
    bio: safe.bio,
    prep: safe.prep,
    payout: safe.payout,
    logo: safe.logo,
    vendorId: safe.vendorId,
    kitchenOpen: safe.kitchenOpen,
    vendorActive: safe.vendorActive,
    cutoffDays: safe.cutoffDays,
    cutoffTime: safe.cutoffTime,
    kitchenPhotos: safe.kitchenPhotos,
  }
}

function AuthProvider({ children }) {
  const [user, setUser] = useState(() => read('stew.me'))
  const toast = useToast()
  const handling401Ref = useRef(false)
  useEffect(() => {
    const tokenAtStart = localStorage.getItem('stew.token')
    if (tokenAtStart) {
      api.me().then((u) => {
        // A slow answer for a session that has since been replaced (another sign-in) must not overwrite it.
        if (localStorage.getItem('stew.token') !== tokenAtStart) return
        const clean = sanitizeCachedUser(u)
        setUser(clean)
        write('stew.me', forStorage(clean))
      }).catch(() => {})
    }
  }, [])
  useEffect(() => {
    const onUnauthorized = () => {
      if (!localStorage.getItem('stew.token') || handling401Ref.current) return
      handling401Ref.current = true
      let hadTray = false
      try { hadTray = (JSON.parse(localStorage.getItem('stew.cart') || '{}')?.lines || []).length > 0 } catch { hadTray = false }
      releasePushForSignOut(null) // token is already rejected; at least stop this browser's subscription
      Object.keys(localStorage).filter((k) => k.startsWith('stew.')).forEach((k) => localStorage.removeItem(k))
      setUser(null)
      toast(`Session expired or account suspended. Please log in again.${hadTray ? ' Your tray was cleared.' : ''}`, 'bad')
      setTimeout(() => { handling401Ref.current = false }, 1500)
    }
    window.addEventListener('stew:unauthorized', onUnauthorized)
    return () => window.removeEventListener('stew:unauthorized', onUnauthorized)
  }, [toast])
  const start = (r) => {
    handling401Ref.current = false
    localStorage.setItem('stew.token', r.access)
    const cached = sanitizeCachedUser(r.user)
    write('stew.me', forStorage(cached))
    setUser(cached)
    return cached
  }
  const value = useMemo(() => ({
    user,
    register: api.register,
    verify: async (c) => {
      const r = await api.verify(c)
      return r?.access && r?.user ? start(r) : r
    },
    resend: api.resend,
    login: async (c) => start(await api.login(c)),
    loginWithCode: async (c) => start(await api.loginWithCode(c)),
    updateUser: (u) => {
      const clean = sanitizeCachedUser(u)
      write('stew.me', forStorage(clean))
      setUser(clean)
      return clean
    },
    // A vendor account can also order food, and a customer can apply to start selling.
    // These flags are what the route guard and the Account screen read.
    isVendor: !!(user?.isVendor || user?.role === 'vendor'),
    isAdmin: Boolean(user?.isAdmin),
    becomeVendor: () => {
      const u = sanitizeCachedUser({ ...read('stew.me'), isVendor: true, role: 'vendor' })
      write('stew.me', forStorage(u))
      setUser(u)
      return u
    },
    saveProfile: async (patch) => {
      const u = sanitizeCachedUser(await api.updateMe(patch))
      write('stew.me', forStorage(u))
      setUser(u)
      return u
    },
    logout: () => {
      // Revoke the server JWT before clearing local storage so the Bearer header is sent
      const tok = localStorage.getItem('stew.token')
      releasePushForSignOut(tok)
      api.logout().catch(() => {})
      // Clear all STEW-prefixed storage keys to prevent stale data leakage
      Object.keys(localStorage).filter((k) => k.startsWith('stew.')).forEach((k) => localStorage.removeItem(k))
      setUser(null)
    },
    deleteAccount: async () => {
      await api.deleteAccount()
      releasePushForSignOut(null)
      Object.keys(localStorage).filter((k) => k.startsWith('stew.')).forEach((k) => localStorage.removeItem(k))
      setUser(null)
    },
  }), [user])
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

const EMPTY = { vendorId: null, lines: [] }
function CartProvider({ children }) {
  const [cart, setCart] = useState(() => {
    const c = read('stew.cart', EMPTY)
    return c && Array.isArray(c.lines) && c.lines.every((l) => l && l.meal && typeof l.qty === 'number') ? c : EMPTY
  })
  const uidNow = useContext(AuthCtx)?.user?.id ?? null
  const lastUid = useRef(uidNow)
  useEffect(() => {
    // A different account (or nobody) is now signed in: do not carry the previous person's tray over.
    if (lastUid.current && lastUid.current !== uidNow) setCart(EMPTY)
    lastUid.current = uidNow
  }, [uidNow])
  useEffect(() => {
    // Do not re-create the key after logout wiped storage just to store an empty tray.
    if (!cart.lines.length && localStorage.getItem('stew.cart') === null) return
    write('stew.cart', cart)
  }, [cart])
  const value = useMemo(() => ({
    cart,
    count: cart.lines.reduce((s, l) => s + l.qty, 0),
    subtotal: cart.lines.reduce((s, l) => s + l.qty * Math.round(Number(l.meal.price) * 100), 0) / 100,
    vendorName: cart.lines[0]?.meal.vendorName,
    add: (meal, qty = 1, note = '') => {
      if (cart.vendorId && cart.vendorId !== meal.vendorId) return 'conflict'
      const cap = typeof meal.left === 'number' ? meal.left : Infinity
      if (cap <= 0) return 'sold_out'
      setCart((c) => {
        const ex = c.lines.find((l) => l.meal.id === meal.id)
        const target = ex ? Math.min(cap, ex.qty + qty) : Math.min(cap, qty)
        const lines = ex
          ? c.lines.map((l) => (l.meal.id === meal.id ? { ...l, qty: target, note: note || l.note } : l))
          : [...c.lines, { meal, qty: target, note }]
        return { vendorId: meal.vendorId, lines }
      })
      return 'ok'
    },
    replace: (meal, qty = 1, note = '') => {
      const cap = typeof meal.left === 'number' ? meal.left : Infinity
      const target = Math.min(cap, qty)
      setCart({ vendorId: meal.vendorId, lines: [{ meal, qty: target, note }] })
    },
    load: (lines) => setCart(lines.length ? { vendorId: lines[0].meal.vendorId, lines } : EMPTY),
    setQty: (id, qty) => setCart((c) => {
      const lines = c.lines.map((l) => {
        if (l.meal.id !== id) return l
        const cap = typeof l.meal.left === 'number' ? l.meal.left : Infinity
        return { ...l, qty: Math.min(cap, qty) }
      }).filter((l) => l.qty > 0)
      return { vendorId: lines.length ? c.vendorId : null, lines }
    }),
    setNote: (id, note) => setCart((c) => ({ ...c, lines: c.lines.map((l) => (l.meal.id === id ? { ...l, note } : l)) })),
    clear: () => setCart(EMPTY),
    // Bring tray lines in line with the server: current price and portions left. Quantities are clamped
    // to what is left and sold-out lines are dropped. Returns what changed so the page can say so.
    refresh: (fresh) => {
      const byId = new Map(fresh.map((m) => [m.id, m]))
      const changes = { price: [], removed: [], clamped: [] }
      const lines = []
      for (const l of cart.lines) {
        const m = byId.get(l.meal.id)
        // A truncated list may simply not contain this dish: keep the line rather than guess it is gone.
        if (!m && fresh._pagination?.truncated) { lines.push(l); continue }
        const left = m && typeof m.left === 'number' ? m.left : Infinity
        if (!m || m.on === false || left <= 0) { changes.removed.push(l.meal.name); continue }
        if (Number(m.price) !== Number(l.meal.price)) changes.price.push(l.meal.name)
        const qty = Math.min(l.qty, left)
        if (qty < l.qty) changes.clamped.push(l.meal.name)
        lines.push({ ...l, qty, meal: { ...l.meal, price: m.price, left: m.left, name: m.name } })
      }
      if (changes.price.length || changes.removed.length || changes.clamped.length || lines.some((l, i) => l.meal.left !== cart.lines[i]?.meal.left)) {
        setCart(lines.length ? { vendorId: cart.vendorId, lines } : EMPTY)
      }
      return changes
    },
  }), [cart])
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>
}

function FavProvider({ children }) {
  const [favs, setFavs] = useState(() => { const f = read('stew.favs', []); return Array.isArray(f) ? f : [] })
  const uidNow = useContext(AuthCtx)?.user?.id ?? null
  const lastUid = useRef(uidNow)
  useEffect(() => {
    if (lastUid.current && lastUid.current !== uidNow) setFavs([])
    lastUid.current = uidNow
  }, [uidNow])
  useEffect(() => {
    if (!favs.length && localStorage.getItem('stew.favs') === null) return
    write('stew.favs', favs)
  }, [favs])
  const value = useMemo(() => ({
    favs,
    isFav: (k) => favs.includes(k),
    toggle: (k) => setFavs((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k])),
  }), [favs])
  return <FavCtx.Provider value={value}>{children}</FavCtx.Provider>
}

export function Providers({ children }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <FavProvider>{children}</FavProvider>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  )
}
