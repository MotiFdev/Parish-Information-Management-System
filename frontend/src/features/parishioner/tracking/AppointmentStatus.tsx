import type { ReactNode } from 'react'
import { Link } from '../../../components/Link'
import { Card } from '../../../components/ui/Card'
import { Icon } from '../../../components/ui/Icon'
import { btnSecondary } from '../../../components/ui/styles'
import { pesos, type FeeSummary } from '../../fees/feesApi'
import { parish, type Appointment, type AppointmentStatus as Status } from '../sampleData'
import { useOfficeHours } from '../officeHours'
import { BookingSlip } from './BookingSlip'
import { ActivityHistory } from './ActivityHistory'
import { TrackingHeader } from './TrackingHeader'

const stamp = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila' })
const at = (iso?: string | null) => (iso ? stamp.format(new Date(iso)) : null)
const shortStamp = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Manila',
})
/** "Dec 10, 2026 – 9:30 AM", in parish time. */
const dateTime = (iso?: string | null) => (iso ? shortStamp.format(new Date(iso)).replace(/, (\d{1,2}:\d{2})/, ' – $1') : '')

const payStatus: Record<FeeSummary['status'], { label: string; className: string }> = {
  'No fee': { label: 'No fee', className: 'bg-stone-100 text-stone-700' },
  Unpaid: { label: 'Not paid', className: 'bg-gold-soft text-brown' },
  'Partially paid': { label: 'Partially paid', className: 'bg-gold-soft text-brown' },
  Paid: { label: 'Paid', className: 'bg-forest-soft text-forest' },
  Waived: { label: 'Waived', className: 'bg-stone-100 text-stone-700' },
}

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
      <TrackingHeader title={a.title} reference={a.reference} about={['Appointment type', a.eventType]} status={a.status} />

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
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

          {a.fee && a.fee.status !== 'No fee' && (a.status === 'Pending' || a.status === 'Approved') && (
            <AppointmentPayment appointment={a} fee={a.fee} schedule={schedule} />
          )}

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

        <div className="space-y-6 self-start">
          <Card level="h3" title="Request information">
            <dl className="divide-y divide-stone-100 text-sm">
              {(
                [
                  ['Reference', <span className="font-mono">{a.reference}</span>],
                  ['Request type', a.eventType],
                  ['Date submitted', dateTime(a.submittedAt)],
                  ...(a.status === 'Approved' && a.decidedAt ? [['Approval date', dateTime(a.decidedAt)]] : []),
                ] as Array<[string, ReactNode]>
              ).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 px-5 py-3">
                  <dt className="text-stone-500">{label}</dt>
                  <dd className="text-right font-medium text-stone-800">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <section className="rounded-2xl bg-forest p-5 text-white print:hidden">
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
      </div>

      <ActivityHistory steps={activity(a)} />

      {/* Print booking slip prints this formal slip, not the page above. */}
      {a.status === 'Approved' && <BookingSlip appointment={a} officeHours={officeHours} />}
    </section>
  )
}

/** What happened to the appointment request so far, oldest first. */
function activity(a: Appointment): Array<{ title: string; at?: string | null; note: string }> {
  const steps: Array<{ title: string; at?: string | null; note: string }> = [
    { title: 'Request submitted', at: a.submittedAt, note: `You requested a ${a.eventType.toLowerCase()} appointment.` },
  ]
  if (a.status === 'Pending') steps.push({ title: 'Waiting for review', note: 'The parish office is reviewing your request.' })
  if (a.status === 'Approved') {
    const owed = a.fee && (a.fee.status === 'Unpaid' || a.fee.status === 'Partially paid')
    steps.push({
      title: 'Approved',
      at: a.decidedAt,
      note: `Your appointment was confirmed${owed ? `. Please pay the fee at the parish office on or before ${a.when ?? a.schedule}` : ''}.`,
    })
  }
  if (a.status === 'Rejected') steps.push({ title: 'Not approved', at: a.decidedAt, note: 'The parish office couldn’t take this appointment.' })
  if (a.status === 'Cancelled') steps.push({ title: 'Cancelled', at: a.decidedAt, note: 'This appointment was cancelled.' })
  if (a.fee?.status === 'Paid')
    steps.push({ title: 'Fee paid', note: `Payment received${a.fee.official_receipt_no ? ` (OR ${a.fee.official_receipt_no})` : ''}.` })
  return steps
}

/** The appointment fee: pay it at the parish office on or before the appointment. */
function AppointmentPayment({ appointment: a, fee, schedule }: { appointment: Appointment; fee: FeeSummary; schedule: string }) {
  const owed = fee.status === 'Unpaid' || fee.status === 'Partially paid'
  const st = payStatus[fee.status]
  const amount = fee.discount > 0 ? `${pesos.format(fee.payable)} (reduced from ${pesos.format(fee.assessed)})` : pesos.format(fee.payable)
  const rows: Array<[string, ReactNode]> = [
    ['Fee', fee.status === 'Waived' ? `${pesos.format(fee.assessed)} · Waived` : amount],
    ['Payment status', <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.className}`}>{st.label}</span>],
    ['Payment method', 'Over-the-counter (at the parish office)'],
    ['Due on / appointment', `On or before ${schedule}`],
  ]
  if (fee.status === 'Partially paid') rows.push(['Left to pay', pesos.format(fee.balance)])
  if (fee.official_receipt_no) rows.push(['Official receipt', `OR ${fee.official_receipt_no}`])

  return (
    <>
      {a.status === 'Approved' && owed && (
        <section aria-labelledby="pay-appointment" className="flex gap-4 rounded-2xl border border-gold bg-gold-soft p-5 sm:p-6">
          <Icon name="calendar" className="size-6 shrink-0 text-brown" />
          <div className="min-w-0">
            <h3 id="pay-appointment" className="font-serif text-xl font-semibold text-stone-900">
              Church payment appointment
            </h3>
            <p className="mt-1 text-stone-800">Please go to {parish.name} and settle the fee on or before your scheduled appointment.</p>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ['Appointment', schedule],
                  ['Pay at', `Parish Office (${parish.shortName})`],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm font-semibold text-stone-600">{k}</dt>
                  <dd className="mt-0.5 font-semibold text-stone-900">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      <Card level="h3" title="Payment details">
        <dl className="divide-y divide-stone-100 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 px-5 py-3">
              <dt className="text-stone-500">{label}</dt>
              <dd className="text-right font-medium text-stone-800">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {owed && (
        <Card level="h3" title="Payment instructions">
          <ol className="list-decimal space-y-1.5 py-5 pr-5 pl-10 text-sm text-stone-800">
            <li>Go to the parish office on or before your appointment{a.status === 'Pending' ? ', once it is confirmed' : ''}.</li>
            <li>
              Bring a valid ID and your reference number (<span className="font-mono font-semibold">{a.reference}</span>).
            </li>
            <li>Settle the fee of {pesos.format(fee.balance)}.</li>
            <li>Keep your official receipt and show it on the day of your appointment.</li>
          </ol>
        </Card>
      )}
    </>
  )
}
