import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarSync } from 'lucide-react'
import { Button, Card } from './ui'
import { useCart, useToast } from '../context/Providers'
import { api } from '../lib/api'
import { useAsync } from '../lib/hooks'
import { money } from '../lib/utils'

/** "Repeat every week" on a paid order. Saves a standing order; nothing is charged. */
export function RepeatWeeklyButton({ orderId }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const so = await api.createStandingOrder(orderId)
      setDone(true)
      toast(`Saved. We'll remind you every ${so.weekdayName} to confirm. Nothing is charged until you pay.`)
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant="outline" onClick={save} loading={busy} disabled={done}>
      <CalendarSync className="h-4 w-4" aria-hidden="true" />
      {done ? 'Repeats weekly' : 'Repeat every week'}
    </Button>
  )
}

/** Account section: the student's weekly orders, each one confirmed and paid through checkout. */
export default function WeeklyOrders() {
  const list = useAsync(() => api.standingOrders(), [])
  const cart = useCart()
  const nav = useNavigate()
  const toast = useToast()
  const items = list.data || []
  if (list.loading && !list.data) return null
  if (!items.length) return null

  const orderNow = async (so) => {
    try {
      const meals = await api.meals()
      const lines = so.lines
        .map((l) => ({ meal: meals.find((m) => m.id === l.mealId && m.vendorId === so.vendorId), qty: l.qty, note: l.note || '' }))
        .filter((l) => l.meal && l.meal.left > 0)
      if (!lines.length) { toast('None of these dishes are available right now.', 'bad'); return }
      cart.load(lines)
      toast(lines.length < so.lines.length ? 'Some dishes are not available this week; the rest are in your tray.' : 'Added to your tray. Check the day and pay to confirm.')
      nav('/app/checkout')
    } catch (e) {
      toast(e.message, 'bad')
    }
  }
  const stop = async (so) => {
    try { await api.deleteStandingOrder(so.id); list.retry(); toast('Weekly order stopped') } catch (e) { toast(e.message, 'bad') }
  }

  return (
    <Card className="space-y-3" id="weekly-orders">
      <div>
        <h2 className="font-bold">Weekly orders</h2>
        <p className="text-xs text-ink-2">We remind you two days before pickup. Nothing is charged until you confirm and pay at checkout.</p>
      </div>
      <ul className="space-y-2">
        {items.map((so) => (
          <li key={so.id} className="space-y-2 rounded-xl bg-sunken p-3">
            <p className="text-sm font-bold">{so.vendorName} · every {so.weekdayName}</p>
            <p className="text-xs text-ink-2">
              {so.lines.map((l) => `${l.qty}× ${l.name}${l.available ? '' : ' (not available)'}`).join(', ')}
              {so.lines.every((l) => l.price !== null) && ` · about ${money(so.lines.reduce((s, l) => s + (l.price || 0) * l.qty, 0))}`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => orderNow(so)} disabled={!so.vendorOpen}>{so.vendorOpen ? 'Order this week' : 'Kitchen closed'}</Button>
              <Button size="sm" variant="ghost" onClick={() => stop(so)}>Stop</Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}
