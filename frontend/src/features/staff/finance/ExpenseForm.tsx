import { useState, type FormEvent } from 'react'
import { Dialog } from '../../../components/ui/Dialog'
import { Field } from '../../../components/ui/Field'
import { btnPrimary, btnSecondary, inputClass } from '../../../components/ui/styles'
import { fileProblem, MAX_UPLOAD_MB } from '../../../lib/upload'
import { todayKey } from '../reports/staffReports'
import { addReceipt, saveExpense, type Expense, type ExpenseInput } from './financeApi'

interface Props {
  /** 'new', an entry to edit, or null when closed. */
  editing: Expense | 'new' | null
  /** The funds new entries can be charged to. */
  funds: { key: string; name: string }[]
  /** Suggestions for "Authorized by": the parish priests on the system. */
  approvers: string[]
  onClose: () => void
  /** `problems` lists receipts that could not be uploaded. */
  onSaved: (expense: Expense, isNew: boolean, problems: string[]) => void
}

export function ExpenseForm({ editing, funds, approvers, onClose, onSaved }: Props) {
  return (
    <Dialog open={editing !== null} onClose={onClose} labelledBy="expense-title">
      {editing && <Form key={editing === 'new' ? 'new' : editing.id} editing={editing} funds={funds} approvers={approvers} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  )
}

type Errors = Partial<Record<keyof ExpenseInput, string>>

function Form({ editing, funds, approvers, onClose, onSaved }: Props & { editing: Expense | 'new' }) {
  const existing = editing === 'new' ? null : editing
  const [values, setValues] = useState<ExpenseInput>({
    fund_key: existing?.fund_key ?? '',
    description: existing?.description ?? '',
    payee: existing?.payee ?? '',
    reference_no: existing?.reference_no ?? '',
    approved_by: existing?.approved_by ?? (approvers.length === 1 ? approvers[0] : ''),
    amount: existing ? existing.amount.toFixed(2) : '',
    spent_on: existing?.spent_on ?? todayKey(),
  })
  const [errors, setErrors] = useState<Errors>({})
  const [files, setFiles] = useState<File[]>([])
  const [fileError, setFileError] = useState<string>()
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
      approved_by: values.approved_by.trim() ? undefined : 'Enter who authorized this disbursement.',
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
    if ('expense' in result) {
      let saved = result.expense
      const problems: string[] = []
      for (const file of files) {
        const uploaded = await addReceipt(saved.id, file)
        if ('expense' in uploaded) saved = uploaded.expense
        else problems.push(`${file.name}: ${uploaded.message}`)
      }
      setBusy(false)
      return onSaved(saved, !existing, problems)
    }
    setBusy(false)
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
          {existing ? 'Edit disbursement' : 'Record a disbursement'}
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
          <Field label="Amount spent (₱)" htmlFor="expense-amount" required error={errors.amount}>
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
          <Field label="Date of disbursement" htmlFor="expense-spent_on" required error={errors.spent_on}>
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
        <Field label="Authorized by" htmlFor="expense-approved_by" required error={errors.approved_by} hint="The person who approved this payment, such as the parish priest.">
          <input
            id="expense-approved_by"
            list="expense-approvers"
            value={values.approved_by}
            onChange={(e) => set('approved_by')(e.target.value)}
            maxLength={120}
            autoComplete="off"
            {...a11y('approved_by', true)}
            className={inputClass}
          />
          <datalist id="expense-approvers">
            {approvers.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </Field>
        <Field
          label="Receipts or supporting documents"
          htmlFor="expense-files"
          error={fileError}
          hint={`Optional. PDF, JPG, or PNG, up to ${MAX_UPLOAD_MB} MB each.${existing ? ' These are added to the receipts already kept.' : ''}`}
        >
          <input
            id="expense-files"
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={(e) => {
              const chosen = Array.from(e.target.files ?? [])
              const problem = chosen.map((f) => fileProblem(f) && `${f.name}: ${fileProblem(f)}`).find(Boolean)
              setFileError(problem || undefined)
              setFiles(problem ? [] : chosen)
            }}
            aria-invalid={fileError ? true : undefined}
            aria-describedby={fileError ? 'expense-files-error' : 'expense-files-hint'}
            className="block w-full text-sm text-stone-700 file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-forest-soft file:px-4 file:font-semibold file:text-forest"
          />
        </Field>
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
          {busy ? 'Saving…' : existing ? 'Save changes' : 'Record disbursement'}
        </button>
      </div>
    </form>
  )
}
