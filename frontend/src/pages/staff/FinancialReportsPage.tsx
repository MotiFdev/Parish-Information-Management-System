import { useState, type ReactNode } from 'react'
import { useToast } from '../../components/toast/toastContext'
import { ErrorState, LoadingState } from '../../components/ui/DataState'
import { Icon } from '../../components/ui/Icon'
import { StatTile } from '../../components/ui/StatTile'
import { btnSecondary, cardClass, inputClass } from '../../components/ui/styles'
import { useAccountName } from '../../features/auth/useAccountName'
import { parish } from '../../features/parishioner/sampleData'
import { pesoExact } from '../../features/priest/reports/reportFormat'
import { AllocationTable } from '../../features/staff/finance/AllocationTable'
import { useFinanceReport, type FinanceReport, type ReportPeriod } from '../../features/staff/finance/financeApi'
import { monthLabel } from '../../features/staff/finance/monthLabel'
import { financePortals } from '../../features/staff/finance/financePortal'
import type { FinancePortal } from '../../features/staff/finance/financeApi'
import { thisMonth } from '../../features/staff/reports/staffReports'
import { download } from '../../lib/download'

const day = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const dayOf = (d: string) => day.format(new Date(`${d}T12:00:00+08:00`))
const today = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' })
const money = (n: number) => (n < 0 ? `−${pesoExact.format(-n)}` : pesoExact.format(n))

const now = thisMonth()
const currentYear = Number(now.slice(0, 4))
const years = Array.from({ length: 8 }, (_, i) => currentYear - i)

