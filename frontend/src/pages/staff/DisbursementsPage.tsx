import { useState } from 'react'
import { ErrorState, LoadingState } from '../../components/ui/DataState'
import { cardClass } from '../../components/ui/styles'
import { ExpensesLedger } from '../../features/staff/finance/ExpensesLedger'
import { useFundAllocation } from '../../features/staff/finance/financeApi'
import { monthLabel } from '../../features/staff/finance/monthLabel'
import { MonthPicker } from '../../features/staff/finance/MonthPicker'
import { financePortals } from '../../features/staff/finance/financePortal'
import type { FinancePortal } from '../../features/staff/finance/financeApi'
import { thisMonth } from '../../features/staff/reports/staffReports'


// Disbursement Management: every payment out of a fund, who authorized it,
// and the receipts that support it.
export default function DisbursementsPage({ portal = 'secretary' }: { portal?: FinancePortal }) {
  const cfg = financePortals[portal]
  const Layout = cfg.layout
  const PATH = cfg.paths.disbursements
  const [month, setMonth] = useState(thisMonth())
  const { state, reload } = useFundAllocation(portal)
  const funds = typeof state === 'object' ? state.funds.flatMap((f) => (f.key ? [{ key: f.key, name: f.name }] : [])) : null

  return (
    <Layout activeHref={PATH}>
      <h1 className="font-serif text-4xl font-semibold text-stone-900">Disbursements</h1>
      <p className="mt-1 max-w-2xl text-stone-600">
        {cfg.readOnly
          ? 'Every payment the parish office recorded: the fund it came from, the amount, the date, who authorized it, and its receipts.'
          : 'Record each payment the parish makes: the fund it comes from, the amount, the date, who authorized it, and its receipt.'}
      </p>

      <div className="mt-6">
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      <div className="mt-4">
        {funds ? (
          <ExpensesLedger month={month} monthLabel={monthLabel(month)} funds={funds} onChanged={() => undefined} portal={portal} />
        ) : (
          <div className={cardClass}>
            {state === 'error' ? (
              <ErrorState what="the funds" help="If it keeps happening, tell the system administrator." onRetry={reload} />
            ) : (
              <LoadingState what="the disbursements" variant="table" />
            )}
          </div>
        )}
      </div>
    </Layout>
  )
}
