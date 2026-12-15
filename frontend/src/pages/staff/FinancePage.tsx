import { useState } from 'react'
import { Link } from '../../components/Link'
import { ErrorState, LoadingState } from '../../components/ui/DataState'
import { StatTile } from '../../components/ui/StatTile'
import { cardClass } from '../../components/ui/styles'
import { pesoExact } from '../../features/priest/reports/reportFormat'
import { useFinance } from '../../features/staff/finance/financeApi'
import { monthLabel } from '../../features/staff/finance/monthLabel'
import { MonthPicker } from '../../features/staff/finance/MonthPicker'
import { financePortals } from '../../features/staff/finance/financePortal'
import type { FinancePortal } from '../../features/staff/finance/financeApi'
import { thisMonth } from '../../features/staff/reports/staffReports'

const linkClass = 'font-semibold text-forest underline underline-offset-2'
const money = (n: number) => (n < 0 ? `−${pesoExact.format(-n)}` : pesoExact.format(n))

// Financial Dashboard: the month at a glance. Collections are entered in
// Collection Records, payments in Disbursements, and the split in Fund Allocation.
export default function FinancePage({ portal = 'secretary' }: { portal?: FinancePortal }) {
  const cfg = financePortals[portal]
  const Layout = cfg.layout
  const PATH = cfg.paths.dashboard
  const [month, setMonth] = useState(thisMonth())
  const { state, reload } = useFinance(month, portal)
  const summary = typeof state === 'object' ? state : null
  const label = monthLabel(month)
  const short = label.split(' ')[0]

  return (
    <Layout activeHref={PATH}>
      <h1 className="font-serif text-4xl font-semibold text-stone-900">{cfg.readOnly ? 'Financial Overview' : 'Financial Dashboard'}</h1>
      <p className="mt-1 max-w-2xl text-stone-600">The parish’s money for the month at a glance. All amounts are in Philippine pesos (₱).</p>

      <div className="mt-6">
        <MonthPicker value={month} onChange={setMonth} />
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
              value={money(summary.fund_balance)}
              note={`At the end of ${label}, including the opening balance of ${pesoExact.format(summary.opening_balance)}`}
            />
            <StatTile icon="download" label={`Monthly income (${short})`} value={pesoExact.format(summary.income)} note="Collections, offerings, and fees" />
            <StatTile icon="upload" label={`Monthly expenses (${short})`} value={pesoExact.format(summary.expenses)} note="Disbursements from the funds" />
            <StatTile
              icon="chart"
              label={summary.net < 0 ? 'Net deficit' : 'Net surplus'}
              value={pesoExact.format(Math.abs(summary.net))}
              note={summary.net < 0 ? 'Spent more than came in this month' : 'Income less expenses this month'}
            />
          </div>

          {summary.waiting.entries > 0 && (
            <p role="status" className="rounded-xl border border-gold/40 bg-gold-soft px-4 py-3 text-sm text-brown">
              <span className="font-semibold">
                {summary.waiting.entries} {summary.waiting.entries === 1 ? 'collection is' : 'collections are'} waiting for verification (
                {pesoExact.format(summary.waiting.total)}).
              </span>{' '}
              They count toward the funds once someone other than the recorder verifies them in{' '}
              <Link href={cfg.paths.collections} className={linkClass}>
                Collection Records
              </Link>
              .
            </p>
          )}

          <div className="grid items-start gap-6 xl:grid-cols-2">
            <section aria-labelledby="funds-title" className={`${cardClass} px-5 py-4`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="funds-title" className="font-serif text-xl font-semibold text-stone-900">
                  Fund balances
                </h2>
                <Link href={cfg.paths.allocation} className={`text-sm ${linkClass}`}>
                  Open Fund Allocation
                </Link>
              </div>
              <dl className="mt-3 space-y-2 text-sm">
                {summary.allocation.map((f) => (
                  <div key={f.key} className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                    <dt className="text-stone-700">
                      {f.name}
                      {f.percent !== null && <span className="text-stone-500"> · {Number(f.percent.toFixed(2))}%</span>}
                      {f.excess > 0 && <span className="ml-1.5 text-xs font-semibold text-red-700">over by {pesoExact.format(f.excess)} this month</span>}
                    </dt>
                    <dd className={`font-semibold tabular-nums ${f.balance < 0 ? 'text-red-700' : 'text-stone-900'}`}>{money(f.balance)}</dd>
                  </div>
                ))}
                {summary.unallocated > 0 && (
                  <div className="flex justify-between gap-4 pb-2">
                    <dt className="text-brown">Unallocated this month (not verified)</dt>
                    <dd className="font-semibold text-brown tabular-nums">{pesoExact.format(summary.unallocated)}</dd>
                  </div>
                )}
              </dl>
            </section>

            <div className="space-y-6">
              <section aria-labelledby="trend-title" className={`${cardClass} px-5 py-4`}>
                <h2 id="trend-title" className="font-serif text-xl font-semibold text-stone-900">
                  Last six months
                </h2>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-stone-100 text-left text-stone-600">
                        <th scope="col" className="py-2 pr-3 font-medium">
                          Month
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          Collections
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          Disbursements
                        </th>
                        <th scope="col" className="py-2 pl-3 text-right font-medium">
                          Net
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {summary.trend.map((m) => (
                        <tr key={m.month} className={m.month === month ? 'font-semibold' : ''}>
                          <th scope="row" className="py-2 pr-3 text-left font-medium text-stone-800">
                            {monthLabel(m.month)}
                          </th>
                          <td className="px-3 py-2 text-right tabular-nums">{pesoExact.format(m.collections)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{pesoExact.format(m.disbursements)}</td>
                          <td className={`py-2 pl-3 text-right tabular-nums ${m.net < 0 ? 'text-red-700' : 'text-stone-900'}`}>{money(m.net)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section aria-labelledby="income-title" className={`${cardClass} px-5 py-4`}>
                <h2 id="income-title" className="font-serif text-xl font-semibold text-stone-900">
                  Where {label}’s income came from
                </h2>
                {summary.income_by_category.length === 0 ? (
                  <p className="mt-2 text-sm text-stone-600">
                    Nothing recorded yet. Add collections in{' '}
                    <Link href={cfg.paths.collections} className={linkClass}>
                      Collection Records
                    </Link>
                    .
                  </p>
                ) : (
                  <dl className="mt-3 space-y-2 text-sm">
                    {summary.income_by_category.map((c) => (
                      <div key={c.category} className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                        <dt className="text-stone-700">{c.category}</dt>
                        <dd className="font-semibold text-stone-900 tabular-nums">{pesoExact.format(c.total)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
