import { api } from '../../../lib/api'
import type { FeeSummary } from '../../fees/feesApi'
import type { Appointment, AppointmentStatus } from '../sampleData'
import { formatSlot, fromKey, timeLabel } from './slots'

/** An appointment as the public site gets it; no contact details, since the reference number opens it. */
interface ApiAppointment {
  reference_number: string
  event_type: string
  event_title: string
  status: AppointmentStatus
  venue: string
  date: string
  time: string
  end_time: string
  staff_remarks: string | null
  minister: string | null
  decided_at: string | null
  requirements: Array<{ key: string; label: string; received: boolean }>
  preparation: string[]
  review_notice: string | null
  fee: FeeSummary
  created_at: string | null
}

/** What Book Appointment sends, in the API's field names. */
export interface AppointmentBooking {
  event_type: string
  event_title: string
  venue_type: 'Parish Church' | 'Chapel' | 'Home'
  sona_id: number | null
  chapel_id: number | null
  house_address: string | null
  date: string
  time: string
  full_name: string
  contact_number: string
  email: string | null
  intention_category: string | null
  intention_details: string | null
  groom_name: string | null
  groom_contact: string | null
  bride_name: string | null
  bride_contact: string | null
  attendee_count: number | null
  notes: string | null
  privacy_consent: boolean
}

const toAppointment = (a: ApiAppointment): Appointment => ({
  reference: a.reference_number,
  eventType: a.event_type,
  title: a.event_title,
  venue: a.venue,
  schedule: formatSlot({ date: a.date, time: a.time }),
  status: a.status,
  staffRemarks: a.staff_remarks,
  when: `${fromKey(a.date).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}, ${timeLabel(a.time)} to ${timeLabel(a.end_time)}`,
  minister: a.minister,
  submittedAt: a.created_at,
  decidedAt: a.decided_at,
  requirements: a.requirements,
  preparation: a.preparation,
  reviewNotice: a.review_notice,
  fee: a.fee,
})

/** Sends a booking. Rejects with an ApiError (422 for invalid input or a time that was just taken). */
export async function bookAppointment(booking: AppointmentBooking) {
  const r = await api<{ data: ApiAppointment }>('/api/public/appointments', { method: 'POST', body: booking })
  return toAppointment(r.data)
}

/** Looks an appointment up by its reference number. Rejects with an ApiError (404 when none has it). */
export async function trackAppointment(reference: string) {
  const r = await api<{ data: ApiAppointment }>(`/api/public/appointments/${encodeURIComponent(reference)}`)
  return toAppointment(r.data)
}
