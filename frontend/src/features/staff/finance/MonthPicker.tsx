import { inputClass } from '../../../components/ui/styles'
import { thisMonth } from '../reports/staffReports'

/** The month a Financial Management page shows, up to this month. */
export function MonthPicker({ value, onChange, id = 'finance-month' }: { value: string; onChange: (month: string) => void; id?: string }) {
  return (
    <div className="sm:w-64">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-stone-700">
        Month
      </label>
      <input id={id} type="month" value={value} max={thisMonth()} onChange={(e) => e.target.value && onChange(e.target.value)} className={inputClass} />
    </div>
  )
}
