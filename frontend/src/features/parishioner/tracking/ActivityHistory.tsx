import { Card } from '../../../components/ui/Card'

const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })
/** "Dec 10, 2026 – 9:30 AM", in parish time. */
const dateTime = (iso: string) => stamp.format(new Date(iso)).replace(/, (\d{1,2}:\d{2})/, ' – $1')

export interface ActivityStep {
  title: string
  /** ISO timestamp, when known. */
  at?: string | null
  note?: string
}

/**
 * What has happened to a request, oldest first, as a full-width timeline: the
 * steps sit side by side on wide screens and stack on phones, so the card
 * spans the page instead of leaving a gap beside a tall sidebar.
 */
export function ActivityHistory({ steps }: { steps: ActivityStep[] }) {
  return (
    <Card level="h3" title="Request activity history" className="mt-6">
      <ol className="grid gap-x-6 gap-y-6 px-5 pt-7 pb-6 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((h, i) => {
          const latest = i === steps.length - 1
          return (
            <li key={`${h.title}-${h.at ?? i}`} className="relative border-t-2 border-forest-soft pt-4">
              <span className={`absolute -top-[7px] left-0 size-3 rounded-full ring-4 ring-white ${latest ? 'bg-gold' : 'bg-forest/40'}`} />
              <p className="font-semibold text-stone-900">
                {i + 1}. {h.title}
              </p>
              {h.at && <p className="mt-0.5 text-sm text-stone-600">{dateTime(h.at)}</p>}
              {h.note && <p className="mt-1.5 text-sm text-stone-700">{h.note}</p>}
              {latest && <p className="mt-2 text-xs font-semibold tracking-wide text-brown uppercase">Latest</p>}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
