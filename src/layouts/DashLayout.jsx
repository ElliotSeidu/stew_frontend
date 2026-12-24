import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ChartColumn, ClipboardList, LayoutDashboard, LogOut, Settings, ShieldAlert, Store, UtensilsCrossed, Users,
  ReceiptText, MessageSquare, MessageSquareCheck, ShieldCheck, Wallet, FileText,
} from 'lucide-react'
import { Badge, Button, ConfirmDialog, KitchenLogo, Logo, ThemeToggle } from '../components/ui'
import { useAuth } from '../context/Providers'
import { useScrollTop } from '../lib/hooks'
import { cx } from '../lib/utils'

const LINKS = {
  vendor: [
    { to: '/app/vendor', label: 'Orders', icon: LayoutDashboard, end: true },
    { to: '/app/vendor/plan', label: 'Plan', icon: ClipboardList },
    { to: '/app/vendor/menu', label: 'Menu', icon: UtensilsCrossed },
    { to: '/app/vendor/kitchen', label: 'Kitchen', icon: Store },
    { to: '/app/vendor/earnings', label: 'Earnings', icon: ChartColumn },
    { to: '/app/vendor/settings', label: 'Settings', icon: Settings },
  ],
  admin: [
    { to: '/app/admin', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/app/admin/vendors', label: 'Vendors', icon: Store },
    { to: '/app/admin/orders', label: 'Orders', icon: ReceiptText },
    { to: '/app/admin/disputes', label: 'Disputes', icon: ShieldAlert },
    { to: '/app/admin/moderation', label: 'Reviews', icon: MessageSquareCheck },
    { to: '/app/admin/compliance', label: 'Compliance', icon: ShieldCheck },
    { to: '/app/admin/payouts', label: 'Payouts', icon: Wallet },
    { to: '/app/admin/audit', label: 'Audit Log', icon: FileText },
    { to: '/app/admin/conversations', label: 'Conversations', icon: MessageSquare },
    { to: '/app/admin/security', label: 'Security', icon: ShieldAlert },
    { to: '/app/admin/users', label: 'Users', icon: Users },
  ],
}

export default function DashLayout({ kind }) {
  const links = LINKS[kind]
  const { logout, user } = useAuth()
  const nav = useNavigate()
  const [askLogout, setAskLogout] = useState(false)
  useScrollTop()
  const { pathname } = useLocation()
  // Keep the active tab visible when the tab strip scrolls sideways.
  useEffect(() => {
    document.querySelectorAll('[data-navscroll] [aria-current="page"]').forEach((el) => {
      el.scrollIntoView?.({ inline: 'center', block: 'nearest' })
    })
  }, [pathname])
  const isVendor = kind === 'vendor'
  const kitchenName = user?.kitchenName || 'Your kitchen'

  const out = () => { setAskLogout(false); logout(); nav('/app/login') }

  return (
    <div className="min-h-dvh bg-canvas">
      {/* Top sticky navigation bar on larger screens, matching CustomerLayout */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur">
        {isVendor ? (
          /* Vendor Header: Logo & Nav links on the same row on larger screens */
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
            <Link to="/app/vendor" className="flex shrink-0 items-center gap-2.5">
              <KitchenLogo vendor={{ name: kitchenName, logo: user?.logo }} size="h-9 w-9" className="rounded-xl" />
              <span className="min-w-0">
                <span className="block max-w-[140px] truncate text-sm font-extrabold leading-tight sm:max-w-xs">{kitchenName}</span>
                <span className="block text-xs font-semibold text-brand-strong">Kitchen manager</span>
              </span>
            </Link>

            <nav data-navscroll className="ml-4 hidden min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar md:flex" aria-label="Kitchen navigation">
              {links.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  className={({ isActive }) =>
                    cx(
                      'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-all lg:px-4 lg:text-sm',
                      isActive ? 'bg-brand text-on-brand' : 'text-ink-2 hover:bg-sunken hover:text-ink'
                    )
                  }
                >
                  <l.icon className="h-4 w-4 shrink-0" />
                  <span>{l.label}</span>
                </NavLink>
              ))}
            </nav>

            <div className="ml-auto flex shrink-0 items-center gap-2">
              {user?.accountType === 'both' && (
                <Button to="/app" variant="outline" size="sm">
                  Order food
                </Button>
              )}
              <ThemeToggle />
            </div>
          </div>
        ) : (
          /* Admin Header: Logo row on top, and dedicated navigation bar BELOW the logo on larger screens */
          <div>
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-3 sm:px-4">
              <div className="flex shrink-0 items-center gap-2.5">
                <Link to="/app/admin" aria-label="STEW admin"><Logo /></Link>
                <Badge tone="brand" className="hidden min-[360px]:inline-flex">Admin Console</Badge>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <ThemeToggle />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAskLogout(true)}
                  className="text-ink-2 !px-3 sm:!px-4"
                  title="Log out"
                  aria-label="Log out"
                >
                  <span className="hidden sm:inline">Log out</span>
                  <LogOut className="h-4 w-4 sm:hidden" />
                </Button>
              </div>
            </div>

            {/* Admin navigation bar BELOW the STEW logo on larger screens */}
            <div className="hidden border-t border-line/60 bg-sunken/40 md:block">
              <div data-navscroll className="mx-auto flex max-w-6xl items-center gap-1.5 px-4 py-2 overflow-x-auto no-scrollbar" aria-label="Admin navigation">
                {links.map((l) => (
                  <NavLink
                    key={l.to}
                    to={l.to}
                    end={l.end}
                    className={({ isActive }) =>
                      cx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all lg:px-3.5 lg:text-sm',
                        isActive ? 'bg-brand text-on-brand' : 'text-ink-2 hover:bg-surface hover:text-ink'
                      )
                    }
                  >
                    <l.icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{l.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main content with clearance at bottom on mobile */}
      <main id="main" tabIndex={-1} className="outline-none mx-auto max-w-6xl px-4 pb-32 pt-5 md:pb-12 md:pt-6">
        <Outlet />
      </main>

      {/* Bottom navigation on phones: icon + label, scrolls sideways when there are many tabs */}
      <nav
        aria-label="Dashboard mobile navigation"
        data-navscroll
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="no-scrollbar mx-auto flex items-stretch overflow-x-auto">
          {links.map((l) => (
            <li key={l.to} className="min-w-[4.5rem] flex-1 shrink-0">
              <NavLink
                to={l.to}
                end={l.end}
                aria-label={l.label}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-14 flex-col items-center justify-center gap-0.5 px-2 text-[11px] font-bold transition-colors',
                    isActive ? 'text-brand-strong' : 'text-ink-3 hover:text-ink'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cx('grid h-7 w-12 place-items-center rounded-full transition-colors', isActive && 'bg-brand-soft')}>
                      <l.icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>{l.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <ConfirmDialog
        open={askLogout}
        onClose={() => setAskLogout(false)}
        onConfirm={out}
        title="Log out of STEW?"
        confirmLabel="Yes, log out"
      >
        <p className="text-sm text-ink-2">
          You will need your email and password to get back in.
        </p>
      </ConfirmDialog>
    </div>
  )
}
