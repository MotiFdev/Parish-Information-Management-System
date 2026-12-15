import { useState } from 'react'
import { ErrorState, LoadingState } from '../../components/ui/DataState'
import { cardClass } from '../../components/ui/styles'
import { AllocationTable } from '../../features/staff/finance/AllocationTable'
import { useFinance } from '../../features/staff/finance/financeApi'
import { monthLabel } from '../../features/staff/finance/monthLabel'
import { MonthPicker } from '../../features/staff/finance/MonthPicker'
import { financePortals } from '../../features/staff/finance/financePortal'
import type { FinancePortal } from '../../features/staff/finance/financeApi'
import { thisMonth } from '../../features/staff/reports/staffReports'


// Fund Allocation: what each fund received from the month's verified
// collections, what was paid out of it, and what it holds now.
export default function FundAllocationPage({ portal = 'secretary' }: { portal?: FinancePortal }) {
  const cfg = financePortals[portal]
  const Layout = cfg.layout
  const PATH = cfg.paths.allocation
  const [month, setMonth] = useState(thisMonth())
  const { state, reload } = useFinance(month, portal)
  const summary = typeof state === 'object' ? state : null

  return (
    <Layout activeHref={PATH}>
      <h1 className="font-serif text-4xl font-semibold text-stone-900">Fund Allocation</h1>
      <p className="mt-1 max-w-2xl text-stone-600">
        Each fund’s share of the month’s verified collections, the actual amount spent from it, and what remains. Unspent money stays in the fund for the
        months after.
      </p>

      <div className="mt-6">
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      <div className="mt-4">
        {summary ? (
          <AllocationTable lines={summary.allocation} unallocated={summary.unallocated} periodLabel={monthLabel(month)} settingsHref={cfg.settings} />
        ) : (
          <div className={cardClass}>
            {state === 'error' ? (
              <ErrorState what="the fund allocation" help="If it keeps happening, tell the system administrator." onRetry={reload} />
            ) : (
              <LoadingState what="the fund allocation" variant="table" />
            )}
          </div>
        )}
      </div>
    </Layout>
  )
}
