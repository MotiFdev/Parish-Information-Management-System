import type { ReactNode } from 'react'
import { pesos } from '../../fees/feesApi'
import { parish, type Appointment } from '../sampleData'

const stamp = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila' })
const at = (iso?: string | null) => (iso ? stamp.format(new Date(iso)) : '—')

/** The parish's town, for the letterhead (Sacred Heart Parish, San Francisco, Agusan del Sur). */
const PARISH_PLACE = 'San Francisco, Agusan del Sur'

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mt-5 mb-1.5 border-b border-black pb-0.5 text-[10pt] font-bold tracking-[0.12em] uppercase">{children}</h3>
}

/** Label and value rows in a ruled two-column table. */
function Table({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <table className="w-full border-collapse text-[10.5pt]">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <th scope="row" className="w-[34%] border border-stone-400 bg-stone-100 px-2.5 py-1.5 text-left align-top font-semibold">
              {k}
            </th>
            <td className="border border-stone-400 px-2.5 py-1.5 align-top">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Signature({ label, note }: { label: string; note: string }) {
  return (
    <div className="w-[45%] text-center">
      <div className="h-12 border-b border-black" aria-hidden="true" />
      <p className="mt-1 text-[10pt] font-semibold">{label}</p>
      <p className="text-[8.5pt] text-stone-600">{note}</p>
    </div>
  )
}

/**
 * The printed booking slip (voucher) for a confirmed appointment: a formal
 * parish document, not a copy of the web page. Hidden on screen; Print booking
 * slip on the Track page prints only this (see #booking-slip-print in index.css).
 */
export function BookingSlip({ appointment: a, officeHours }: { appointment: Appointment; officeHours: string }) {
  const fee = a.fee
  const requirements = a.requirements ?? []
  const trackUrl = `${window.location.origin}/track/${a.reference}`

  return (
    <article id="booking-slip-print" aria-hidden="true" className="hidden bg-white font-sans text-[10.5pt] leading-snug text-black print:block">
      {/* Letterhead */}
      <header className="flex items-start justify-between gap-6 border-b-[3px] border-double border-black pb-3">
        <div className="flex items-start gap-3">
          <svg viewBox="0 0 24 32" className="mt-0.5 h-12 w-9 shrink-0" aria-hidden="true">
            <path d="M10 0h4v9h9v4h-9v19h-4V13H1V9h9z" fill="currentColor" />
          </svg>
          <div>
            <p className="font-serif text-[16pt] leading-tight font-bold">{parish.name}</p>
            <p className="text-[10pt]">{PARISH_PLACE}</p>
            <p className="text-[9pt] text-stone-700">Parish Office · {officeHours}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[9pt] font-bold tracking-[0.2em] uppercase">Booking slip</p>
          <p className="mt-1 font-mono text-[15pt] font-bold tracking-wider">{a.reference}</p>
          <p className="mt-1 inline-block border-2 border-black px-2 py-0.5 text-[9pt] font-bold tracking-[0.15em] uppercase">Confirmed</p>
        </div>
      </header>

      <p className="mt-4 text-center font-serif text-[14pt] font-bold">{a.title}</p>
      <p className="text-center text-[10pt] text-stone-700">{a.eventType}</p>

      <Heading>Appointment</Heading>
      <Table
        rows={[
          ['Schedule', a.when ?? a.schedule],
          ['Venue', a.venue],
          ['Presiding', a.minister ?? 'To be announced by the parish office'],
          ['Confirmed on', at(a.decidedAt)],
          ['Request submitted', at(a.submittedAt)],
        ]}
      />

      {fee && fee.status !== 'No fee' && (
        <>
          <Heading>Fee</Heading>
          <Table
            rows={[
              ['Fee (arancel)', pesos.format(fee.assessed)],
              ...(fee.discount > 0 ? ([['Discount / waiver', `− ${pesos.format(fee.discount)}`]] as Array<[string, ReactNode]>) : []),
              ['Amount payable', <strong key="p">{pesos.format(fee.payable)}</strong>],
              ['Amount paid', pesos.format(fee.paid)],
              ['Balance', fee.balance > 0 ? <strong key="b">{pesos.format(fee.balance)}</strong> : pesos.format(0)],
              ['Payment status', `${fee.status}${fee.official_receipt_no ? ` · OR No. ${fee.official_receipt_no}` : ''}`],
            ]}
          />
        </>
      )}

      {requirements.length > 0 && (
        <>
          <Heading>Requirements</Heading>
          <ul className="space-y-1">
            {requirements.map((r) => (
              <li key={r.key} className="flex items-start gap-2">
                <span className="mt-0.5 grid size-3.5 shrink-0 place-items-center border border-black text-[8pt] leading-none font-bold">
                  {r.received ? '✓' : ''}
                </span>
                <span className="flex-1">{r.label}</span>
                <span className="text-[9pt] font-semibold">{r.received ? 'Received' : 'Still needed'}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {(a.preparation?.length ?? 0) > 0 && (
        <>
          <Heading>Before your appointment</Heading>
          <ol className="list-decimal space-y-0.5 pl-5">
            {a.preparation!.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        </>
      )}

      {a.staffRemarks && (
        <>
          <Heading>Note from the parish office</Heading>
          <p>{a.staffRemarks}</p>
        </>
      )}

      <p className="mt-6 border border-black px-3 py-2 text-[9.5pt]">
        Please bring this slip to the parish office or show it to the minister on the day. To change the schedule, call or visit the parish office and give your
        reference number.
      </p>

      <div className="mt-10 flex justify-between">
        <Signature label="Requester" note="Signature over printed name" />
        <Signature label="Parish Office" note="Signature over printed name and date" />
      </div>

      <footer className="mt-8 flex justify-between gap-4 border-t border-stone-400 pt-2 text-[8pt] text-stone-600">
        <span>Printed {stamp.format(new Date())}</span>
        <span>Check the latest status at {trackUrl}</span>
      </footer>
    </article>
  )
}
