import type { ReactNode } from 'react'
import { Link } from '../../../components/Link'
import { Card } from '../../../components/ui/Card'
import { Icon } from '../../../components/ui/Icon'
import { btnSecondary } from '../../../components/ui/styles'
import { feeLine } from '../../fees/feesApi'
import { StatusBadge } from '../home/StatusBadge'
import { type Appointment, type AppointmentStatus as Status } from '../sampleData'
import { useOfficeHours } from '../officeHours'
import { BookingSlip } from './BookingSlip'

const stamp = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila' })
const at = (iso?: string | null) => (iso ? stamp.format(new Date(iso)) : null)

const banner: Record<Status, { title: string; meaning: string; className: string; icon: 'clock' | 'check' | 'xCircle' }> = {
  Pending: {
    title: 'Waiting for review',
    meaning: 'The parish office hasn’t confirmed it yet. The date and time may still change.',
    className: 'bg-gold-soft text-brown',
    icon: 'clock',
  },
  Approved: { title: 'Confirmed', meaning: 'The parish office confirmed this appointment.', className: 'bg-forest-soft text-forest', icon: 'check' },
  Rejected: { title: 'Not approved', meaning: 'The parish office couldn’t take this appointment.', className: 'bg-red-50 text-red-800', icon: 'xCircle' },
  Cancelled: { title: 'Cancelled', meaning: 'This appointment was cancelled.', className: 'bg-stone-100 text-stone-700', icon: 'xCircle' },
}

function Row({ icon, label, children }: { icon: 'clock' | 'mapPin' | 'user' | 'check' | 'send' | 'wallet'; label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-sm font-semibold text-stone-600">
        <Icon name={icon} className="size-4 text-stone-400" />
        {label}
      </dt>
      <dd className="mt-0.5 text-stone-900">{children}</dd>
    </div>
  )
}

/** An appointment request found by its reference number, with everything that applies to where it stands. */
export function AppointmentStatus({ appointment: a }: { appointment: Appointment }) {
  const officeHours = useOfficeHours()
  const b = banner[a.status]
  const requirements = a.requirements ?? []
  const missing = requirements.filter((r) => !r.received)
  const schedule = a.when ?? a.schedule

  return (
    <section aria-labelledby="result-heading" className="mt-10">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div>
            <h2 id="result-heading" className="font-serif text-3xl font-semibold text-stone-900">
              {a.title}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-stone-600">
              <span className="font-mono font-semibold text-stone-800">{a.reference}</span>
              <span>{a.eventType}</span>
              <StatusBadge status={a.status} />
            </p>
          </div>

          <Card level="h3" title="Where it stands">
            <div className={`flex items-start gap-2.5 px-5 py-3 ${b.className}`}>
              <Icon name={b.icon} className="mt-0.5 size-5 shrink-0" />
              <p>
                <span className="font-semibold">{b.title}.</span> {b.meaning}
              </p>
            </div>
            <dl className="grid gap-4 px-5 py-5 sm:grid-cols-2">
              <Row icon="clock" label={a.status === 'Approved' ? 'Confirmed schedule' : 'Requested schedule'}>
                {schedule}
              </Row>
              <Row icon="mapPin" label="Venue">
                {a.venue}
              </Row>
              {a.status === 'Approved' && (
                <Row icon="user" label="Presiding">
                  {a.minister ?? 'To be announced by the parish office'}
                </Row>
              )}
              {a.status === 'Approved' && at(a.decidedAt) && (
                <Row icon="check" label="Confirmed on">
                  {at(a.decidedAt)}
                </Row>
              )}
              {a.status === 'Rejected' && at(a.decidedAt) && (
                <Row icon="check" label="Decided on">
                  {at(a.decidedAt)}
                </Row>
              )}
              {at(a.submittedAt) && (
                <Row icon="send" label="Submitted">
                  {at(a.submittedAt)}
                </Row>
              )}
              {a.fee && a.status !== 'Rejected' && a.status !== 'Cancelled' && (
                <Row icon="wallet" label="Fee">
                  {feeLine(a.fee)}
                </Row>
              )}
            </dl>
            {a.status === 'Pending' && a.reviewNotice && (
              <p className="flex gap-3 border-t border-stone-100 px-5 py-4 text-sm text-stone-800">
                <Icon name="clock" className="mt-0.5 size-4.5 shrink-0 text-stone-500" />
                <span>
                  {a.reviewNotice}
                  {missing.length > 0 && ' It can be confirmed sooner once the requirements below are in.'}
                </span>
              </p>
            )}
            {a.staffRemarks && (
              <p
                className={`flex gap-3 border-t px-5 py-4 text-sm ${
                  a.status === 'Rejected' ? 'border-red-100 bg-red-50 text-red-900' : 'border-stone-100 bg-forest-soft/60 text-stone-800'
                }`}
              >
                <Icon name="message" className="mt-0.5 size-4.5 shrink-0" />
                <span>
                  <span className="font-semibold">From the parish office: </span>
                  {a.staffRemarks}
                </span>
              </p>
            )}
          </Card>

          {requirements.length > 0 && (a.status === 'Pending' || a.status === 'Approved') && (
            <Card level="h3" title="Requirements">
              <div className="px-5 py-5">
                <p className="text-sm text-stone-700">
                  {missing.length
                    ? `${missing.length} of ${requirements.length} still needed. Bring them to the parish office, ${officeHours}.`
                    : 'The parish office has everything it needs.'}
                </p>
                <ul className="mt-3 space-y-2">
                  {requirements.map((r) => (
                    <li key={r.key} className="flex items-start gap-2.5 text-sm">
                      <Icon
                        name={r.received ? 'check' : 'clock'}
                        className={`mt-0.5 size-4.5 shrink-0 ${r.received ? 'text-forest' : 'text-brown'}`}
                        strokeWidth={r.received ? 2.5 : 2}
                      />
                      <span className="text-stone-900">
                        {r.label}
                        <span className={`ml-2 text-xs font-semibold ${r.received ? 'text-forest' : 'text-brown'}`}>
                          {r.received ? 'Received' : 'Still needed'}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          )}

          {a.status === 'Approved' && (a.preparation?.length ?? 0) > 0 && (
            <Card level="h3" title="Before your appointment">
              <ul className="list-disc space-y-1.5 py-5 pr-5 pl-10 text-sm text-stone-800">
                {a.preparation!.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <section className="self-start rounded-2xl bg-forest p-5 text-white print:hidden">
          <h3 className="font-serif text-xl font-semibold">Need to change it?</h3>
          <p className="mt-2 text-sm text-white/85">Call or visit the parish office, {officeHours}, and give them your reference number.</p>
          {a.status === 'Approved' && (
            <button type="button" onClick={() => window.print()} className={`${btnSecondary} mt-4`}>
              <Icon name="download" className="size-4.5" />
              Print booking slip
            </button>
          )}
          {(a.status === 'Rejected' || a.status === 'Cancelled') && (
            <Link href="/parishioner/appointments" className={`${btnSecondary} mt-4`}>
              Book another time
            </Link>
          )}
        </section>
      </div>

      {/* Print booking slip prints this formal slip, not the page above. */}
      {a.status === 'Approved' && <BookingSlip appointment={a} officeHours={officeHours} />}
    </section>
  )
}
