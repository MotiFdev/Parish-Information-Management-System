import { useState } from 'react'
import { inputClass } from '../../components/ui/styles'
import { OfferingsLedger } from '../../features/offerings/OfferingsLedger'
import type { FinancePortal } from '../../features/staff/finance/financeApi'
import { financePortals } from '../../features/staff/finance/financePortal'
import { addMonths, thisMonth } from '../../features/staff/reports/staffReports'

const monthLong = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const label = (m: string) => monthLong.format(new Date(`${m}-01T00:00:00Z`))

type Period = 'month' | 'last3' | 'year' | 'last12'
const periods: { value: Period; label: string }[] = [
  { value: 'month', label: 'This month' },
  { value: 'last3', label: 'Last 3 months' },
  { value: 'year', label: 'This year so far' },
  { value: 'last12', label: 'Last 12 months' },
]

const rangeOf = (p: Period) => {
  const now = thisMonth()
  const from = p === 'month' ? now : p === 'last3' ? addMonths(now, -2) : p === 'year' ? `${now.slice(0, 4)}-01` : addMonths(now, -11)
  return { from, to: now }
}

// Collection Records for the parish office. The priest sees the same entries,
// added up, in Reports & Analytics > Financial, and can verify them there.
export default function OfferingsPage({ portal = 'secretary' }: { portal?: FinancePortal }) {
  const cfg = financePortals[portal]
  const Layout = cfg.layout
  const PATH = cfg.paths.collections
  const [period, setPeriod] = useState<Period>('month')
  const { from, to } = rangeOf(period)

  return (
    <Layout activeHref={PATH}>
      <h1 className="font-serif text-4xl font-semibold text-stone-900">Collection Records</h1>
      <p className="mt-1 max-w-2xl text-stone-600">
        {cfg.readOnly
          ? 'Every collection the parish office recorded. Check each one and verify it; a verified collection is divided among the funds and locked. Reopen one to have it corrected.'
          : 'Record each collection as it comes in: Sunday Mass and special collections, Mass intentions, stole and certificate fees, and donations. Someone other than the recorder verifies it, and it is then divided among the funds.'}
      </p>

      <div className="mt-6 sm:w-64">
        <label htmlFor="offerings-period" className="mb-1.5 block text-sm font-medium text-stone-700">
          Period
        </label>
        <select id="offerings-period" value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={inputClass}>
          {periods.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      <OfferingsLedger from={from} to={to} period={from === to ? label(from) : `${label(from)} to ${label(to)}`} className="mt-4" />
    </Layout>
  )
}
