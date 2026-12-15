import { Link } from '../../../components/Link'
import { cardClass } from '../../../components/ui/styles'
import { pesoExact } from '../../priest/reports/reportFormat'
import { percentText, type FundLine } from './financeApi'

interface Props {
  lines: FundLine[]
  /** The period's collections not verified yet, so in no fund. */
  unallocated: number
  /** e.g. "July 2026" */
  periodLabel: string
  /** Where the percentages are changed; left out in a printed report and in the priest's read-only view. */
  settingsHref?: string
}

const money = (n: number) => (n < 0 ? `−${pesoExact.format(-n)}` : pesoExact.format(n))

// Each fund over a period: its share, what verified collections allocated to it,
// what was paid out, what is left or overspent, and its running balance.
export function AllocationTable({ lines, unallocated, periodLabel, settingsHref }: Props) {
  const totalPercent = lines.reduce((s, l) => s + (l.percent ?? 0), 0)
  const sum = (k: 'allocated' | 'spent' | 'remaining' | 'balance') => lines.reduce((s, l) => s + l[k], 0)
  const fullyAllocated = Math.round(totalPercent * 100) === 10000

  return (
    <section aria-labelledby="allocation-title" className={cardClass}>
      <header className="flex flex-col gap-2 border-b border-stone-100 px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="allocation-title" className="font-serif text-xl font-semibold text-stone-900">
            Fund allocation
          </h2>
          <p className="text-sm text-stone-600">
            {periodLabel}. Verified collections are divided by the percentages; the balance carries over from month to month.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${fullyAllocated ? 'bg-forest-soft text-forest' : 'bg-red-50 text-red-700'}`}>
            {percentText(totalPercent)} allocated
          </span>
          {settingsHref && (
            <Link href={settingsHref} className="text-sm font-semibold text-forest underline underline-offset-2">
              Change the percentages
            </Link>
          )}
        </div>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[46rem] text-sm">
          <caption className="sr-only">Each fund in {periodLabel}: share, allocated, spent, remaining, and balance</caption>
          <thead>
            <tr className="border-b border-stone-100 text-left text-stone-600">
              <th scope="col" className="px-5 py-2.5 font-medium">
                Fund
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                Share
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                Allocated
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                Spent
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                Remaining
              </th>
              <th scope="col" className="px-5 py-2.5 text-right font-medium">
                Fund balance
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {lines.map((l) => {
              const used = l.allocated > 0 ? Math.min(100, (l.spent / l.allocated) * 100) : l.spent > 0 ? 100 : 0
              return (
                <tr key={l.key}>
                  <th scope="row" className="px-5 py-3 text-left font-medium text-stone-900">
                    {l.name}
                    {l.percent === null && <span className="ml-1.5 text-xs font-normal text-stone-600">(removed from the allocation)</span>}
                    <div className="mt-1.5 h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-stone-100 print:hidden" aria-hidden="true">
                      <div className={`h-full rounded-full ${l.excess > 0 ? 'bg-red-600' : 'bg-forest'}`} style={{ width: `${used}%` }} />
                    </div>
                  </th>
                  <td className="px-3 py-3 text-right text-stone-700 tabular-nums">{l.percent === null ? '—' : percentText(l.percent)}</td>
                  <td className="px-3 py-3 text-right text-stone-900 tabular-nums">{pesoExact.format(l.allocated)}</td>
                  <td className="px-3 py-3 text-right text-stone-900 tabular-nums">{pesoExact.format(l.spent)}</td>
                  <td className={`px-3 py-3 text-right font-semibold tabular-nums ${l.excess > 0 ? 'text-red-700' : 'text-stone-900'}`}>
                    {l.excess > 0 ? `Over by ${pesoExact.format(l.excess)}` : pesoExact.format(l.remaining)}
                  </td>
                  <td className={`px-5 py-3 text-right tabular-nums ${l.balance < 0 ? 'text-red-700' : 'text-stone-900'}`}>{money(l.balance)}</td>
                </tr>
              )
            })}
            {unallocated > 0 && (
              <tr className="bg-gold-soft/40">
                <th scope="row" className="px-5 py-3 text-left font-medium text-brown">
                  Unallocated
                  <span className="block text-xs font-normal">Collections not verified yet</span>
                </th>
                <td className="px-3 py-3 text-right text-stone-700">—</td>
                <td className="px-3 py-3 text-right text-brown tabular-nums">{pesoExact.format(unallocated)}</td>
                <td className="px-3 py-3 text-right text-stone-700">—</td>
                <td className="px-3 py-3 text-right text-stone-700">—</td>
                <td className="px-5 py-3 text-right text-stone-700">—</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-stone-200 font-semibold text-stone-900">
              <th scope="row" className="px-5 py-3 text-left">
                Total
              </th>
              <td className="px-3 py-3 text-right tabular-nums">{percentText(totalPercent)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{pesoExact.format(sum('allocated') + unallocated)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{pesoExact.format(sum('spent'))}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(sum('remaining'))}</td>
              <td className="px-5 py-3 text-right tabular-nums">{money(sum('balance'))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