function Table({ caption, head, rows, foot }: { caption: string; head: string[]; rows: ReactNode[][]; foot?: ReactNode[] }) {
  const align = (i: number) => (i === 0 ? 'text-left' : 'text-right')
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-stone-200 text-stone-600">
            {head.map((h, i) => (
              <th key={h} scope="col" className={`px-3 py-2 font-medium first:pl-0 ${align(i)}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {rows.map((r, n) => (
            <tr key={n}>
              {r.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="py-2 pr-3 text-left font-medium text-stone-800">
                    {c}
                  </th>
                ) : (
                  <td key={i} className={`px-3 py-2 text-stone-800 tabular-nums ${align(i)}`}>
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot>
            <tr className="border-t-2 border-stone-300 font-semibold text-stone-900">
              {foot.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="py-2 pr-3 text-left">
                    {c}
                  </th>
                ) : (
                  <td key={i} className={`px-3 py-2 tabular-nums ${align(i)}`}>
                    {c}
                  </td>
                ),
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${cardClass} px-5 py-4 print:break-inside-avoid print:border-0 print:px-0`}>
      <h2 className="mb-2 font-serif text-xl font-semibold text-stone-900">{title}</h2>
      {children}
    </section>
  )
}

const csvCell = (v: string | number | null) => {
  const s = v === null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Every table of the report, one after another, amounts as plain numbers. */
function reportCsv(r: FinanceReport) {
  const block = (title: string, head: string[], rows: (string | number | null)[][]) => [title, head, ...rows].map((x) => (Array.isArray(x) ? x.map(csvCell).join(',') : csvCell(x)))
  const s = r.summary
  return [
    csvCell(`${r.title}, ${r.period} (PHP)`),
    '',
    ...block('Summary', ['Item', 'Amount'], [
      ['Opening balance', s.opening_balance],
      ['Total collections', s.collections],
      ['Verified and allocated', s.verified],
      ['Unallocated (not yet verified)', s.unallocated],
      ['Total disbursements', s.disbursements],
      ['Net', s.net],
      ['Closing balance', s.closing_balance],
    ]),
    '',
    ...block('Collections by type', ['Type', 'Entries', 'Amount'], r.by_type.map((t) => [t.category, t.entries, t.total])),
    '',
    ...block('Allocation per fund', ['Fund', 'Share %', 'Allocated', 'Spent', 'Remaining', 'Excess', 'Fund balance'], r.funds.map((f) => [f.name, f.percent, f.allocated, f.spent, f.remaining, f.excess, f.balance])),
    ...(r.months.length ? ['', ...block('By month', ['Month', 'Collections', 'Disbursements', 'Net'], r.months.map((m) => [m.month, m.collections, m.disbursements, m.net]))] : []),
    '',
    ...block('Collection history', ['Date', 'Type', 'Note', 'Amount', 'Recorded by', 'Verified by'], r.collections.map((c) => [c.date, c.type, c.description, c.amount, c.recorded_by, c.verified_by])),
    '',
    ...block(
      'Disbursement history',
      ['Date', 'Fund', 'Description', 'Paid to', 'Reference', 'Authorized by', 'Receipts', 'Amount'],
      r.disbursements.map((d) => [d.date, d.fund, d.description, d.payee, d.reference_no, d.approved_by, d.receipts, d.amount]),
    ),
  ].join('\r\n')
}

// Financial Reports: monthly, quarterly, and annual, to print, save as PDF, or download as CSV.
export default function FinancialReportsPage({ portal = 'secretary' }: { portal?: FinancePortal }) {
  const cfg = financePortals[portal]
  const Layout = cfg.layout
  const PATH = cfg.paths.reports
  const { toast } = useToast()
  const preparedBy = `${useAccountName().full}, ${cfg.readOnly ? 'Parish Priest' : 'Parish Office'}`
  const [period, setPeriod] = useState<ReportPeriod>('monthly')
  const [month, setMonth] = useState(now)
  const [year, setYear] = useState(currentYear)
  const [quarter, setQuarter] = useState(Math.floor((Number(now.slice(5, 7)) - 1) / 3) + 1)

  const query = new URLSearchParams(
    period === 'monthly' ? { period, month } : period === 'quarterly' ? { period, year: String(year), quarter: String(quarter) } : { period, year: String(year) },
  ).toString()
  const { state, reload } = useFinanceReport(query, portal)
  const report = typeof state === 'object' ? state : null
  const fileName = (ext: string) => `${(report?.title ?? 'financial-report').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${query.replace(/[^0-9]+/g, '-').replace(/^-|-$/g, '')}.${ext}`

  const print = (pdf: boolean) => {
    const title = document.title
    document.title = fileName('pdf').replace(/\.pdf$/, '')
    window.addEventListener('afterprint', () => (document.title = title), { once: true })
    if (pdf) toast('In the print window, choose “Save as PDF” as the printer.')
    window.setTimeout(() => window.print(), pdf ? 50 : 0)
  }

  return (
    <Layout activeHref={PATH}>
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="font-serif text-4xl font-semibold text-stone-900">Financial Reports</h1>
          <p className="mt-1 max-w-2xl text-stone-600">Monthly, quarterly, and annual reports of collections, fund allocation, and disbursements.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!report} onClick={() => print(false)} className={`${btnSecondary} disabled:cursor-not-allowed disabled:opacity-50`}>
            <Icon name="file" className="size-4.5" />
            Print
          </button>
          <button type="button" disabled={!report} onClick={() => print(true)} className={`${btnSecondary} disabled:cursor-not-allowed disabled:opacity-50`}>
            <Icon name="download" className="size-4.5" />
            Download PDF
          </button>
          <button
            type="button"
            disabled={!report}
            onClick={() => {
              if (!report) return
              download(reportCsv(report), fileName('csv'), 'text/csv;charset=utf-8')
              toast(`Downloaded ${fileName('csv')}.`)
            }}
            className={`${btnSecondary} disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <Icon name="download" className="size-4.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-4 print:hidden">
        <div className="w-48">
          <label htmlFor="fr-period" className="mb-1.5 block text-sm font-medium text-stone-700">
            Report
          </label>
          <select id="fr-period" value={period} onChange={(e) => setPeriod(e.target.value as ReportPeriod)} className={inputClass}>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="annual">Annual</option>
          </select>
        </div>
        {period === 'monthly' ? (
          <div className="w-56">
            <label htmlFor="fr-month" className="mb-1.5 block text-sm font-medium text-stone-700">
              Month
            </label>
            <input id="fr-month" type="month" value={month} max={now} onChange={(e) => e.target.value && setMonth(e.target.value)} className={inputClass} />
          </div>
        ) : (
          <>
            <div className="w-36">
              <label htmlFor="fr-year" className="mb-1.5 block text-sm font-medium text-stone-700">
                Year
              </label>
              <select id="fr-year" value={year} onChange={(e) => setYear(Number(e.target.value))} className={inputClass}>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            {period === 'quarterly' && (
              <div className="w-48">
                <label htmlFor="fr-quarter" className="mb-1.5 block text-sm font-medium text-stone-700">
                  Quarter
                </label>
                <select id="fr-quarter" value={quarter} onChange={(e) => setQuarter(Number(e.target.value))} className={inputClass}>
                  <option value={1}>Q1 (January to March)</option>
                  <option value={2}>Q2 (April to June)</option>
                  <option value={3}>Q3 (July to September)</option>
                  <option value={4}>Q4 (October to December)</option>
                </select>
              </div>
            )}
          </>
        )}
      </div>

      {!report ? (
        <div className={`${cardClass} mt-6`}>
          {state === 'error' ? (
            <ErrorState what="the financial report" help="If it keeps happening, tell the system administrator." onRetry={reload} />
          ) : (
            <LoadingState what="the financial report" variant="chart" />
          )}
        </div>
      ) : (
        <article id="report-print" aria-label={`${report.title}, ${report.period}`} className="mt-6 space-y-6 bg-transparent print:space-y-4 print:bg-white">
          <header className="hidden border-b border-stone-300 pb-3 print:block">
            <p className="font-serif text-lg font-semibold text-forest">{parish.name}</p>
            <h2 className="font-serif text-3xl font-semibold text-stone-900">{report.title}</h2>
            <p className="text-stone-700">
              {report.period} · {dayOf(report.from)} to {dayOf(report.to)} · Amounts in Philippine pesos (₱)
            </p>
            <p className="text-sm text-stone-600">
              Prepared by {preparedBy} on {today.format(new Date())}
            </p>
          </header>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 print:hidden">
            <StatTile icon="download" label="Total collections" value={pesoExact.format(report.summary.collections)} note={`${report.summary.collection_entries} entries · ${report.period}`} />
            <StatTile icon="upload" label="Total disbursements" value={pesoExact.format(report.summary.disbursements)} note={`${report.summary.disbursement_entries} entries`} />
            <StatTile
              icon="chart"
              label={report.summary.net < 0 ? 'Net deficit' : 'Net surplus'}
              value={pesoExact.format(Math.abs(report.summary.net))}
              note="Collections less disbursements"
            />
            <StatTile icon="alert" label="Unallocated" value={pesoExact.format(report.summary.unallocated)} note={`${report.summary.unverified_entries} collections not verified yet`} />
          </div>

          <Section title="Summary">
            <Table
              caption="Summary"
              head={['Item', 'Amount']}
              rows={[
                ['Opening balance', money(report.summary.opening_balance)],
                ['Total collections', pesoExact.format(report.summary.collections)],
                ['Verified and allocated to funds', pesoExact.format(report.summary.verified)],
                ['Unallocated (not yet verified)', pesoExact.format(report.summary.unallocated)],
                ['Total disbursements', pesoExact.format(report.summary.disbursements)],
                [report.summary.net < 0 ? 'Net deficit' : 'Net surplus', money(report.summary.net)],
              ]}
              foot={['Closing balance', money(report.summary.closing_balance)]}
            />
          </Section>

          <AllocationTable lines={report.funds} unallocated={report.summary.unallocated} periodLabel={report.period} />

          <div className="grid items-start gap-6 xl:grid-cols-2 print:block print:space-y-4">
            <Section title="Collections by type">
              {report.by_type.length === 0 ? (
                <p className="text-sm text-stone-600">No collections in this period.</p>
              ) : (
                <Table
                  caption="Collections by type"
                  head={['Type', 'Entries', 'Amount']}
                  rows={report.by_type.map((t) => [t.category, t.entries, pesoExact.format(t.total)])}
                  foot={['Total', report.summary.collection_entries, pesoExact.format(report.summary.collections)]}
                />
              )}
            </Section>
            {report.months.length > 0 && (
              <Section title="By month">
                <Table
                  caption="Collections and disbursements by month"
                  head={['Month', 'Collections', 'Disbursements', 'Net']}
                  rows={report.months.map((m) => [monthLabel(m.month), pesoExact.format(m.collections), pesoExact.format(m.disbursements), money(m.net)])}
                />
              </Section>
            )}
          </div>

          <Section title="Collection history">
            {report.collections.length === 0 ? (
              <p className="text-sm text-stone-600">No collections in this period.</p>
            ) : (
              <Table
                caption="Collection history"
                head={['Date', 'Type', 'Amount', 'Recorded by', 'Verified by']}
                rows={report.collections.map((c) => [
                  dayOf(c.date),
                  <span key="t" className="block text-left">
                    {c.type}
                    {c.description && <span className="block text-xs text-stone-600">{c.description}</span>}
                  </span>,
                  pesoExact.format(c.amount),
                  c.recorded_by ?? '—',
                  c.verified_by ?? <span className="font-semibold text-brown">Not verified</span>,
                ])}
              />
            )}
          </Section>

          <Section title="Disbursement history">
            {report.disbursements.length === 0 ? (
              <p className="text-sm text-stone-600">No disbursements in this period.</p>
            ) : (
              <Table
                caption="Disbursement history"
                head={['Date', 'Fund and description', 'Authorized by', 'Receipts', 'Amount']}
                rows={report.disbursements.map((d) => [
                  dayOf(d.date),
                  <span key="d" className="block text-left">
                    {d.description}
                    <span className="block text-xs text-stone-600">
                      {d.fund}
                      {d.payee && ` · ${d.payee}`}
                      {d.reference_no && ` · Ref. ${d.reference_no}`}
                    </span>
                  </span>,
                  d.approved_by ?? '—',
                  d.receipts,
                  pesoExact.format(d.amount),
                ])}
              />
            )}
          </Section>
        </article>
      )}
    </Layout>
  )
}
