import { useState, type FormEvent } from 'react'
import { useToast } from '../../../components/toast/toastContext'
import { ErrorState, LoadingState } from '../../../components/ui/DataState'
import { Field } from '../../../components/ui/Field'
import { Icon } from '../../../components/ui/Icon'
import { btnPrimary, btnSecondary, cardClass, inputClass } from '../../../components/ui/styles'
import { ApiError } from '../../../lib/api'
import { percentText, saveFundAllocation, useFundAllocation, type Fund, type FundAllocationSettings } from '../finance/financeApi'

const MAX_FUNDS = 20

/** Settings > Fund allocation: how collections divide among the parish funds, and the opening balance. */
export function FundAllocationPanel() {
  const { state, reload } = useFundAllocation()

  return (
    <section id="funds" aria-labelledby="funds-title" className={`scroll-mt-24 p-5 sm:p-7 ${cardClass}`}>
      <h2 id="funds-title" className="font-serif text-2xl font-semibold text-stone-900">
        Fund allocation
      </h2>
      <p className="mt-1 text-sm text-stone-600">
        How each month’s collections are divided among the parish funds on the Collections &amp; Funds page. The percentages must add up to exactly 100%.
      </p>
      <div className="mt-5">
        {state === 'error' ? (
          <ErrorState what="the fund allocation" onRetry={reload} />
        ) : state === 'loading' ? (
          <LoadingState what="the fund allocation" variant="form" />
        ) : (
          <AllocationForm key={JSON.stringify(state)} initial={state} />
        )}
      </div>
    </section>
  )
}

/** One row as typed; `id` keeps React rows stable while funds are added and removed. */
interface Row {
  id: string
  key?: string
  name: string
  percent: string
}

const toRows = (funds: Fund[]): Row[] => funds.map((f, i) => ({ id: f.key ?? `new-${i}`, key: f.key, name: f.name, percent: String(Number(f.percent.toFixed(2))) }))
const isAmount = (v: string) => /^\d+(\.\d{1,2})?$/.test(v.trim())

