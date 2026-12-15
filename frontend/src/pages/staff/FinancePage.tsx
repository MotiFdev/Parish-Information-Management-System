import { useState } from 'react'
import { Link } from '../../components/Link'
import { ErrorState, LoadingState } from '../../components/ui/DataState'
import { StatTile } from '../../components/ui/StatTile'
import { cardClass, inputClass } from '../../components/ui/styles'
import { pesoExact } from '../../features/priest/reports/reportFormat'
import { AllocationTable } from '../../features/staff/finance/AllocationTable'
import { ExpensesLedger } from '../../features/staff/finance/ExpensesLedger'
import { useFinance, type FinanceSummary } from '../../features/staff/finance/financeApi'
import { thisMonth } from '../../features/staff/reports/staffReports'
import { StaffLayout } from '../../layouts/StaffLayout'

const PATH = '/secretary/finance'
const monthLong = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const label = (m: string) => monthLong.format(new Date(`${m}-01T00:00:00Z`))

// Collections & Funds: the month's financial summary, how its collections
// divide among the parish funds, and the expenses paid from them. Income is
// entered on the Offerings page; the percentages are set in Settings.
export default function FinancePage() {
  const [month, setMonth] = useState(thisMonth())
  const { state, reload } = useFinance(month)
  // Keep the last summary for this month on screen while it refreshes after an expense changes.
  const [kept, setKept] = useState<FinanceSummary | null>(null)
  if (typeof state === 'object' && state !== kept) setKept(state)
  const summary = typeof state === 'object' ? state : kept?.month === month ? kept : null
  const monthLabel = label(month)
  const funds = summary?.allocation.filter((l) => l.percent !== null).map((l) => ({ key: l.key, name: l.name })) ?? []

  return (
    <StaffLayout activeHref={PATH}>
      <h1 className="font-serif text-4xl font-semibold text-stone-900">Collections &amp; Funds</h1>
      <p className="mt-1 max-w-2xl text-stone-600">
        What came in, what went out, and how each month’s collections divide among the parish funds. Record income on the{' '}
        <Link href="/secretary/offerings" className="font-semibold text-forest underline underline-offset-2">
          Offerings
        </Link>{' '}
        page. All amounts are in Philippine pesos (₱).
      </p>

      <div className="mt-6 sm:w-64">
        <label htmlFor="finance-month" className="mb-1.5 block text-sm font-medium text-stone-700">
          Month
        </label>
        <input
          id="finance-month"
          type="month"
          value={month}
          max={thisMonth()}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
          className={inputClass}
        />
      </div>

      {!summary ? (
        <div className={`${cardClass} mt-4`}>
          {state === 'error' ? (
            <ErrorState what="the financial summary" help="If it keeps happening, tell the system administrator." onRetry={reload} />
          ) : (
            <LoadingState what="the financial summary" variant="grid" />
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              icon="wallet"
              label="Total fund balance"
              value={pesoExact.format(summary.fund_balance)}
              note={`At the end of ${monthLabel}, including the opening balance of ${pesoExact.format(summary.opening_balance)}`}
            />
            <StatTile icon="download" label={`Monthly income (${monthLabel.split(' ')[0]})`} value={pesoExact.format(summary.income)} note="Collections, offerings, and fees" />
            <StatTile icon="upload" label={`Monthly expenses (${monthLabel.split(' ')[0]})`} value={pesoExact.format(summary.expenses)} note="Paid from the funds below" />
            <StatTile
              icon="chart"
              label={summary.net < 0 ? 'Net deficit' : 'Net surplus'}
              value={pesoExact.format(Math.abs(summary.net))}
              note={summary.net < 0 ? 'Spent more than came in this month' : 'Income less expenses this month'}
            />
          </div>

          <AllocationTable lines={summary.allocation} income={summary.income} monthLabel={monthLabel} />

          {summary.income_by_category.length > 0 && (
            <section aria-labelledby="income-title" className={`${cardClass} px-5 py-4`}>
              <h2 id="income-title" className="font-serif text-xl font-semibold text-stone-900">
                Where {monthLabel}’s income came from
              </h2>
              <dl className="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                {summary.income_by_category.map((c) => (
                  <div key={c.category} className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                    <dt className="text-stone-700">{c.category}</dt>
                    <dd className="font-semibold text-stone-900 tabular-nums">{pesoExact.format(c.total)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <ExpensesLedger month={month} monthLabel={monthLabel} funds={funds} onChanged={reload} />
        </div>
      )}
    </StaffLayout>
  )
}
