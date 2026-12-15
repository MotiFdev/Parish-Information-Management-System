import { useState, type FormEvent } from 'react'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { btnPrimary, btnSecondary, inputClass } from '../../../components/ui/styles'
import { ApiError } from '../../../lib/api'
import { feeLine, paymentDay, paymentHours, pesos, type CertificatePayment } from '../../fees/feesApi'

export interface ScheduleInput {
  fee: string
  date: string
  start: string
  end: string
}

export interface PayInput {
  paid: string
  receipt: string
}

type Errors<T> = Partial<Record<keyof T, string>>

const statusStyle: Record<CertificatePayment['fee']['status'], string> = {
  'No fee': 'bg-stone-100 text-stone-700',
  Unpaid: 'bg-gold-soft text-brown',
  'Partially paid': 'bg-gold-soft text-brown',
  Paid: 'bg-forest-soft text-forest',
  Waived: 'bg-stone-100 text-stone-700',
}

const amount = /^\d+(\.\d{1,2})?$/
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

interface Props {
  payment: CertificatePayment
  /** Approved or ready: the appointment and payment can still change. */
  editable: boolean
  busy: boolean
  /** Each rejects with an ApiError; field errors (422) show on the form. */
  onSchedule: (s: ScheduleInput) => Promise<unknown>
  onPay: (p: PayInput) => Promise<unknown>
}

/**
 * The certificate fee on an approved request: the payment appointment the requester
 * sees on their tracking page, then what they paid at the office. A paid amount is
 * also kept as one line in Offerings.
 */