function AllocationForm({ initial }: { initial: FundAllocationSettings }) {
  const { toast } = useToast()
  const start = { rows: toRows(initial.funds), opening: initial.opening_balance.toFixed(2) }
  const [saved, setSaved] = useState(start)
  const [rows, setRows] = useState(start.rows)
  const [opening, setOpening] = useState(start.opening)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [nextId, setNextId] = useState(1)

  const strip = (r: Row[]) => r.map(({ key, name, percent }) => ({ key, name, percent }))
  const dirty = JSON.stringify(strip(rows)) !== JSON.stringify(strip(saved.rows)) || opening !== saved.opening
  // Hundredths of a percent, so 33.33 + 33.33 + 33.34 is exactly 100.
  const hundredths = rows.reduce((s, r) => s + (isAmount(r.percent) ? Math.round(Number(r.percent) * 100) : 0), 0)
  const total = hundredths / 100
  const balanced = hundredths === 10000

  const update = (id: string, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
    setErrors({})
  }

  const add = () => {
    setRows((rs) => [...rs, { id: `added-${nextId}`, name: '', percent: '0' }])
    setNextId((n) => n + 1)
    setErrors({})
    requestAnimationFrame(() => document.getElementById(`fund-name-${rows.length}`)?.focus())
  }

  const restore = () => {
    setRows(toRows(initial.defaults))
    setErrors({})
    toast('Suggested split restored. Save to use it.')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const found: Record<string, string> = {}
    if (!isAmount(opening)) found.opening = 'Enter an amount in pesos, like 150000 or 150000.00.'
    const seen = new Set<string>()
    rows.forEach((r, i) => {
      const name = r.name.trim().toLowerCase()
      if (!name) found[`name-${i}`] = 'Name the fund.'
      else if (seen.has(name)) found[`name-${i}`] = 'Another fund already has this name.'
      seen.add(name)
      if (!isAmount(r.percent) || Number(r.percent) > 100) found[`percent-${i}`] = 'Enter 0 to 100, at most two decimals.'
    })
    if (!found.opening && Object.keys(found).length === 0 && !balanced) found.total = `The percentages add up to ${percentText(total)}. They must total exactly 100%.`
    setErrors(found)
    const first = Object.keys(found)[0]
    if (first) {
      const id = first === 'opening' ? 'fund-opening' : first === 'total' ? 'fund-total' : `fund-${first}`
      return document.getElementById(id)?.focus()
    }
    if (!dirty) return toast('Nothing changed, so there was nothing to save.')
    setSaving(true)
    try {
      const s = await saveFundAllocation(
        rows.map((r) => ({ key: r.key, name: r.name.trim(), percent: Number(r.percent) })),
        Number(opening),
      )
      const next = { rows: toRows(s.funds), opening: s.opening_balance.toFixed(2) }
      setSaved(next)
      setRows(next.rows)
      setOpening(next.opening)
      toast('Fund allocation saved.')
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        const server: Record<string, string> = {}
        const take = (field: string, as: string) => {
          const message = err.field(field)
          if (message) server[as] = message
        }
        take('opening_balance', 'opening')
        take('funds', 'total')
        rows.forEach((_, i) => {
          take(`funds.${i}.name`, `name-${i}`)
          take(`funds.${i}.percent`, `percent-${i}`)
        })
        setErrors(Object.keys(server).length ? server : { total: 'Couldn’t save the allocation. Check the funds and try again.' })
      } else {
        toast(err instanceof ApiError ? err.message : 'Couldn’t save the allocation. Try again.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form noValidate onSubmit={submit}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <caption className="sr-only">Funds and their share of collections</caption>
          <thead>
            <tr className="text-left text-stone-600">
              <th scope="col" className="pb-2 font-medium">
                Fund
              </th>
              <th scope="col" className="w-32 pb-2 pl-3 font-medium">
                Share (%)
              </th>
              <th scope="col" className="w-12 pb-2">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="align-top">
                <td className="py-1.5">
                  <input
                    id={`fund-name-${i}`}
                    value={r.name}
                    maxLength={80}
                    onChange={(e) => update(r.id, { name: e.target.value })}
                    aria-label={`Fund ${i + 1} name`}
                    aria-invalid={errors[`name-${i}`] ? true : undefined}
                    aria-describedby={errors[`name-${i}`] ? `fund-name-${i}-error` : undefined}
                    className={inputClass}
                  />
                  {errors[`name-${i}`] && (
                    <p id={`fund-name-${i}-error`} className="mt-1 text-sm text-red-700">
                      {errors[`name-${i}`]}
                    </p>
                  )}
                </td>
                <td className="py-1.5 pl-3">
                  <div className="relative">
                    <input
                      id={`fund-percent-${i}`}
                      inputMode="decimal"
                      value={r.percent}
                      onChange={(e) => update(r.id, { percent: e.target.value })}
                      aria-label={`${r.name || `Fund ${i + 1}`} share in percent`}
                      aria-invalid={errors[`percent-${i}`] ? true : undefined}
                      aria-describedby={errors[`percent-${i}`] ? `fund-percent-${i}-error` : undefined}
                      className={`${inputClass} pr-8 text-right tabular-nums`}
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-stone-500">%</span>
                  </div>
                  {errors[`percent-${i}`] && (
                    <p id={`fund-percent-${i}-error`} className="mt-1 text-sm text-red-700">
                      {errors[`percent-${i}`]}
                    </p>
                  )}
                </td>
                <td className="py-1.5 pl-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRows((rs) => rs.filter((x) => x.id !== r.id))
                      setErrors({})
                    }}
                    disabled={rows.length === 1}
                    aria-label={`Remove ${r.name || `fund ${i + 1}`}`}
                    className="grid size-11 place-items-center rounded-lg text-stone-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                  >
                    <Icon name="close" className="size-4.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-stone-200">
              <th scope="row" className="pt-3 text-left font-semibold text-stone-900">
                Total
              </th>
              <td className="pt-3 pl-3">
                <p
                  id="fund-total"
                  tabIndex={-1}
                  aria-live="polite"
                  className={`pr-3.5 text-right font-semibold tabular-nums ${balanced ? 'text-forest' : 'text-red-700'}`}
                >
                  {percentText(total)}
                </p>
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {errors.total ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {errors.total}
        </p>
      ) : (
        !balanced && (
          <p className="mt-2 text-sm text-red-700">
            {total < 100 ? `${percentText(100 - total)} is not yet given to a fund.` : `${percentText(total - 100)} over 100%. Lower a share.`}
          </p>
        )
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={add} disabled={rows.length >= MAX_FUNDS} className={btnSecondary}>
          <Icon name="plus" className="size-4.5" />
          Add a fund
        </button>
        <button type="button" onClick={restore} className={btnSecondary}>
          Restore the suggested split
        </button>
      </div>
      <p className="mt-2 text-sm text-stone-600">
        Removing a fund keeps its past expenses; they still show under the fund’s old name. Renaming a fund keeps its expenses with it.
      </p>

      <Field
        label="Opening fund balance (₱)"
        htmlFor="fund-opening"
        error={errors.opening}
        hint="Money on hand before the first offering and expense were recorded here. The total fund balance starts from it."
        className="mt-6 sm:w-80"
      >
        <input
          id="fund-opening"
          inputMode="decimal"
          value={opening}
          onChange={(e) => {
            setOpening(e.target.value)
            setErrors({})
          }}
          aria-invalid={errors.opening ? true : undefined}
          aria-describedby={errors.opening ? 'fund-opening-error' : 'fund-opening-hint'}
          className={`${inputClass} tabular-nums`}
        />
      </Field>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-stone-100 pt-5">
        {dirty && <p className="mr-auto text-sm text-brown">You have unsaved changes.</p>}
        <button type="submit" disabled={saving} className={btnPrimary}>
          {saving ? 'Saving…' : 'Save allocation'}
        </button>
      </div>
    </form>
  )
}
