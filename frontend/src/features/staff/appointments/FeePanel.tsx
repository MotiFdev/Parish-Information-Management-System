import { useState, type FormEvent } from 'react'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { btnPrimary, btnSecondary, inputClass } from '../../../components/ui/styles'
import { feeLine, pesos, type FeeSummary } from '../../fees/feesApi'
import type { PaymentInput } from './appointmentsApi'

type Errors = Partial<Record<keyof PaymentInput, string>>

const statusStyle: Record<FeeSummary['status'], string> = {
  'No fee': 'bg-stone-100 text-stone-700',
  Unpaid: 'bg-gold-soft text-brown',
  'Partially paid': 'bg-gold-soft text-brown',
  Paid: 'bg-forest-soft text-forest',
  Waived: 'bg-stone-100 text-stone-700',
}

interface Props {
  fee: FeeSummary
  /** Whether payments can still change (pending or approved). */
  editable: boolean
  /** Saves; resolves with field errors when the server refuses. */
  onSave: (p: PaymentInput) => Promise<Errors | void>
}

/**
 * The fee set when it was booked (client revision: "automatic naay amount"),
 * any discount or waiver, and what has been paid. Saving a payment also keeps
 * its line in Offerings.
 */
export function FeePanel({ fee, editable, onSave }: Props) {
  const [open, setOpen] = useState(false)
  const money = (n: number) => (n ? n.toFixed(2) : '')
  const start: PaymentInput = {
    discount: money(fee.discount),
    discountReason: fee.discount_reason ?? '',
    paid: money(fee.paid),
    receipt: fee.official_receipt_no ?? '',
  }
  const [form, setForm] = useState(start)
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)
  const num = (v: string) => Number(v.trim() || '0')
  const payable = Math.max(0, fee.assessed - num(form.discount))

  const set = (k: keyof PaymentInput, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const amount = /^\d+(\.\d{1,2})?$/
    const next: Errors = {
      discount:
        form.discount.trim() && !amount.test(form.discount.trim())
          ? 'Enter an amount like 100 or 100.00.'
          : num(form.discount) > fee.assessed
            ? `The discount can’t be more than ${pesos.format(fee.assessed)}.`
            : undefined,
      discountReason: num(form.discount) > 0 && !form.discountReason.trim() ? 'Say why the fee is reduced or waived.' : undefined,
      paid:
        form.paid.trim() && !amount.test(form.paid.trim())
          ? 'Enter an amount like 500 or 500.00.'
          : num(form.paid) > payable
            ? `That is more than the ${pesos.format(payable)} to pay.`
            : undefined,
      receipt: num(form.paid) > 0 && !form.receipt.trim() ? 'Enter the official receipt (OR) number.' : undefined,
    }
    setErrors(next)
    const first = (Object.keys(next) as Array<keyof PaymentInput>).find((k) => next[k])
    if (first) return document.getElementById(`pay-${first}`)?.focus()
    setSaving(true)
    const refused = await onSave(form).finally(() => setSaving(false))
    if (refused) setErrors(refused)
    else setOpen(false)
  }

  const input = (k: keyof PaymentInput, label: string, opts: { peso?: boolean; hint?: string } = {}) => (
    <Field label={label} htmlFor={`pay-${k}`} error={errors[k]} hint={opts.hint}>
      <div className="relative">
        {opts.peso && <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-stone-500">₱</span>}
        <input
          id={`pay-${k}`}
          inputMode={opts.peso ? 'decimal' : undefined}
          value={form[k]}
          onChange={(e) => set(k, e.target.value)}
          placeholder={opts.peso ? '0.00' : undefined}
          aria-invalid={errors[k] ? true : undefined}
          aria-describedby={errors[k] ? `pay-${k}-error` : opts.hint ? `pay-${k}-hint` : undefined}
          className={`${inputClass} ${opts.peso ? 'pl-8 tabular-nums' : ''}`}
        />
      </div>
    </Field>
  )

  return (
    <div className="rounded-xl border border-stone-200">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <Icon name="wallet" className="size-4.5 shrink-0 text-stone-500" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-stone-900">Fee</p>
          <p className="text-sm text-stone-700 tabular-nums">{feeLine(fee)}</p>
          {fee.discount > 0 && fee.discount_reason && <p className="text-xs text-stone-600">Reduced: {fee.discount_reason}</p>}
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyle[fee.status]}`}>{fee.status}</span>
        {editable && fee.status !== 'No fee' && !open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-forest hover:bg-forest-soft"
          >
            Record payment
          </button>
        )}
      </div>

      {open && (
        <form noValidate onSubmit={submit} aria-label="Record payment" className="space-y-4 border-t border-stone-100 px-4 py-4">
          <p className="text-sm text-stone-700">
            Fee when booked: <span className="font-semibold tabular-nums">{pesos.format(fee.assessed)}</span>. To pay now:{' '}
            <span className="font-semibold tabular-nums">{pesos.format(payable)}</span>.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {input('discount', 'Discount or waiver', { peso: true, hint: 'Leave blank for none.' })}
            {num(form.discount) > 0 ? input('discountReason', 'Reason') : <div className="max-sm:hidden" />}
            {input('paid', 'Total paid so far', { peso: true, hint: 'Everything received, not just today’s payment.' })}
            {num(form.paid) > 0 && input('receipt', 'Official receipt (OR) number')}
          </div>
          <p className="text-xs text-stone-600">A paid amount is also recorded in Offerings, and kept in step if you change it here.</p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setForm(start)
                setErrors({})
              }}
              className={btnSecondary}
            >
              Cancel
            </button>
            {num(form.discount) < fee.assessed && (
              <button
                type="button"
                onClick={() => {
                  set('discount', fee.assessed.toFixed(2))
                  set('paid', '')
                }}
                className={btnSecondary}
              >
                Waive the whole fee
              </button>
            )}
            <button type="submit" disabled={saving} className={`${btnPrimary} disabled:cursor-wait disabled:opacity-70`}>
              {saving ? 'Saving…' : 'Save payment'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
