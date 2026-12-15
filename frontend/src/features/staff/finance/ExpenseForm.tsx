import { useState, type FormEvent } from 'react'
import { Dialog } from '../../../components/ui/Dialog'
import { Field } from '../../../components/ui/Field'
import { btnPrimary, btnSecondary, inputClass } from '../../../components/ui/styles'
import { todayKey } from '../reports/staffReports'
import { saveExpense, type Expense, type ExpenseInput } from './financeApi'

interface Props {
  /** 'new', an entry to edit, or null when closed. */
  editing: Expense | 'new' | null
  /** The funds new entries can be charged to. */
  funds: { key: string; name: string }[]
  onClose: () => void
  onSaved: (expense: Expense, isNew: boolean) => void
}

export function ExpenseForm({ editing, funds, onClose, onSaved }: Props) {
  return (
    <Dialog open={editing !== null} onClose={onClose} labelledBy="expense-title">
      {editing && <Form key={editing === 'new' ? 'new' : editing.id} editing={editing} funds={funds} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  )
}

type Errors = Partial<Record<keyof ExpenseInput, string>>

function Form({ editing, funds, onClose, onSaved }: Props & { editing: Expense | 'new' }) {
  const existing = editing === 'new' ? null : editing
  const [values, setValues] = useState<ExpenseInput>({
    fund_key: existing?.fund_key ?? '',
    description: existing?.description ?? '',
    payee: existing?.payee ?? '',
    reference_no: existing?.reference_no ?? '',
    amount: existing ? existing.amount.toFixed(2) : '',
    spent_on: existing?.spent_on ?? todayKey(),
  })
  const [errors, setErrors] = useState<Errors>({})
  const [message, setMessage] = useState<string>()
  const [busy, setBusy] = useState(false)
  // An entry charged to a fund removed since keeps that fund as a choice.
  const options = existing && !existing.fund_current ? [...funds, { key: existing.fund_key, name: `${existing.fund_name} (removed)` }] : funds

  const set = (k: keyof ExpenseInput) => (v: string) => {
    setValues((s) => ({ ...s, [k]: v }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }

  const check = (): Errors => {
    const amount = Number(values.amount.replace(/[,\s₱]/g, ''))
    return {
      fund_key: values.fund_key ? undefined : 'Choose the fund this was paid from.',
      description: values.description.trim() ? undefined : 'Say what the money was spent on.',
      amount: !values.amount.trim()
        ? 'Enter the amount in pesos.'
        : !Number.isFinite(amount) || amount <= 0
          ? 'Enter an amount above zero, such as 1500 or 1500.50.'
          : undefined,
      spent_on: !values.spent_on ? 'Choose the day it was paid.' : values.spent_on > todayKey() ? 'Choose today or an earlier day.' : undefined,
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const found = check()
    const first = (Object.keys(found) as (keyof ExpenseInput)[]).find((k) => found[k])
    if (first) {
      setErrors(found)
      return document.getElementById(`expense-${first}`)?.focus()
    }
    setBusy(true)
    setMessage(undefined)
    const result = await saveExpense(values, existing?.id)
    setBusy(false)
    if ('expense' in result) return onSaved(result.expense, !existing)
    if ('errors' in result) return setErrors(result.errors)
    setMessage(result.message)
  }

  const a11y = (k: keyof ExpenseInput, hint = false) => ({
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `expense-${k}-error` : hint ? `expense-${k}-hint` : undefined,
  })

  return (
    <form noValidate onSubmit={submit}>
      <div className="space-y-4 px-6 pt-5 pb-4">
        <h2 id="expense-title" className="font-serif text-2xl font-semibold text-stone-900">
          {existing ? 'Edit expense' : 'Record an expense'}
        </h2>
        <Field label="Paid from fund" htmlFor="expense-fund_key" required error={errors.fund_key}>
          <select id="expense-fund_key" value={values.fund_key} onChange={(e) => set('fund_key')(e.target.value)} {...a11y('fund_key')} className={inputClass}>
            <option value="">Choose a fund</option>
            {options.map((f) => (
              <option key={f.key} value={f.key}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What it was for" htmlFor="expense-description" required error={errors.description} hint="For example: Meralco bill for June, or roof repair.">
          <input
            id="expense-description"
            value={values.description}
            onChange={(e) => set('description')(e.target.value)}
            maxLength={255}
            {...a11y('description', true)}
            className={inputClass}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (₱)" htmlFor="expense-amount" required error={errors.amount}>
            <input
              id="expense-amount"
              inputMode="decimal"
              value={values.amount}
              onChange={(e) => set('amount')(e.target.value)}
              placeholder="0.00"
              {...a11y('amount')}
              className={`${inputClass} tabular-nums`}
            />
          </Field>
          <Field label="Date paid" htmlFor="expense-spent_on" required error={errors.spent_on}>
            <input
              id="expense-spent_on"
              type="date"
              max={todayKey()}
              value={values.spent_on}
              onChange={(e) => set('spent_on')(e.target.value)}
              {...a11y('spent_on')}
              className={inputClass}
            />
          </Field>
          <Field label="Paid to" htmlFor="expense-payee" error={errors.payee} hint="Optional.">
            <input id="expense-payee" value={values.payee} onChange={(e) => set('payee')(e.target.value)} maxLength={120} {...a11y('payee', true)} className={inputClass} />
          </Field>
          <Field label="Receipt or voucher no." htmlFor="expense-reference_no" error={errors.reference_no} hint="Optional.">
            <input
              id="expense-reference_no"
              value={values.reference_no}
              onChange={(e) => set('reference_no')(e.target.value)}
              maxLength={60}
              {...a11y('reference_no', true)}
              className={inputClass}
            />
          </Field>
        </div>
        {message && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {message}
          </p>
        )}
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-stone-100 bg-ivory/50 px-6 py-4 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className={btnSecondary}>
          Cancel
        </button>
        <button type="submit" disabled={busy} className={`${btnPrimary} disabled:cursor-wait`}>
          {busy ? 'Saving…' : existing ? 'Save changes' : 'Record expense'}
        </button>
      </div>
    </form>
  )
}
