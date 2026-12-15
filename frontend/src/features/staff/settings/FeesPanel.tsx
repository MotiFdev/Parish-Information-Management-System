import { useState, type FormEvent } from 'react'
import { useToast } from '../../../components/toast/toastContext'
import { ErrorState, LoadingState } from '../../../components/ui/DataState'
import { Field } from '../../../components/ui/Field'
import { btnPrimary, cardClass, inputClass } from '../../../components/ui/styles'
import { ApiError } from '../../../lib/api'
import { saveFees, useFees, type ServiceFee } from '../../fees/feesApi'

/** Settings > Fees: the parish fee per appointment type (used for new bookings) and per certificate (used when the office sets a payment appointment). */
export function FeesPanel() {
  const { fees, failed } = useFees(true)

  return (
    <section id="fees" aria-labelledby="fees-title" className={`scroll-mt-24 p-5 sm:p-7 ${cardClass}`}>
      <h2 id="fees-title" className="font-serif text-2xl font-semibold text-stone-900">
        Fees
      </h2>
      <p className="mt-1 text-sm text-stone-600">
        Appointment fees are shown to people as they book and set on each new booking. Certificate fees are set on a record request when you schedule its
        payment. Changing a fee doesn’t change bookings or payment appointments already made. Enter 0 for no fee.
      </p>
      <div className="mt-5">
        {failed ? (
          <ErrorState what="the fees" />
        ) : !fees ? (
          <LoadingState what="the fees" variant="form" />
        ) : (
          <FeesForm key={JSON.stringify(fees)} initial={fees} />
        )}
      </div>
    </section>
  )
}

function FeesForm({ initial }: { initial: ServiceFee[] }) {
  const { toast } = useToast()
  const asText = (list: ServiceFee[]) => Object.fromEntries(list.map((f) => [f.event_type, f.amount.toFixed(2)]))
  const [saved, setSaved] = useState(() => asText(initial))
  const [form, setForm] = useState(saved)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(form) !== JSON.stringify(saved)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const next: Record<string, string> = {}
    for (const f of initial) {
      const v = form[f.event_type].trim()
      if (!/^\d+(\.\d{1,2})?$/.test(v)) next[f.event_type] = 'Enter an amount in pesos, like 500 or 500.00.'
    }
    setErrors(next)
    const first = initial.findIndex((f) => next[f.event_type])
    if (first >= 0) return document.getElementById(`fee-${first}`)?.focus()
    if (!dirty) return toast('Nothing changed, so there was nothing to save.')
    setSaving(true)
    try {
      const fees = await saveFees(initial.map((f) => ({ event_type: f.event_type, amount: Number(form[f.event_type]) })))
      setSaved(asText(fees))
      setForm(asText(fees))
      toast('Fees saved. New bookings and payment appointments use them from now on.')
    } catch (err) {
      toast(err instanceof ApiError && err.status !== 422 ? err.message : 'Couldn’t save the fees. Check the amounts and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form noValidate onSubmit={submit}>
      {(
        [
          ['appointment', 'Appointments'],
          ['certificate', 'Certificates'],
        ] as const
      ).map(([group, heading]) => (
        <fieldset key={group} className="mt-6 first:mt-0">
          <legend className="mb-3 text-sm font-semibold text-stone-900">{heading}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {initial.map((f, i) =>
              (f.group ?? 'appointment') !== group ? null : (
                <Field key={f.event_type} label={f.event_type} htmlFor={`fee-${i}`} error={errors[f.event_type]}>
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-stone-500">₱</span>
                    <input
                      id={`fee-${i}`}
                      inputMode="decimal"
                      value={form[f.event_type]}
                      onChange={(e) => {
                        setForm((x) => ({ ...x, [f.event_type]: e.target.value }))
                        setErrors((x) => ({ ...x, [f.event_type]: '' }))
                      }}
                      aria-invalid={errors[f.event_type] ? true : undefined}
                      aria-describedby={errors[f.event_type] ? `fee-${i}-error` : undefined}
                      className={`${inputClass} pl-8 tabular-nums`}
                    />
                  </div>
                </Field>
              ),
            )}
          </div>
        </fieldset>
      ))}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-stone-100 pt-5">
        {dirty && <p className="mr-auto text-sm text-brown">You have unsaved changes.</p>}
        <button type="submit" disabled={saving} className={btnPrimary}>
          {saving ? 'Saving…' : 'Save fees'}
        </button>
      </div>
    </form>
  )
}
