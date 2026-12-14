import { useState, type ReactNode } from 'react'
import { Icon } from '../../../components/ui/Icon'
import type { PaymentInput } from './appointmentsApi'
import { holdsTime, placeLine, timeRange, type Appointment } from './appointmentsData'
import { FeePanel } from './FeePanel'
import { whenOf } from './calendarDates'

const banner: Record<Appointment['status'], { title: string; className: string; icon: 'clock' | 'check' | 'xCircle' }> = {
  Pending: { title: 'Waiting for review', className: 'bg-gold-soft text-brown', icon: 'clock' },
  Approved: { title: 'Approved', className: 'bg-forest-soft text-forest', icon: 'check' },
  Rejected: { title: 'Rejected', className: 'bg-red-50 text-red-800', icon: 'xCircle' },
  Cancelled: { title: 'Cancelled', className: 'bg-stone-100 text-stone-700', icon: 'xCircle' },
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-stone-600">{label}</dt>
      <dd className="font-medium break-words text-stone-900">{children}</dd>
    </div>
  )
}

interface Props {
  appointment: Appointment
  /** Saves the received requirement keys; rejects when the server refuses. */
  onRequirements: (received: string[]) => Promise<void>
  /** Saves the discount and payment; resolves with field errors when refused. */
  onPayment: (p: PaymentInput) => Promise<Partial<Record<keyof PaymentInput, string>> | void>
}

/**
 * Where an appointment stands, in full: what a waiting request still needs, or
 * who confirmed an approved one, when, and who leads it. Replaces the bare
 * status label (client revision: "dapat naay details… dli kay approved ra").
 */
export function StatusDetails({ appointment: a, onRequirements, onPayment }: Props) {
  const [saving, setSaving] = useState<string | null>(null)
  const requirements = a.requirements ?? []
  const missing = requirements.filter((r) => !r.received)
  const editable = holdsTime(a)
  const decided = a.decidedAt ? `${a.decidedBy ?? 'Parish office'} · ${whenOf(a.decidedAt)}` : 'Not recorded'
  const b = banner[a.status]

  const toggle = async (key: string) => {
    if (saving) return
    setSaving(key)
    const received = requirements.filter((r) => (r.key === key ? !r.received : r.received)).map((r) => r.key)
    await onRequirements(received).finally(() => setSaving(null))
  }

  return (
    <section aria-labelledby="status-title" className="border-b border-stone-100">
      <div className={`flex items-center gap-2 px-5 py-3 ${b.className}`}>
        <Icon name={b.icon} className="size-5 shrink-0" />
        <h3 id="status-title" className="font-semibold">
          {b.title}
        </h3>
        {a.reference && <span className="ml-auto font-mono text-sm">{a.reference}</span>}
      </div>

      <div className="space-y-4 px-5 py-5">
        <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
          {a.status === 'Approved' ? (
            <>
              <Row label="Confirmed schedule">{timeRange(a)}</Row>
              <Row label="Presiding">{a.assigned ?? 'Not assigned yet'}</Row>
              <Row label="Venue">{placeLine(a)}</Row>
              <Row label="Approved by">{decided}</Row>
            </>
          ) : a.status === 'Pending' ? (
            <>
              <Row label="Requested time">{timeRange(a)}</Row>
              <Row label="Submitted">{whenOf(a.requestedAt)}</Row>
              <Row label="Venue">{placeLine(a)}</Row>
              <Row label="Assigned to">{a.assigned ?? 'Chosen when approved'}</Row>
            </>
          ) : (
            <>
              <Row label="Requested time">{timeRange(a)}</Row>
              <Row label="Submitted">{whenOf(a.requestedAt)}</Row>
              <Row label={a.status === 'Rejected' ? 'Rejected by' : 'Decided by'}>{decided}</Row>
            </>
          )}
        </dl>

        {a.status === 'Rejected' && a.rejectionReason && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            <span className="font-semibold">Reason given:</span> {a.rejectionReason}
          </p>
        )}
        {a.remarks && (
          <p className="rounded-lg bg-ivory px-3 py-2 text-sm text-stone-800">
            <span className="font-semibold">Told the requester:</span> {a.remarks}
          </p>
        )}

        {a.fee && a.status !== 'Rejected' && a.status !== 'Cancelled' && (
          <FeePanel key={JSON.stringify(a.fee)} fee={a.fee} editable={editable} onSave={onPayment} />
        )}

        {requirements.length > 0 && (
          <fieldset>
            <legend className="text-sm font-semibold text-stone-900">
              Requirements{' '}
              <span className="font-normal text-stone-600">
                · {requirements.length - missing.length} of {requirements.length} received
              </span>
            </legend>
            <p className="mt-0.5 text-sm text-stone-600">
              {editable ? 'Tick each one as it arrives. The requester sees what is still missing.' : 'As recorded when the request was decided.'}
            </p>
            <ul className="mt-2 space-y-1">
              {requirements.map((r) => (
                <li key={r.key}>
                  <label className={`flex min-h-11 items-start gap-3 rounded-lg px-2 py-2 text-sm ${editable ? 'cursor-pointer hover:bg-ivory' : ''}`}>
                    <input
                      type="checkbox"
                      checked={r.received}
                      disabled={!editable || saving !== null}
                      onChange={() => void toggle(r.key)}
                      className="mt-0.5 size-4.5 shrink-0 accent-forest"
                    />
                    <span className={r.received ? 'text-stone-900' : 'text-stone-800'}>
                      {r.label}
                      {saving === r.key && <span className="ml-2 text-stone-500">Saving…</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        {a.status === 'Pending' && (
          <p className="flex gap-2 rounded-lg bg-ivory px-3 py-2 text-sm text-stone-800">
            <Icon name="arrowRight" className="mt-0.5 size-4 shrink-0 text-stone-500" />
            {missing.length
              ? `Still waiting on ${missing.length} requirement${missing.length === 1 ? '' : 's'}. You can approve now or wait for them to arrive.`
              : 'Next: approve and assign who leads it, reschedule, or reject with a reason.'}
          </p>
        )}

        {a.status === 'Approved' && (a.preparation?.length ?? 0) > 0 && (
          <div>
            <h4 className="text-sm font-semibold text-stone-900">Reminders the requester sees</h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-stone-800">
              {a.preparation!.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
