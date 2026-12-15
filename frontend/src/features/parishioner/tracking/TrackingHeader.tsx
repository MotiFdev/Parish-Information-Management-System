import { cardClass } from '../../../components/ui/styles'
import { StatusBadge } from '../home/StatusBadge'
import type { AppointmentStatus, RequestStatus } from '../sampleData'

interface Props {
  title: string
  reference: string
  /** Who or what it is for, e.g. ["Requested for", "Juan Santos"]. */
  about: [label: string, value: string]
  status: RequestStatus | AppointmentStatus
}

/** The summary card at the top of a tracked request: what it is, its reference, who it is for, and where it stands. */
export function TrackingHeader({ title, reference, about, status }: Props) {
  return (
    <header className={`p-5 sm:p-6 ${cardClass}`}>
      <h2 id="result-heading" className="font-serif text-3xl font-semibold text-stone-900 sm:text-4xl">
        {title}
      </h2>
      <dl className="mt-5 grid gap-4 border-t border-stone-100 pt-5 sm:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-sm font-medium text-stone-500">Reference number</dt>
          <dd className="mt-1 font-mono text-xl font-semibold tracking-wide text-stone-900">{reference}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm font-medium text-stone-500">{about[0]}</dt>
          <dd className="mt-1 text-xl font-semibold break-words text-stone-900">{about[1]}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm font-medium text-stone-500">Status</dt>
          <dd className="mt-1.5">
            <StatusBadge status={status} size="lg" />
          </dd>
        </div>
      </dl>
    </header>
  )
}
