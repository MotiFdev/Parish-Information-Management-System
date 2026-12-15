import { Link } from '../../../components/Link'
import { cardClass } from '../../../components/ui/styles'
import { pesoExact } from '../../priest/reports/reportFormat'
import { percentText, type FundLine } from './financeApi'

interface Props {
  lines: FundLine[]
  income: number
  /** e.g. "July 2026" */
  monthLabel: string
}

// How the month's collections divide among the funds, and what each fund has spent against its share.
export function AllocationTable({ lines, income, monthLabel }: Props) {
  const totalPercent = lines.reduce((s, l) => s + (l.percent ?? 0), 0)

  return (
    <section aria-labelledby="allocation-title" className={cardClass}>
      <header className="flex flex-col gap-1 border-b border-stone-100 px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="allocation-title" className="font-serif text-xl font-semibold text-stone-900">
            Fund allocation
          </h2>
          <p className="text-sm text-stone-600">
            {monthLabel} collections of {pesoExact.format(income)}, divided by the percentages in Settings.
          </p>
        </div>
        <Link href="/secretary/settings#funds" className="text-sm font-semibold text-forest underline underline-offset-2">
          Change the percentages
        </Link>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">Each fund’s share of {monthLabel} collections, its spending, and what remains</caption>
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
              <th scope="col" className="px-5 py-2.5 text-right font-medium">
                Remaining
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {lines.map((l) => {
              const used = l.allocated > 0 ? Math.min(100, (l.spent / l.allocated) * 100) : l.spent > 0 ? 100 : 0
              const over = l.remaining < 0
              return (
                <tr key={l.key}>
                  <th scope="row" className="px-5 py-3 text-left font-medium text-stone-900">
                    {l.name}
                    {l.percent === null && <span className="ml-1.5 text-xs font-normal text-stone-600">(removed from the allocation)</span>}
                    <div className="mt-1.5 h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-stone-100" aria-hidden="true">
                      <div className={`h-full rounded-full ${over ? 'bg-red-600' : 'bg-forest'}`} style={{ width: `${used}%` }} />
                    </div>
                  </th>
                  <td className="px-3 py-3 text-right text-stone-700 tabular-nums">{l.percent === null ? '—' : percentText(l.percent)}</td>
                  <td className="px-3 py-3 text-right text-stone-900 tabular-nums">{pesoExact.format(l.allocated)}</td>
                  <td className="px-3 py-3 text-right text-stone-900 tabular-nums">{pesoExact.format(l.spent)}</td>
                  <td className={`px-5 py-3 text-right font-semibold tabular-nums ${over ? 'text-red-700' : 'text-stone-900'}`}>
                    {over ? `Over by ${pesoExact.format(-l.remaining)}` : pesoExact.format(l.remaining)}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-stone-200 font-semibold text-stone-900">
              <th scope="row" className="px-5 py-3 text-left">
                Total
              </th>
              <td className="px-3 py-3 text-right tabular-nums">{percentText(totalPercent)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{pesoExact.format(lines.reduce((s, l) => s + l.allocated, 0))}</td>
              <td className="px-3 py-3 text-right tabular-nums">{pesoExact.format(lines.reduce((s, l) => s + l.spent, 0))}</td>
              <td className="px-5 py-3 text-right tabular-nums">{pesoExact.format(lines.reduce((s, l) => s + l.remaining, 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
