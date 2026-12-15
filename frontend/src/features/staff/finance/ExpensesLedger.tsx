import { useState } from 'react'
import { useToast } from '../../../components/toast/toastContext'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { ErrorState, LoadingState } from '../../../components/ui/DataState'
import { Icon } from '../../../components/ui/Icon'
import { Pagination } from '../../../components/ui/Pagination'
import { btnPrimary, cardClass } from '../../../components/ui/styles'
import { pesoExact } from '../../priest/reports/reportFormat'
import { ExpenseForm } from './ExpenseForm'
import { deleteExpense, useExpenses, type Expense } from './financeApi'

const PAGE_SIZE = 10
const day = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const dayOf = (d: string) => day.format(new Date(`${d}T12:00:00+08:00`))

interface Props {
  month: string
  monthLabel: string
  funds: { key: string; name: string }[]
  /** Called after any add, edit, or delete so the summary can refresh. */
  onChanged: () => void
}

// The expenses ledger for one month: what was paid out, and from which fund.
export function ExpensesLedger({ month, monthLabel, funds, onChanged }: Props) {
  const { toast } = useToast()
  const { state, reload } = useExpenses(month)
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const [removing, setRemoving] = useState<Expense | null>(null)
  const [busy, setBusy] = useState(false)

  const ledger = typeof state === 'object' ? state : null
  const rows = ledger?.data ?? []
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pageCount - 1)
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)

  const changed = () => {
    reload()
    onChanged()
  }

  const remove = async () => {
    if (!removing) return
    setBusy(true)
    const error = await deleteExpense(removing.id)
    setBusy(false)
    if (error) return toast(error)
    toast(`Deleted “${removing.description}” of ${dayOf(removing.spent_on)}.`)
    setRemoving(null)
    changed()
  }

  return (
    <section aria-labelledby="expenses-title" className={cardClass}>
      <header className="flex flex-col gap-3 border-b border-stone-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="expenses-title" className="font-serif text-xl font-semibold text-stone-900">
            Expenses
          </h2>
          <p className="text-sm text-stone-600">
            {monthLabel} · {ledger ? `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}, ${pesoExact.format(ledger.total)} in all` : 'Everything paid out'}
          </p>
        </div>
        <button type="button" onClick={() => setEditing('new')} disabled={!ledger} className={`${btnPrimary} shrink-0`}>
          <Icon name="plus" className="size-4.5" />
          Record expense
        </button>
      </header>

      {state === 'loading' ? (
        <LoadingState what="the expenses" variant="table" />
      ) : state === 'error' ? (
        <ErrorState what="the expenses" help="If it keeps happening, tell the system administrator." onRetry={reload} />
      ) : rows.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <p className="font-semibold text-stone-800">No expenses recorded in {monthLabel}</p>
          <p className="mt-1 text-sm text-stone-600">Use Record expense to add a bill, salary, or purchase and the fund it came from.</p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-stone-100">
            {shown.map((x) => (
              <li key={x.id} className="flex flex-col gap-2 px-5 py-3 text-sm sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold break-words text-stone-900">{x.description}</span>
                    <span className="text-stone-600">{dayOf(x.spent_on)}</span>
                  </p>
                  <p className="text-stone-700">
                    {x.fund_name}
                    {!x.fund_current && ' (removed fund)'}
                    {x.payee && ` · Paid to ${x.payee}`}
                    {x.reference_no && ` · Ref. ${x.reference_no}`}
                  </p>
                  <p className="text-xs text-stone-600">Recorded by {x.recorded_by ?? 'a former user'}</p>
                </div>
                <p className="font-semibold text-stone-900 tabular-nums sm:w-36 sm:text-right">{pesoExact.format(x.amount)}</p>
                <div className="flex gap-1 max-sm:-ml-3">
                  <button
                    type="button"
                    onClick={() => setEditing(x)}
                    aria-label={`Edit ${x.description}, ${dayOf(x.spent_on)}`}
                    className="grid size-11 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 hover:text-forest"
                  >
                    <Icon name="pencil" className="size-4.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemoving(x)}
                    aria-label={`Delete ${x.description}, ${dayOf(x.spent_on)}`}
                    className="grid size-11 place-items-center rounded-lg text-stone-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <Icon name="close" className="size-4.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={current} pageSize={PAGE_SIZE} total={rows.length} onPage={setPage} noun={['entry', 'entries']} />
        </>
      )}

      <ExpenseForm
        editing={editing}
        funds={funds}
        onClose={() => setEditing(null)}
        onSaved={(x, isNew) => {
          setEditing(null)
          toast(isNew ? `Recorded ${pesoExact.format(x.amount)} from ${x.fund_name}.` : 'Expense updated.')
          if (isNew) setPage(0)
          changed()
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title="Delete this expense?"
        confirmLabel="Delete"
        tone="danger"
        busy={busy}
        busyLabel="Deleting…"
      >
        {removing && (
          <p>
            {removing.description}, {dayOf(removing.spent_on)}, {pesoExact.format(removing.amount)}. Only delete an entry made by mistake; the audit log keeps a
            record of it.
          </p>
        )}
      </ConfirmDialog>
    </section>
  )
}
