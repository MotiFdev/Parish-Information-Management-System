import { useState } from 'react'
import { DocumentViewer, type ViewableFile } from '../../../components/DocumentViewer'
import { useToast } from '../../../components/toast/toastContext'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { ErrorState, LoadingState } from '../../../components/ui/DataState'
import { Icon } from '../../../components/ui/Icon'
import { Pagination } from '../../../components/ui/Pagination'
import { btnPrimary, cardClass } from '../../../components/ui/styles'
import { fileProblem } from '../../../lib/upload'
import { pesoExact } from '../../priest/reports/reportFormat'
import { ExpenseForm } from './ExpenseForm'
import { addReceipt, deleteExpense, receiptLink, removeReceipt, useExpenses, type Expense, type FinancePortal, type Receipt } from './financeApi'

const PAGE_SIZE = 10
const day = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const dayOf = (d: string) => day.format(new Date(`${d}T12:00:00+08:00`))

interface Props {
  month: string
  monthLabel: string
  funds: { key: string; name: string }[]
  /** Called after any change so the figures around it can refresh. */
  onChanged: () => void
  /** The priest's portal shows the entries and receipts without changing them. */
  portal?: FinancePortal
}

// Disbursements for one month: what was paid out, from which fund, who
// authorized it, and the receipts that support it.
export function ExpensesLedger({ month, monthLabel, funds, onChanged, portal = 'secretary' }: Props) {
  const { toast } = useToast()
  const { state, reload } = useExpenses(month, portal)
  const readOnly = portal === 'priest'
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const [removing, setRemoving] = useState<Expense | null>(null)
  const [removingReceipt, setRemovingReceipt] = useState<{ expense: Expense; receipt: Receipt } | null>(null)
  const [viewing, setViewing] = useState<ViewableFile | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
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

  const view = async (x: Expense, r: Receipt) => {
    const base = { label: 'Receipt', file: r.file_name, note: x.description }
    setViewing({ ...base, loading: true })
    try {
      const url = await receiptLink(x.id, r.id, portal)
      setViewing((v) => (v?.file === r.file_name ? { ...base, url } : v))
    } catch {
      setViewing((v) => (v?.file === r.file_name ? { ...base, error: 'The file could not be opened. Close this and try again.' } : v))
    }
  }

  const upload = async (x: Expense, file: File) => {
    const problem = fileProblem(file)
    if (problem) return toast(problem)
    setUploading(x.id)
    const result = await addReceipt(x.id, file)
    setUploading(null)
    if ('message' in result) return toast(result.message)
    toast(`Added ${file.name} to “${x.description}”.`)
    reload()
  }

  const dropReceipt = async () => {
    if (!removingReceipt) return
    setBusy(true)
    const result = await removeReceipt(removingReceipt.expense.id, removingReceipt.receipt.id)
    setBusy(false)
    if ('message' in result) return toast(result.message)
    toast(`Removed ${removingReceipt.receipt.file_name}.`)
    setRemovingReceipt(null)
    reload()
  }

  return (
    <section aria-labelledby="expenses-title" className={cardClass}>
      <header className="flex flex-col gap-3 border-b border-stone-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="expenses-title" className="font-serif text-xl font-semibold text-stone-900">
            Disbursements
          </h2>
          <p className="text-sm text-stone-600">
            {monthLabel} ·{' '}
            {ledger ? `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}, ${pesoExact.format(ledger.total)} in all` : 'Everything paid out'}
          </p>
        </div>
        {!readOnly && (
          <button type="button" onClick={() => setEditing('new')} disabled={!ledger || funds.length === 0} className={`${btnPrimary} shrink-0`}>
            <Icon name="plus" className="size-4.5" />
            Record disbursement
          </button>
        )}
      </header>

      {state === 'loading' ? (
        <LoadingState what="the disbursements" variant="table" />
      ) : state === 'error' ? (
        <ErrorState what="the disbursements" help="If it keeps happening, tell the system administrator." onRetry={reload} />
      ) : rows.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <p className="font-semibold text-stone-800">No disbursements recorded in {monthLabel}</p>
          <p className="mt-1 text-sm text-stone-600">
            {readOnly
              ? 'The parish office records each payment here as it is made.'
              : 'Use Record disbursement to add a bill, salary, or purchase, the fund it came from, and its receipt.'}
          </p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-stone-100">
            {shown.map((x) => (
              <li key={x.id} className="flex flex-col gap-2 px-5 py-3 text-sm sm:flex-row sm:items-start sm:gap-4">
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
                  <p className="text-xs text-stone-600">
                    Authorized by {x.approved_by ?? 'not recorded'} · Recorded by {x.recorded_by ?? 'a former user'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {x.receipts.length === 0 && <span className="text-xs font-semibold text-brown">No receipt kept yet</span>}
                    {x.receipts.map((r) => (
                      <span key={r.id} className="inline-flex items-center rounded-full border border-stone-200 bg-white text-xs">
                        <button
                          type="button"
                          onClick={() => view(x, r)}
                          className={`inline-flex min-h-8 items-center gap-1 pl-2.5 text-forest hover:underline ${readOnly ? 'rounded-full pr-2.5' : 'rounded-l-full pr-1'}`}
                        >
                          <Icon name="paperclip" className="size-3.5" />
                          <span className="max-w-40 truncate">{r.file_name}</span>
                        </button>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => setRemovingReceipt({ expense: x, receipt: r })}
                            aria-label={`Remove ${r.file_name}`}
                            className="grid size-8 place-items-center rounded-r-full text-stone-500 hover:bg-red-50 hover:text-red-700"
                          >
                            <Icon name="close" className="size-3.5" />
                          </button>
                        )}
                      </span>
                    ))}
                    {!readOnly && (
                      <label className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-forest hover:bg-forest-soft">
                        <Icon name="upload" className="size-3.5" />
                        {uploading === x.id ? 'Uploading…' : 'Add receipt'}
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="sr-only"
                          disabled={uploading !== null}
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (file) upload(x, file)
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
                <p className="font-semibold text-stone-900 tabular-nums sm:w-36 sm:text-right">{pesoExact.format(x.amount)}</p>
                {!readOnly && (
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
                )}
              </li>
            ))}
          </ul>
          <Pagination page={current} pageSize={PAGE_SIZE} total={rows.length} onPage={setPage} noun={['entry', 'entries']} />
        </>
      )}

      <ExpenseForm
        editing={editing}
        funds={funds}
        approvers={ledger?.approvers ?? []}
        onClose={() => setEditing(null)}
        onSaved={(x, isNew, problems) => {
          setEditing(null)
          toast(
            problems.length
              ? `Saved, but ${problems.length === 1 ? 'a receipt' : `${problems.length} receipts`} could not be uploaded. ${problems[0]}`
              : isNew
                ? `Recorded ${pesoExact.format(x.amount)} from ${x.fund_name}.`
                : 'Disbursement updated.',
          )
          if (isNew) setPage(0)
          changed()
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title="Delete this disbursement?"
        confirmLabel="Delete"
        tone="danger"
        busy={busy}
        busyLabel="Deleting…"
      >
        {removing && (
          <p>
            {removing.description}, {dayOf(removing.spent_on)}, {pesoExact.format(removing.amount)}. Its receipts are deleted too. Only delete an entry made by
            mistake; the audit log keeps a record of it.
          </p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={removingReceipt !== null}
        onClose={() => setRemovingReceipt(null)}
        onConfirm={dropReceipt}
        title="Remove this receipt?"
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        busyLabel="Removing…"
      >
        {removingReceipt && (
          <p>
            {removingReceipt.receipt.file_name} is deleted from “{removingReceipt.expense.description}”. The audit log keeps a record of it.
          </p>
        )}
      </ConfirmDialog>
      <DocumentViewer doc={viewing} onClose={() => setViewing(null)} />
    </section>
  )
}
