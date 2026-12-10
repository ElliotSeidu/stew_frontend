import { useEffect, useState } from 'react'
import { BellRing, ChefHat } from 'lucide-react'
import { Button, EmptyState } from './ui'
import { useToast } from '../context/Providers'
import { api } from '../lib/api'
import { enablePush, getPushConfig, pushSupported } from '../lib/push'

/** Shown when no kitchen has published a dish yet: lets a student ask to be told once food is up. */
export default function NoFoodYet() {
  const toast = useToast()
  const [canNotify, setCanNotify] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!pushSupported) return undefined
    let live = true
    getPushConfig().then((c) => {
      if (!live || !c.enabled) return
      setCanNotify(true)
      api.dishAlert('GET').then((r) => live && setWaiting(Boolean(r.waiting))).catch(() => {})
    })
    return () => { live = false }
  }, [])

  const toggle = async () => {
    setBusy(true)
    try {
      if (!waiting) {
        if (localStorage.getItem('stew.push') !== '1') await enablePush()
        await api.dishAlert('POST')
        setWaiting(true)
        toast("Done. We'll tell you the moment food is up.")
      } else {
        await api.dishAlert('DELETE')
        setWaiting(false)
      }
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EmptyState
      icon={ChefHat}
      title="No kitchens are cooking yet"
      text={
        canNotify
          ? 'Student chefs post their pots here. We can send you one notification as soon as food is up.'
          : 'Student chefs post their pots here. Check back soon.'
      }
      action={
        <div className="flex flex-col items-center gap-3">
          {canNotify && (
            <Button onClick={toggle} loading={busy} variant={waiting ? 'outline' : 'primary'}>
              <BellRing className="h-4 w-4" aria-hidden="true" />
              {waiting ? "You'll be notified. Cancel" : 'Notify me when food is up'}
            </Button>
          )}
          <Button to="/app/vendor/apply" variant="ghost" size="sm">Cook on STEW? Open a kitchen</Button>
        </div>
      }
    />
  )
}
