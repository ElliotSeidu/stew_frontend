import { Card, ErrorState, Skeleton } from './ui'
import { api } from '../lib/api'
import { useAsync } from '../lib/hooks'
import { money } from '../lib/utils'

const pct = (x) => `${Math.round((x || 0) * 100)}%`
const shortDate = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Admin overview: growth and health (aggregates only) and the referral leaderboard. */
export default function AdminGrowth() {
  const m = useAsync(() => api.adminMetrics(), [])
  const refs = useAsync(() => api.adminReferrals(), [])
  if (m.error) return <ErrorState message="Could not load growth numbers." onRetry={m.retry} />
  if (!m.data) return <Skeleton className="h-64" />
  const d = m.data
  const maxOrders = Math.max(1, ...d.weeks.map((w) => w.orders))
  const tiles = [
    ['Orders, last 30 days', d.last30.orders],
    ['Cancellation rate', pct(d.last30.cancellationRate)],
    ['Repeat customers', `${pct(d.customers.repeatRate)} (${d.customers.repeat} of ${d.customers.buyers})`],
    ['Kitchens open / active', `${d.kitchens.open} / ${d.kitchens.active}`],
    ['Kitchens waiting for approval', d.kitchens.pending],
    ['Verified students', d.students],
  ]
  return (
    <section aria-labelledby="growth-title" className="space-y-4">
      <h2 id="growth-title" className="text-lg font-extrabold">Growth and health</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {tiles.map(([label, value]) => (
          <Card key={label} className="!p-3">
            <p className="text-xs font-semibold text-ink-2">{label}</p>
            <p className="num mt-1 text-lg font-black">{value}</p>
          </Card>
        ))}
      </div>

      <Card className="space-y-3">
        <h3 className="font-bold">Paid orders per week</h3>
        <ul className="space-y-1.5" aria-label="Paid orders and revenue for the last 8 weeks">
          {d.weeks.map((w) => (
            <li key={w.weekStart} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2 text-xs">
              <span className="text-ink-2">{shortDate(w.weekStart)}</span>
              <span className="h-3 rounded-full bg-sunken" aria-hidden="true">
                <span className="block h-3 rounded-full bg-brand" style={{ width: `${(w.orders / maxOrders) * 100}%` }} />
              </span>
              <span className="num font-semibold">{w.orders} · {money(w.revenue)}</span>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-2">
          <h3 className="font-bold">Halls, last 30 days</h3>
          <p className="text-xs text-ink-2">Halls with orders but few kitchens are where new cooks would help most.</p>
          {d.halls.length ? (
            <ul className="divide-y divide-line text-sm">
              {d.halls.map((h) => (
                <li key={h.hall} className="flex justify-between gap-2 py-1.5">
                  <span>{h.hall}</span>
                  <span className="num text-ink-2">{h.orders} orders · {h.kitchens} kitchen{h.kitchens === 1 ? '' : 's'}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-3">No data yet.</p>}
        </Card>
        <Card className="space-y-2">
          <h3 className="font-bold">Top dishes, last 30 days</h3>
          {d.topDishes.length ? (
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {d.topDishes.map((t) => <li key={t.name}>{t.name} <span className="num text-ink-2">· {t.portions} {t.portions === 1 ? 'portion' : 'portions'}</span></li>)}
            </ol>
          ) : <p className="text-sm text-ink-3">No orders yet.</p>}
        </Card>
      </div>

      <Card className="space-y-2">
        <h3 className="font-bold">Referral leaderboard</h3>
        <p className="text-xs text-ink-2">Who brought the most students to STEW. Tracking only, there are no rewards.</p>
        {refs.error ? (
          <p className="text-sm text-bad">Could not load referrals.</p>
        ) : !refs.data ? (
          <Skeleton className="h-16" />
        ) : refs.data.length ? (
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {refs.data.map((r) => (
              <li key={r.code}>{r.name} <span className="text-ink-3">({r.hall || 'no hall'}, {r.code})</span> <span className="num text-ink-2">· {r.verified} verified of {r.joined}</span></li>
            ))}
          </ol>
        ) : <p className="text-sm text-ink-3">No referrals yet.</p>}
      </Card>
    </section>
  )
}
