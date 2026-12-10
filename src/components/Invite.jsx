import { Share2, Users } from 'lucide-react'
import { Button, Card } from './ui'
import { useToast } from '../context/Providers'
import { api } from '../lib/api'
import { useAsync } from '../lib/hooks'

/** Invite friends: a personal signup link. Tracked only, there is no reward. */
export default function Invite() {
  const toast = useToast()
  const mine = useAsync(() => api.myReferrals(), [])
  if (!mine.data) return null
  const { code, joined, verified } = mine.data
  const link = `${window.location.origin}/app/signup?ref=${encodeURIComponent(code)}`
  const share = async () => {
    const text = 'Order home-cooked food from student chefs on STEW. Sign up with my link:'
    try {
      if (navigator.share) await navigator.share({ title: 'STEW', text, url: link })
      else { await navigator.clipboard.writeText(link); toast('Invite link copied') }
    } catch { /* share sheet dismissed */ }
  }
  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-strong"><Users className="h-5 w-5" aria-hidden="true" /></span>
        <div>
          <h2 className="font-bold">Invite friends to STEW</h2>
          <p className="text-xs text-ink-2">Your code is <span className="num font-bold text-ink">{code}</span>. {joined ? `${joined} friend${joined > 1 ? 's' : ''} joined with it (${verified} verified).` : 'Nobody has joined with it yet.'}</p>
        </div>
      </div>
      <Button variant="outline" size="sm" onClick={share}><Share2 className="h-4 w-4" aria-hidden="true" />Share my invite link</Button>
    </Card>
  )
}
