import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarClock, Info, MapPin, ShieldCheck, ShoppingBag, Trash2, Wallet } from 'lucide-react'
import { Button, Card, EmptyState, Field, Food, Input, Price, Qty, Select } from '../../components/ui'
import { CAMPUS, MOMO, PICKUP_SLOTS, SAFETY_POINTS, cookDays, feeFor, totalFor } from '../../config'
import { useAuth, useCart, useToast } from '../../context/Providers'
import { api } from '../../lib/api'
import { track } from '../../lib/analytics'
import { payForOrder } from '../../lib/payments'
import { money } from '../../lib/utils'

/* Shared order maths. The 5% STEW fee is ADDED ON TOP of the menu price, so the
   student pays it and the chef still receives the full menu price. */
export function Summary({ subtotal }) {
  const fee = feeFor(subtotal)
  return (
    <Card className="space-y-2 bg-sunken text-sm">
      <div className="flex justify-between"><span className="text-ink-2">Subtotal</span><span className="num font-semibold">{money(subtotal)}</span></div>
      <div className="flex justify-between"><span className="text-ink-2">STEW service fee (5%)</span><span className="num font-semibold">{money(fee)}</span></div>
      <div className="flex justify-between border-t border-line pt-2 text-base"><span className="font-bold">Total to pay</span><Price v={totalFor(subtotal)} className="text-lg" /></div>
      <p className="pt-1 text-xs text-ink-3">Paid in the app, and held by STEW until you confirm you collected your food. The chef receives the full menu price — the 5% fee is added on top, not taken from them.</p>
    </Card>
  )
}

function SafetyList() {
  return (
    <Card className="space-y-2 border-warn/40 bg-warn-soft">
      <p className="flex items-center gap-2 font-bold text-warn"><ShieldCheck className="h-4 w-4" />Before you meet</p>
      <ul className="list-disc space-y-1 pl-5 text-xs text-warn">
        {SAFETY_POINTS.map((s) => <li key={s}>{s}</li>)}
      </ul>
    </Card>
  )
}

/** Re-read prices and portions left from the server so the tray never shows stale money. */
function useFreshTray() {
  const { cart, refresh } = useCart()
  const toast = useToast()
  const refreshRef = useRef(refresh)
  useEffect(() => { refreshRef.current = refresh })
  const vendorId = cart.vendorId
  const run = useCallback(async () => {
    try {
      const fresh = await api.meals({ limit: 500 })
      const ch = refreshRef.current(Array.isArray(fresh) ? fresh : [])
      if (ch.price.length) toast(`The price of ${ch.price.join(', ')} changed. Your total is updated.`)
      if (ch.removed.length) toast(`${ch.removed.join(', ')} is no longer available and was taken off your tray.`, 'bad')
      if (ch.clamped.length) toast(`Only a few portions of ${ch.clamped.join(', ')} are left. We lowered the quantity.`, 'bad')
      return ch
    } catch { return null }
  }, [toast])
  useEffect(() => { if (vendorId) run() }, [vendorId, run])
  return run
}

