import { useState } from 'react'
import { useToast } from '../../components/toast/toastContext'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { ErrorState, LoadingState } from '../../components/ui/DataState'
import { Icon } from '../../components/ui/Icon'
import { Pagination } from '../../components/ui/Pagination'
import { btnPrimary, cardClass } from '../../components/ui/styles'
import { pesoExact } from '../priest/reports/reportFormat'
import { deleteOffering, setVerified, useOfferings, type Offering } from './offeringsApi'
import { OfferingForm } from './OfferingForm'

const PAGE_SIZE = 10
const day = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const dayOf = (d: string) => day.format(new Date(`${d}T12:00:00+08:00`))
const percent = (p: number) => `${Number(p.toFixed(2))}%`

interface Props {
  /** Month range, 'YYYY-MM'. */
  from: string
  to: string
  /** Shown under the heading, e.g. "November 2025 to November 2026". */
  period?: string
  /** Called after any change, so a report built on the ledger can refresh. */
  onChanged?: () => void
  className?: string
}

const iconButton = 'grid size-11 place-items-center rounded-lg text-stone-600 disabled:opacity-50'

// Collection records: what the parish received, entry by entry. Staff and the
// priest record and correct entries; a second person verifies each one, which
// fixes its split among the funds and locks it.
export function OfferingsLedger({ from, to, period, onChanged, className = '' }: Props) {
  const { toast } = useToast()
  const { state, reload } = useOfferings(from, to)
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<Offering | 'new' | null>(null)
  const [removing, setRemoving] = useState<Offering | null>(null)
  const [verifying, setVerifying] = useState<{ offering: Offering; verify: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const ledger = typeof state === 'object' ? state : null
  const rows = ledger?.data ?? []
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pageCount - 1)
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const unverified = rows.filter((o) => !o.verified_at)

  const changed = () => {
    reload()
    onChanged?.()
  }

  const remove = async () => {
    if (!removing) return
    setBusy(true)
    const error = await deleteOffering(removing.id)
    setBusy(false)
    if (error) return toast(error)
    toast(`Deleted the ${removing.category.toLowerCase()} of ${dayOf(removing.received_on)}.`)
    setRemoving(null)
    changed()
  }

  const verify = async () => {
    if (!verifying) return
    setBusy(true)
    const result = await setVerified(verifying.offering.id, verifying.verify)
    setBusy(false)
    if ('message' in result) return toast(result.message)
    toast(verifying.verify ? `Verified. ${pesoExact.format(result.offering.amount)} is now divided among the funds.` : 'Reopened. It can be corrected, then verified again.')
    setVerifying(null)
    changed()
  }

  return (
    <section aria-labelledby="ledger-title" className={`${cardClass} ${className}`}>
      <header className="flex flex-col gap-3 border-b border-stone-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="ledger-title" className="font-serif text-xl font-semibold text-stone-900">
            Collection records
          </h2>
          <p className="text-sm text-stone-600">
            {period ? `${period} · ` : ''}
            {ledger
              ? `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}, ${pesoExact.format(ledger.total)} in all${unverified.length ? ` · ${unverified.length} not verified yet` : ''}`
              : 'Every collection, offering, and fee received'}
          </p>
        </div>
        <button type="button" onClick={() => setEditing('new')} disabled={!ledger} className={`${btnPrimary} shrink-0`}>
          <Icon name="plus" className="size-4.5" />
          Record collection
        </button>
      </header>

      {state === 'loading' ? (
        <LoadingState what="the collection records" variant="table" />
      ) : state === 'error' ? (
        <ErrorState what="the collection records" help="If it keeps happening, tell the system administrator." onRetry={reload} />
      ) : rows.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <p className="font-semibold text-stone-800">No collections recorded in this period</p>
          <p className="mt-1 text-sm text-stone-600">Use Record collection to add a Sunday or special collection, a Mass intention, a fee, or a donation.</p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-stone-100">
            {shown.map((o) => {
              const locked = Boolean(o.verified_at)
              return (
                <li key={o.id} className="px-5 py-3 text-sm">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-semibold text-stone-900">{o.category}</span>
                        <span className="text-stone-600">{dayOf(o.received_on)}</span>
                        {locked ? (
                          <span className="rounded-full bg-forest-soft px-2 py-0.5 text-xs font-semibold text-forest">Verified</span>
                        ) : (
                          <span className="rounded-full bg-gold-soft px-2 py-0.5 text-xs font-semibold text-brown">Not verified</span>
                        )}
                      </p>
                      {o.description && <p className="break-words text-stone-700">{o.description}</p>}
                      <p className="text-xs text-stone-600">
                        Recorded by {o.recorded_by ?? 'a former user'}
                        {locked && ` · Verified by ${o.verified_by ?? 'a former user'}`}
                        {o.appointment_reference && ` · From appointment ${o.appointment_reference}`}
                        {o.request_reference && ` · From record request ${o.request_reference}`}
                      </p>
                    </div>
                    <p className="font-semibold text-stone-900 tabular-nums sm:w-36 sm:text-right">{pesoExact.format(o.amount)}</p>
                    <div className="flex gap-1 max-sm:-ml-3">
                      {o.can_verify && (
                        <button
                          type="button"
                          onClick={() => setVerifying({ offering: o, verify: true })}
                          aria-label={`Verify ${o.category}, ${dayOf(o.received_on)}`}
                          className={`${iconButton} hover:bg-forest-soft hover:text-forest`}
                        >
                          <Icon name="check" className="size-4.5" />
                        </button>
                      )}
                      {o.can_reopen && (
                        <button
                          type="button"
                          onClick={() => setVerifying({ offering: o, verify: false })}
                          aria-label={`Reopen ${o.category}, ${dayOf(o.received_on)} for correction`}
                          className={`${iconButton} hover:bg-gold-soft hover:text-brown`}
                        >
                          <Icon name="refresh" className="size-4.5" />
                        </button>
                      )}
                      {!locked && !o.appointment_reference && !o.request_reference && (
                        <>
                          <button
                            type="button"
                            onClick={() => setEditing(o)}
                            aria-label={`Edit ${o.category}, ${dayOf(o.received_on)}`}
                            className={`${iconButton} hover:bg-stone-100 hover:text-forest`}
                          >
                            <Icon name="pencil" className="size-4.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRemoving(o)}
                            aria-label={`Delete ${o.category}, ${dayOf(o.received_on)}`}
                            className={`${iconButton} hover:bg-red-50 hover:text-red-700`}
                          >
                            <Icon name="close" className="size-4.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <details className="mt-1.5 group">
                    <summary className="inline-flex min-h-8 cursor-pointer items-center text-xs font-semibold text-forest">
                      Allocation breakdown{locked ? '' : ' (preview until verified)'}
                    </summary>
                    <dl className="mt-1 grid gap-x-6 gap-y-1 rounded-lg bg-ivory/60 px-3 py-2 text-xs sm:grid-cols-2">
                      {o.breakdown.map((b) => (
                        <div key={b.fund_key} className="flex justify-between gap-3">
                          <dt className="text-stone-700">
                            {b.fund_name} <span className="text-stone-500">({percent(b.percent)})</span>
                          </dt>
                          <dd className="font-semibold text-stone-900 tabular-nums">{pesoExact.format(b.amount)}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </li>
              )
            })}
          </ul>
          <Pagination page={current} pageSize={PAGE_SIZE} total={rows.length} onPage={setPage} noun={['entry', 'entries']} />
        </>
      )}

      <OfferingForm
        editing={editing}
        categories={ledger?.categories ?? []}
        onClose={() => setEditing(null)}
        onSaved={(o, isNew) => {
          setEditing(null)
          toast(isNew ? `Recorded ${pesoExact.format(o.amount)} for ${o.category.toLowerCase()} on ${dayOf(o.received_on)}. Someone else verifies it next.` : 'Collection updated.')
          if (isNew) setPage(0)
          changed()
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title="Delete this collection?"
        confirmLabel="Delete"
        tone="danger"
        busy={busy}
        busyLabel="Deleting…"
      >
        {removing && (
          <p>
            {removing.category}, {dayOf(removing.received_on)}, {pesoExact.format(removing.amount)}. Only delete an entry made by mistake; the audit log keeps a
            record of it.
          </p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={verifying !== null}
        onClose={() => setVerifying(null)}
        onConfirm={verify}
        title={verifying?.verify === false ? 'Reopen this collection?' : 'Verify this collection?'}
        confirmLabel={verifying?.verify === false ? 'Reopen' : 'Verify'}
        busy={busy}
        busyLabel="Saving…"
      >
        {verifying &&
          (verifying.verify ? (
            <p>
              You counted or checked {pesoExact.format(verifying.offering.amount)} for {verifying.offering.category.toLowerCase()} on{' '}
              {dayOf(verifying.offering.received_on)}. It is divided among the funds by the current percentages, and the entry is locked.
            </p>
          ) : (
            <p>
              Its split is taken out of the funds and it can be edited again. Someone other than the person who recorded it verifies it again afterwards.
            </p>
          ))}
      </ConfirmDialog>
    </section>
  )
}