export function RequestPayment({ payment: p, editable, busy, onSchedule, onPay }: Props) {
  const [open, setOpen] = useState<'schedule' | 'pay' | null>(null)
  const paid = p.fee.status === 'Paid'
  const noFee = p.fee.status === 'No fee'

  return (
    <div className="rounded-xl border border-stone-200">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <Icon name="wallet" className="size-4.5 shrink-0 text-stone-500" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="text-stone-700 tabular-nums">{p.fee_set ? feeLine(p.fee) : `${pesos.format(p.fee.payable)} current rate · not set yet`}</p>
          <p className="text-stone-700">
            {p.schedule ? (
              <>
                Pay on <span className="font-semibold text-stone-900">{paymentDay(p.schedule.date)}</span>, {paymentHours(p.schedule.start, p.schedule.end)}
              </>
            ) : (
              'No payment appointment yet'
            )}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyle[p.fee.status]}`}>{p.fee.status}</span>
      </div>

      {editable && !open && (
        <div className="flex flex-wrap gap-2 border-t border-stone-100 px-4 py-3">
          {!paid && (
            <button type="button" onClick={() => setOpen('schedule')} disabled={busy} className={btnSecondary}>
              <Icon name="calendar" className="size-4.5" />
              {p.schedule ? 'Change payment appointment' : 'Set payment appointment'}
            </button>
          )}
          {p.fee_set && !noFee && (
            <button type="button" onClick={() => setOpen('pay')} disabled={busy} className={btnSecondary}>
              Record payment
            </button>
          )}
        </div>
      )}

      {open === 'schedule' && <ScheduleForm payment={p} onCancel={() => setOpen(null)} onSave={(s) => onSchedule(s).then(() => setOpen(null))} />}
      {open === 'pay' && <PayForm payment={p} onCancel={() => setOpen(null)} onSave={(x) => onPay(x).then(() => setOpen(null))} />}
    </div>
  )
}

/** Field errors from a 422, keyed by the form's own field names. */
function fieldErrors<T>(err: unknown, map: Record<keyof T, string>): Errors<T> | null {
  if (!(err instanceof ApiError) || err.status !== 422) return null
  const out: Errors<T> = {}
  for (const k of Object.keys(map) as Array<keyof T>) out[k] = err.field(map[k]) ?? undefined
  return out
}

function ScheduleForm({ payment: p, onCancel, onSave }: { payment: CertificatePayment; onCancel: () => void; onSave: (s: ScheduleInput) => Promise<unknown> }) {
  const [form, setForm] = useState<ScheduleInput>({
    fee: p.fee.payable.toFixed(2),
    date: p.schedule?.date ?? '',
    start: p.schedule?.start ?? '09:00',
    end: p.schedule?.end ?? '11:00',
  })
  const [errors, setErrors] = useState<Errors<ScheduleInput>>({})
  const [saving, setSaving] = useState(false)
  const set = (k: keyof ScheduleInput, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const next: Errors<ScheduleInput> = {
      fee: amount.test(form.fee.trim()) ? undefined : 'Enter the fee in pesos, like 100 or 100.00.',
      date: !form.date ? 'Choose the day to pay.' : form.date < today() ? 'Choose today or a later day.' : undefined,
      start: form.start ? undefined : 'Choose the start time.',
      end: !form.end ? 'Choose the end time.' : form.start && form.end <= form.start ? 'The end time must be after the start time.' : undefined,
    }
    setErrors(next)
    const first = (Object.keys(next) as Array<keyof ScheduleInput>).find((k) => next[k])
    if (first) return document.getElementById(`paysched-${first}`)?.focus()
    setSaving(true)
    try {
      await onSave({ ...form, fee: form.fee.trim() })
    } catch (err) {
      const fields = fieldErrors<ScheduleInput>(err, {
        fee: 'fee',
        date: 'date',
        start: 'start',
        end: 'end',
      })
      if (fields) setErrors(fields)
    } finally {
      setSaving(false)
    }
  }

  const input = (k: keyof ScheduleInput, label: string, type: string, extra: Record<string, string> = {}) => (
    <Field label={label} htmlFor={`paysched-${k}`} error={errors[k]}>
      <div className="relative">
        {k === 'fee' && <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-stone-500">₱</span>}
        <input
          id={`paysched-${k}`}
          type={type}
          inputMode={k === 'fee' ? 'decimal' : undefined}
          value={form[k]}
          onChange={(e) => set(k, e.target.value)}
          aria-invalid={errors[k] ? true : undefined}
          aria-describedby={errors[k] ? `paysched-${k}-error` : undefined}
          className={`${inputClass} ${k === 'fee' ? 'pl-8 tabular-nums' : ''}`}
          {...extra}
        />
      </div>
    </Field>
  )

  return (
    <form noValidate onSubmit={submit} aria-label="Payment appointment" className="space-y-4 border-t border-stone-100 px-4 py-4">
      <p className="text-sm text-stone-700">The requester sees this day and time on their tracking page and is asked to pay at the parish office.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {input('fee', 'Certificate fee', 'text')}
        {input('date', 'Day to pay', 'date', { min: today() })}
        {input('start', 'From', 'time')}
        {input('end', 'Until', 'time')}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className={btnSecondary}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={`${btnPrimary} disabled:cursor-wait disabled:opacity-70`}>
          {saving ? 'Saving…' : 'Save appointment'}
        </button>
      </div>
    </form>
  )
}

function PayForm({ payment: p, onCancel, onSave }: { payment: CertificatePayment; onCancel: () => void; onSave: (x: PayInput) => Promise<unknown> }) {
  const [form, setForm] = useState<PayInput>({
    paid: p.fee.paid ? p.fee.paid.toFixed(2) : p.fee.payable.toFixed(2),
    receipt: p.fee.official_receipt_no ?? '',
  })
  const [errors, setErrors] = useState<Errors<PayInput>>({})
  const [saving, setSaving] = useState(false)
  const num = Number(form.paid.trim() || '0')
  const set = (k: keyof PayInput, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const next: Errors<PayInput> = {
      paid:
        form.paid.trim() && !amount.test(form.paid.trim())
          ? 'Enter an amount like 100 or 100.00.'
          : num > p.fee.payable
            ? `That is more than the ${pesos.format(p.fee.payable)} fee.`
            : undefined,
      receipt: num > 0 && !form.receipt.trim() ? 'Enter the official receipt (OR) number.' : undefined,
    }
    setErrors(next)
    const first = (Object.keys(next) as Array<keyof PayInput>).find((k) => next[k])
    if (first) return document.getElementById(`paycert-${first}`)?.focus()
    setSaving(true)
    try {
      await onSave({ paid: form.paid.trim(), receipt: form.receipt.trim() })
    } catch (err) {
      const fields = fieldErrors<PayInput>(err, {
        paid: 'amount_paid',
        receipt: 'official_receipt_no',
      })
      if (fields) setErrors(fields)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form noValidate onSubmit={submit} aria-label="Record payment" className="space-y-4 border-t border-stone-100 px-4 py-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Total paid so far" htmlFor="paycert-paid" error={errors.paid} hint={`The fee is ${pesos.format(p.fee.payable)}.`}>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-stone-500">₱</span>
            <input
              id="paycert-paid"
              inputMode="decimal"
              value={form.paid}
              onChange={(e) => set('paid', e.target.value)}
              aria-invalid={errors.paid ? true : undefined}
              aria-describedby={errors.paid ? 'paycert-paid-error' : 'paycert-paid-hint'}
              className={`${inputClass} pl-8 tabular-nums`}
            />
          </div>
        </Field>
        {num > 0 && (
          <Field label="Official receipt (OR) number" htmlFor="paycert-receipt" error={errors.receipt}>
            <input
              id="paycert-receipt"
              value={form.receipt}
              onChange={(e) => set('receipt', e.target.value)}
              aria-invalid={errors.receipt ? true : undefined}
              aria-describedby={errors.receipt ? 'paycert-receipt-error' : undefined}
              className={inputClass}
            />
          </Field>
        )}
      </div>
      <p className="text-xs text-stone-600">A paid amount is also recorded in Offerings, and kept in step if you change it here.</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className={btnSecondary}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={`${btnPrimary} disabled:cursor-wait disabled:opacity-70`}>
          {saving ? 'Saving…' : 'Save payment'}
        </button>
      </div>
    </form>
  )
}
