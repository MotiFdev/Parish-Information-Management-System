import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { fromKey, timeLabel } from '../parishioner/appointments/slots'

// The parish fee (arancel) for each appointment type: public read, staff edit in Settings
// (backend Public\AppointmentController::fees and Staff\FeeController).

export interface ServiceFee {
  event_type: string
  amount: number
  /** Staff list only: an appointment type, or a record type's certificate ("Baptism certificate"). */
  group?: 'appointment' | 'certificate'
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

/** The certificate fee on a record request and its payment appointment at the parish office. */
export interface CertificatePayment {
  fee: FeeSummary
  /** False while the fee is only today's rate, before the office sets the payment appointment. */
  fee_set: boolean
  /** The day and hours to pay, in parish time ("2026-12-16", "09:00", "11:00"). */
  schedule: { date: string; start: string; end: string } | null
  scheduled_at: string | null
  paid_at: string | null
}

/** "2026-12-16" -> "Dec 16, 2026 (Wednesday)" */
export const paymentDay = (date: string) => {
  const d = fromKey(date)
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (${d.toLocaleDateString('en-US', { weekday: 'long' })})`
}

/** "09:00", "11:00" -> "9:00 AM – 11:00 AM" */
export const paymentHours = (start: string, end: string) => `${timeLabel(start)} – ${timeLabel(end)}`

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
