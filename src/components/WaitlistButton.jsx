import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { Button } from './ui'
import { useAuth, useToast } from '../context/Providers'
import { api } from '../lib/api'
import { enablePush, getPushConfig, pushSupported } from '../lib/push'

/** "Notify me when it's back" for a sold-out dish. Hidden when notifications are not available. */
export default function WaitlistButton({ mealId }) {
  const { user } = useAuth()
  const toast = useToast()
  const [ready, setReady] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!pushSupported || !user) return undefined
    let live = true
    getPushConfig().then((c) => {
      if (!live || !c.enabled) return
      setReady(true)
      api.mealWaitlist(mealId, 'GET').then((r) => live && setWaiting(Boolean(r.waiting))).catch(() => {})
    })
    return () => { live = false }
  }, [mealId, user])

  if (!ready) return null
  const toggle = async () => {
    setBusy(true)
    try {
      if (!waiting && localStorage.getItem('stew.push') !== '1') await enablePush()
      const r = await api.mealWaitlist(mealId, waiting ? 'DELETE' : 'POST')
      setWaiting(Boolean(r.waiting))
      if (r.waiting) toast("We'll tell you when portions are back.")
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant={waiting ? 'outline' : 'soft'} size="sm" loading={busy} onClick={toggle} className="w-full">
      <BellRing className="h-4 w-4" aria-hidden="true" />
      {waiting ? "You'll be notified. Cancel" : "Notify me when it's back"}
    </Button>
  )
}
