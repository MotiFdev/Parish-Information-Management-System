import { useEffect, useState } from 'react'
import { api } from '../../lib/api'

// The parish fee (arancel) for each appointment type: public read, staff edit in Settings
// (backend Public\AppointmentController::fees and Staff\FeeController).

export interface ServiceFee {
  event_type: string
  amount: number
}

/** The fee and payment on one appointment, as the API sends it. */
export interface FeeSummary {
  assessed: number
  discount: number
  payable: number
  paid: number
  balance: number
  status: 'No fee' | 'Unpaid' | 'Partially paid' | 'Paid' | 'Waived'
  official_receipt_no: string | null
  /** Staff only. */
  discount_reason?: string | null
}

export const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 })

/** The fee list; `staff` reads the office's endpoint. Null while loading or when it can't be read. */
export function useFees(staff = false) {
  const [fees, setFees] = useState<ServiceFee[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    api<{ data: ServiceFee[] }>(staff ? '/api/secretary/fees' : '/api/public/appointments/fees')
      .then((r) => !cancelled && setFees(r.data))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [staff])
  return { fees, failed, setFees }
}

export async function saveFees(fees: ServiceFee[]) {
  const r = await api<{ data: ServiceFee[] }>('/api/secretary/fees', { method: 'PUT', body: { fees } })
  return r.data
}

/** "₱500.00 · Paid (OR 98412)", "₱500.00 · ₱300.00 left to pay", or "No fee". */
export function feeLine(f: FeeSummary) {
  if (f.status === 'No fee') return 'No fee'
  if (f.status === 'Waived') return `${pesos.format(f.assessed)} · Waived`
  const amount = f.discount > 0 ? `${pesos.format(f.payable)} (reduced from ${pesos.format(f.assessed)})` : pesos.format(f.payable)
  if (f.status === 'Paid') return `${amount} · Paid${f.official_receipt_no ? ` (OR ${f.official_receipt_no})` : ''}`
  if (f.status === 'Partially paid') return `${amount} · ${pesos.format(f.balance)} left to pay`
  return `${amount} · Not yet paid`
}
