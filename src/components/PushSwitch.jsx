import { useEffect, useState } from 'react'
import { Switch } from './ui'
import { useToast } from '../context/Providers'
import { disablePush, enablePush, getPushConfig, pushSupported } from '../lib/push'

/** One switch for order notifications, shared by the customer Account and vendor Settings screens. */
export default function PushSwitch({ title, text }) {
  const toast = useToast()
  const [on, setOn] = useState(localStorage.getItem('stew.push') === '1')
  const [busy, setBusy] = useState(false)
  // null while loading; unsupported devices never ask the server
  const [available, setAvailable] = useState(pushSupported ? null : false)

  useEffect(() => {
    if (!pushSupported) return undefined
    let live = true
    getPushConfig().then((c) => live && setAvailable(Boolean(c.enabled)))
    return () => { live = false }
  }, [])

  const toggle = async (v) => {
    setBusy(true)
    try {
      if (v) await enablePush()
      else await disablePush()
      setOn(v)
      toast(v ? 'Notifications are on for this device.' : 'Notifications are off for this device.')
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  const note = !pushSupported
    ? 'Not supported on this device or browser. On iPhone, add STEW to your Home Screen first.'
    : available === false
      ? 'Coming soon: notifications are not switched on for STEW yet.'
      : text
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-ink-3">{note}</p>
      </div>
      {pushSupported && available && <Switch checked={on} onChange={toggle} disabled={busy} label={title} />}
    </div>
  )
}