export function Cart() {
  useFreshTray()
  const { cart, subtotal, setQty, setNote, clear, vendorName } = useCart()
  const { user } = useAuth()
  if (!cart.lines.length) return <EmptyState icon={ShoppingBag} title="Your tray is empty" text="Add something delicious from a verified student chef." action={<Button to="/app/discover">Browse food</Button>} />
  return (
    <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div><h1 className="text-2xl font-extrabold">Your tray</h1><p className="text-sm text-ink-2">From <Link to={`/app/vendors/${cart.vendorId}`} className="font-semibold text-brand-strong">{vendorName}</Link></p></div>
          <Button variant="ghost" size="sm" onClick={clear}><Trash2 className="h-4 w-4" />Clear</Button>
        </div>
        <ul className="divide-y divide-line/70 rounded-3xl border border-line/70 bg-surface shadow-xs">
          {cart.lines.map((l) => (
            <li key={l.meal.id} className="space-y-3 p-4">
              <div className="flex items-start gap-3">
                <Food meal={l.meal} frame="aspect-[4/3]" className="w-20 shrink-0 rounded-2xl sm:w-24 shadow-xs" />
                <div className="flex-1"><p className="font-bold">{l.meal.name}</p><Price v={l.meal.price} className="text-sm text-ink-2" /></div>
                <Price v={l.meal.price * l.qty} />
              </div>
              <div className="flex items-center gap-3">
                <Qty value={l.qty} max={l.meal.left ?? Infinity} onChange={(q) => setQty(l.meal.id, q)} />
                <Input value={l.note} maxLength={80} onChange={(e) => setNote(l.meal.id, e.target.value)} placeholder="Note for chef" aria-label="Note for chef" className="h-9 text-xs" />
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-4">
        <Card className="flex items-start gap-3 border-brand/40">
          <MapPin className="mt-0.5 h-5 w-5 text-brand-strong" />
          <div className="text-sm">
            <p className="font-bold">You are coming from</p>
            <p className="text-ink-2">{user?.area || user?.hall}</p>
            <p className="mt-1 text-xs text-ink-3">There is no delivery. Message the chef on your order page to decide where to meet.</p>
          </div>
        </Card>
        <Summary subtotal={subtotal} />
        <Button to="/app/checkout" size="lg" className="w-full">Go to checkout</Button>
      </div>
    </div>
  )
}

/** True when the kitchen's cut-off for this pickup day (YYYY-MM-DD) has passed. Ghana time is UTC+0. */
function closedFor(kitchen, dayId) {
  if (!kitchen || kitchen.cutoffDays === null || kitchen.cutoffDays === undefined) return false
  const [y, m, d] = dayId.split('-').map(Number)
  const [hh, mm] = String(kitchen.cutoffTime || '18:00').split(':').map(Number)
  return Date.now() >= Date.UTC(y, m - 1, d - kitchen.cutoffDays, hh, mm)
}

export function Checkout() {
  const refreshTray = useFreshTray()
  const { cart, subtotal, clear, vendorName } = useCart()
  const { user } = useAuth()
  const toast = useToast()
  const nav = useNavigate()
  const [safetyOk, setSafetyOk] = useState(false)
  // The review step only counts while the tray still adds up to what was reviewed.
  const [reviewedSubtotal, setReviewedSubtotal] = useState(null)
  const [reviewConfirmed, setReviewConfirmed] = useState(false)
  const [policy, setPolicy] = useState(null)
  const [pendingOrder, setPendingOrder] = useState(null)
  // If the server keeps quoting a different total for the same tray, its figure wins (it is what is charged).
  const [adopted, setAdopted] = useState(null)
  const reviewing = Boolean(pendingOrder) || (reviewedSubtotal !== null && reviewedSubtotal === subtotal)
  const [payStage, setPayStage] = useState(null)
  const allDays = useMemo(() => cookDays(), [])
  const [kitchen, setKitchen] = useState(null)
  useEffect(() => {
    let alive = true
    api.orderPolicy().then((p) => { if (alive && p) setPolicy(p) }).catch(() => {})
    if (cart.vendorId) api.vendor(cart.vendorId).then((v) => { if (alive) setKitchen(v) }).catch(() => {})
    return () => { alive = false }
  }, [cart.vendorId])
  // Days whose orders this kitchen has already closed (its cut-off) are not offered.
  const days = useMemo(() => allDays.filter((d) => !closedFor(kitchen, d.id)), [allDays, kitchen])
  const { register, handleSubmit, setError, setValue, getValues, formState: { errors, isSubmitting } } = useForm({
    mode: 'onTouched',
    defaultValues: {
      area: user?.area || user?.hall || '',
      contactNote: '',
      phone: user?.phone || '',
      pickupDay: days[0]?.id || '',
      pickupSlot: PICKUP_SLOTS[1].id,
      note: '',
    },
  })
  useEffect(() => { track('checkout_started') }, [])
  useEffect(() => {
    if (!days.some((d) => d.id === getValues('pickupDay'))) setValue('pickupDay', days[0]?.id || '')
  }, [days, getValues, setValue])
  if (!cart.lines.length && !pendingOrder) return <EmptyState icon={ShoppingBag} title="Nothing to check out" action={<Button to="/app/discover">Browse food</Button>} />

  const total = pendingOrder ? pendingOrder.total : adopted && adopted.subtotal === subtotal ? adopted.total : totalFor(subtotal)

  const onSubmit = async (d) => {
    if (!reviewing) {
      setReviewConfirmed(false)
      setReviewedSubtotal(subtotal)
      return
    }
    let createdOrder = pendingOrder
    try {
      if (!createdOrder) {
        createdOrder = await api.createOrder({
          vendorId: cart.vendorId,
          vendorName,
          email: user?.email,
          lines: cart.lines.map((l) => ({ mealId: l.meal.id, name: l.meal.name, price: l.meal.price, qty: l.qty, note: l.note })),
          area: d.area,
          contactNote: d.contactNote,
          phone: d.phone,
          // batch cooking: the chef cooks towards this day
          pickupDay: d.pickupDay,
          pickupSlot: d.pickupSlot,
          orderNote: d.note,
          subtotal,
          expectedTotal: total,
        })
        setPendingOrder(createdOrder)
        clear()
      }
      const res = await payForOrder(createdOrder, { onStatus: setPayStage })
      if (res?.pending) {
        return
      }
      track('order_placed')
      toast('Payment received! STEW is holding your payment until you collect your meal.')
      nav(`/app/orders/${createdOrder.id}?paid=1`, { replace: true })
    } catch (e) {
      setPayStage(null)
      if (e.status === 409 || e.code === 'price_changed') {
        setReviewConfirmed(false)
        setReviewedSubtotal(null)
        const ch = await refreshTray()
        const unchanged = !ch || (!ch.price.length && !ch.removed.length && !ch.clamped.length)
        if (unchanged && typeof e.data?.serverTotal === 'number') setAdopted({ subtotal, total: e.data.serverTotal })
        setError('root', { message: e.message || 'Order details or prices changed. Please review and re-confirm.' })
      } else if (e.code === 'closed') {
        if (createdOrder?.id) {
          toast('Order saved — complete payment to send it to the kitchen.')
          nav(`/app/orders/${createdOrder.id}`, { replace: true })
          return
        }
        setError('root', { message: 'Payment window was closed. Click the button below to complete your Paystack payment.' })
      } else {
        // Stock or availability failed before any order existed: re-read the stock and fix the tray.
        const stockProblem = !createdOrder?.id && (e.fields?.lines || e.fields?.items || /portion|no longer available/i.test(e.message || ''))
        if (stockProblem) {
          await refreshTray()
          setReviewedSubtotal(null)
          setReviewConfirmed(false)
          toast(e.message, 'bad')
        } else if (e.code === 'too_many_unpaid') {
          setError('root', { message: 'You have unpaid orders already. Pay or cancel one in Orders first.' })
          return
        }
        setError('root', { message: e.message })
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mx-auto grid max-w-4xl gap-6 md:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold">Checkout</h1>
          <p className="mt-1 text-sm text-ink-2">Your kitchen cooks this in a batch. Pick the day you will collect it.</p>
        </div>

        <Card className="space-y-4">
          <h2 className="flex items-center gap-2 font-bold"><CalendarClock className="h-4 w-4 text-brand-strong" />Pickup day</h2>
          <p className="rounded-lg bg-sunken p-3 text-xs text-ink-2">
            <Info className="mr-1 inline h-3.5 w-3.5" />
            Your chef shops and cooks towards the day you pick, between 2 and 7 days ahead. You will follow the progress in the app.
          </p>
          <Field label="Which day will you collect?" error={errors.pickupDay}>
            <Select invalid={errors.pickupDay} {...register('pickupDay', { required: 'Choose a pickup day' })}>
              {days.map((d) => <option key={d.id} value={d.id}>{d.weekday} {d.date}</option>)}
            </Select>
          </Field>
          {kitchen?.cutoffDays !== null && kitchen?.cutoffDays !== undefined && (
            <p className={days.length ? 'text-xs text-ink-3' : 'rounded-lg bg-warn-soft p-3 text-sm font-semibold text-warn'} role={days.length ? undefined : 'alert'}>
              {days.length
                ? `${kitchen.name} closes orders ${kitchen.cutoffDays} day${kitchen.cutoffDays > 1 ? 's' : ''} before pickup, at ${kitchen.cutoffTime}.`
                : `${kitchen.name} has closed orders for every day this week. Check back after the next batch.`}
            </p>
          )}
          <Field label="Roughly what time?" error={errors.pickupSlot}>
            <Select invalid={errors.pickupSlot} {...register('pickupSlot', { required: 'Choose a time' })}>
              {PICKUP_SLOTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </Field>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-bold">Where you are coming from</h2>
          <p className="rounded-lg bg-sunken p-3 text-xs text-ink-2">
            <Info className="mr-1 inline h-3.5 w-3.5" />
            STEW has no delivery. Message the chef in the order chat to decide where to meet for pickup.
          </p>
          <Field label="Hall / area" error={errors.area}>
            <Select invalid={errors.area} {...register('area', { required: 'Choose your hall or area' })}>
              {CAMPUS.areas.map((a) => <option key={a}>{a}</option>)}
            </Select>
          </Field>
          <Field label="How can the chef recognise you? (optional)" error={errors.contactNote}>
            <Input maxLength={80} placeholder="e.g. blue backpack, Block B porch" {...register('contactNote', { maxLength: { value: 80, message: 'Too long' } })} />
          </Field>
          <Field label="Contact phone" error={errors.phone} hint="Your phone number is kept private. Use the order chat to arrange pickup.">
            <Input type="tel" invalid={errors.phone} {...register('phone', { required: 'Enter your phone', setValueAs: (v) => v.replace(/\s/g, ''), pattern: { value: CAMPUS.phoneRe, message: 'Enter a valid Ghana mobile number' } })} />
          </Field>
          <Field label="Anything the chef should know? (optional)" error={errors.note}>
            <Input maxLength={120} placeholder="e.g. small pepper, no okro" {...register('note', { maxLength: { value: 120, message: 'Too long' } })} />
          </Field>
        </Card>

        <SafetyList />

        <Card className="space-y-3">
          <h2 className="flex items-center gap-2 font-bold"><Wallet className="h-4 w-4 text-brand-strong" />Pay on the spot with Paystack (Escrow)</h2>
          <p className="text-sm text-ink-2">
            You will pay <Price v={total} className="text-ink" /> right now via Paystack ({MOMO.map((m) => m.label).join(', ')} or card).
            STEW holds that money in escrow and only releases <Price v={subtotal} className="text-ink" /> to your chef once it is confirmed that you received the food.
            Nothing is paid in cash at the meetup, and you should never send Mobile Money to a chef directly.
          </p>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-2">
            <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand" checked={safetyOk} onChange={(e) => setSafetyOk(e.target.checked)} />
            <span>I have read the meeting safety points above and I will meet in a public, well-lit place.</span>
          </label>
          {!safetyOk && <p className="text-xs text-ink-3">Please confirm the safety points to pay and place your order.</p>}
        </Card>

        {reviewing && (
          <Card className="space-y-3 border-brand/40 bg-brand-soft/30">
            <h2 className="font-bold">Review &amp; confirm</h2>
            <p className="text-sm text-ink-2">
              {policy?.customerCancelUntilPrepStarts !== false
                ? `You can cancel a paid order for a full refund (including the service fee) until the kitchen starts preparing it (up to ${policy?.customerPaidCancelsPerDay ?? 5} paid cancellations per day).`
                : `You can cancel a paid order within ${policy?.customerCancelWindowSeconds ?? 120} seconds of placing it, as long as the kitchen hasn't started.`}
            </p>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-brand"
                checked={reviewConfirmed}
                onChange={(e) => setReviewConfirmed(e.target.checked)}
              />
              <span>I have reviewed my order total ({money(total)}) and cancellation policy.</span>
            </label>
          </Card>
        )}
      </div>

      <div className="space-y-4 md:pt-12">
        <Card>
          <p className="text-xs font-semibold text-ink-3">Cooking for you</p>
          <p className="font-bold">{pendingOrder?.vendorName || vendorName}</p>
          <ul className="mt-1 space-y-1 text-sm text-ink-2">
            {(pendingOrder?.lines || cart.lines).map((l) => <li key={l.mealId || l.meal?.id}>{l.qty}× {l.name || l.meal?.name}</li>)}
          </ul>
        </Card>
        <Summary subtotal={pendingOrder?.subtotal ?? subtotal} />
        {errors.root && <p role="alert" className="rounded-lg bg-bad-soft p-3 text-sm font-medium text-bad">{errors.root.message}</p>}
        {pendingOrder && (
          <div className="rounded-lg border border-warn/40 bg-warn-soft p-3 text-xs text-warn space-y-2">
            <p className="font-semibold">Order {pendingOrder.id} is saved as Awaiting payment.</p>
            <div className="flex flex-wrap gap-2">
              <Link to={`/app/orders/${pendingOrder.id}`} className="font-bold underline">View order · Pay or Cancel</Link>
            </div>
          </div>
        )}
        {!reviewing ? (
          <Button type="submit" size="lg" className="w-full" disabled={!safetyOk || isSubmitting}>
            Review &amp; confirm · {money(total)}
          </Button>
        ) : (
          <div className="space-y-2">
            <Button type="submit" size="lg" className="w-full" loading={isSubmitting} disabled={!safetyOk || !reviewConfirmed || isSubmitting}>
              {payStage === 'verifying'
                ? 'Confirming Paystack payment…'
                : payStage === 'awaiting-approval'
                  ? 'Approve Paystack prompt…'
                  : payStage === 'contacting-paystack'
                    ? 'Starting Paystack…'
                    : `Pay now with Paystack · ${money(total)}`}
            </Button>
            {!pendingOrder && (
              <Button type="button" variant="outline" size="md" className="w-full" onClick={() => setReviewedSubtotal(null)}>
                Back to edit details
              </Button>
            )}
          </div>
        )}
        <Link to="/app/cart" className="block text-center text-sm font-semibold text-ink-2 underline">Back to tray</Link>
      </div>
    </form>
  )
}
