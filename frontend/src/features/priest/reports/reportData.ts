import type { Sacrament } from '../sampleData'

// Report shapes shared by the priest's Reports & Analytics and the staff Reports
// page. The server builds every report (backend App\Services\ParishReports and
// StaffReports); the page only draws it.

export type ReportType = 'Demographic' | 'Sacramental' | 'Financial'
export type DemographicGroup = 'sona' | 'age' | 'sex'

export interface ReportConfig {
  type: ReportType
  /** Inclusive month range as 'YYYY-MM'; ignored by the demographic snapshot. */
  from: string
  to: string
  groupBy: DemographicGroup
  sacraments: Sacrament[]
}

/** A further table under the main one, such as Expenses by fund in the Financial report. */
export interface ReportSection {
  title: string
  columns: string[]
  rows: (string | number)[][]
  total?: (string | number)[]
  money?: number[]
  textColumns?: number[]
}

/** The Financial report's money in and out, in pesos. */
export interface FinancialSummary {
  income: number
  expenses: number
  expense_entries: number
  net: number
  opening_balance: number
  /** Opening balance plus all income, less all expenses, up to the end of the period. */
  fund_balance: number
}

export interface Report {
  title: string
  period: string
  note?: string
  columns: string[]
  /** Numeric cells are formatted by the preview and written raw to CSV. */
  rows: (string | number)[][]
  total?: (string | number)[]
  /** Which numeric columns hold money. */
  money?: number[]
  /** Columns after the first that hold text, so they read left-aligned like the first. */
  textColumns?: number[]
  /** How many months the report covers; absent for the demographic snapshot. */
  months?: number
  chart: { title: string; kind: 'bars' | 'columns'; items: { label: string; value: number }[]; money?: boolean }
  sections?: ReportSection[]
  summary?: FinancialSummary
}

const csvCell = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const csvTable = (t: Pick<Report, 'columns' | 'rows' | 'total'>) => [t.columns, ...t.rows, ...(t.total ? [t.total] : [])].map((row) => row.map(csvCell).join(','))

/** The main table, then each further section after a blank line and its title. */
export function reportCsv(r: Report) {
  return [...csvTable(r), ...(r.sections ?? []).flatMap((s) => ['', csvCell(s.title), ...csvTable(s)])].join('\r\n')
}
