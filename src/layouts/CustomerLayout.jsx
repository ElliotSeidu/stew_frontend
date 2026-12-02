import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Compass, Download, Heart, House, MapPin, ReceiptText, ShoppingBag, Store, User, WifiOff } from 'lucide-react'
import { Button, Logo, ThemeToggle } from '../components/ui'
import { useAuth, useCart } from '../context/Providers'
import { useInstall, useOnline, useScrollTop } from '../lib/hooks'
import { cx, money } from '../lib/utils'

const tabs = [
  { to: '/app', label: 'Home', icon: House, end: true },
  { to: '/app/discover', label: 'Discover', icon: Compass },
  { to: '/app/orders', label: 'Orders', icon: ReceiptText },
  { to: '/app/favorites', label: 'Favorites', icon: Heart },
  { to: '/app/account', label: 'Account', icon: User },
]

export default function CustomerLayout() {
  const { count, subtotal } = useCart()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const online = useOnline()
  const { canInstall, install } = useInstall()
  useScrollTop()
  const hideBar = /\/(cart|checkout)/.test(pathname)

  return (
    <div className="min-h-dvh bg-canvas">
      {/* Top Header - Consistent on large screens, app-bar on small screens */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <Link to="/app" aria-label="STEW home"><Logo /></Link>
          <nav className="ml-6 hidden gap-1.5 md:flex" aria-label="Main">
            {tabs.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.end}
                className={({ isActive }) =>
                  cx(
                    'rounded-full px-4 py-2 text-sm font-bold transition-all',
                    isActive ? 'bg-brand text-on-brand' : 'text-ink-2 hover:bg-sunken hover:text-ink'
                  )
                }
              >
                {t.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-sunken px-3.5 py-1.5 text-xs font-bold text-ink-2 sm:inline-flex border border-line/60">
              <MapPin className="h-3.5 w-3.5 text-brand-strong" />
              {user?.area || user?.hall || 'Select Hall'}
            </span>
            {user?.accountType === 'both' && (
              <Link to="/app/vendor" className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3.5 py-1.5 text-xs font-bold text-brand-strong hover:brightness-95 shadow-xs">
                <Store className="h-3.5 w-3.5" /><span className="hidden sm:inline">Kitchen</span> dashboard
              </Link>
            )}
            {canInstall && (
              <Button size="sm" variant="outline" onClick={install} className="hidden sm:inline-flex items-center gap-1.5">
                <Download className="h-3.5 w-3.5" />Install
              </Button>
            )}
            <ThemeToggle />
            <Link
              to="/app/cart"
              aria-label={`Tray, ${count} items`}
              className="relative grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-ink hover:bg-sunken transition active:scale-95"
            >
              <ShoppingBag className="h-4 w-4" />
              {count > 0 && (
                <span className="num absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-black text-on-accent">
                  {count}
                </span>
              )}
            </Link>
          </div>
        </div>
        {!online && (
          <div className="flex items-center justify-center gap-2 bg-warn-soft px-4 py-2 text-xs font-semibold text-warn">
            <WifiOff className="h-3.5 w-3.5" />You're offline. Some things may not load.
          </div>
        )}
      </header>

      {/* Main content */}
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-40 pt-5 outline-none md:pb-16"><Outlet /></main>

      {/* Tray summary sits just above the bottom navigation */}
      {count > 0 && !hideBar && (
        <Link
          to="/app/cart"
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex min-h-12 max-w-md items-center justify-between rounded-full bg-accent px-5 py-3 text-sm font-extrabold text-on-accent shadow-lg transition active:scale-[0.98] md:inset-x-auto md:bottom-6 md:right-6 md:mx-0 md:w-80"
        >
          <span className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>{count} in tray</span>
          </span>
          <span className="num">View tray · {money(subtotal)}</span>
        </Link>
      )}

      {/* Bottom navigation (phones). Icon + label so first-time users never guess. */}
      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="mx-auto flex max-w-md items-stretch justify-around">
          {tabs.map((t) => (
            <li key={t.to} className="flex-1">
              <NavLink
                to={t.to}
                end={t.end}
                aria-label={t.label}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-bold transition-colors',
                    isActive ? 'text-brand-strong' : 'text-ink-3 hover:text-ink'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cx('grid h-7 w-12 place-items-center rounded-full transition-colors', isActive && 'bg-brand-soft')}>
                      <t.icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>{t.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
