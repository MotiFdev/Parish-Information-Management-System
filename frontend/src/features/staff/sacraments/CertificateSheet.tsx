import { parish } from '../../parishioner/sampleData'
import type { RegisterEntry } from '../../priest/registerData'

const longDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' })
const registerName: Record<RegisterEntry['type'], string> = { Baptism: 'Baptismal', Confirmation: 'Confirmation', Marriage: 'Marriage', Burial: 'Burial' }

interface Props {
  entry: RegisterEntry
  /** The unsigned preview from Sacramental Records carries a DRAFT mark. */
  draft?: boolean
  /** The priest who approved and signed the request. */
  signedBy?: string
  /** The request this certificate is issued for, e.g. "RR-2026-0131". */
  requestNumber?: string
  purpose?: string
}

/**
 * The certificate as it prints: the register entry under the parish heading.
 * Print and Save as PDF use this element alone (#certificate-print in index.css).
 */
export function CertificateSheet({ entry, draft, signedBy, requestNumber, purpose }: Props) {
  return (
    <article
      id="certificate-print"
      aria-label={`Certificate of ${entry.type}${draft ? ', draft' : ''}`}
      className="relative overflow-hidden rounded-lg border border-stone-300 bg-white px-6 py-8 sm:px-10"
    >
      {draft && (
        <p
          className="pointer-events-none absolute inset-0 grid -rotate-12 place-items-center font-serif text-6xl font-semibold text-stone-200 select-none sm:text-7xl"
          aria-hidden="true"
        >
          DRAFT
        </p>
      )}
      <div className="relative">
        <p className="text-center font-serif text-lg font-semibold text-forest">{parish.name}</p>
        <h3 className="mt-1 text-center font-serif text-3xl font-semibold text-stone-900">Certificate of {entry.type}</h3>
        <p className="mx-auto mt-4 max-w-lg text-center leading-relaxed text-stone-800">
          This is to certify that the following appears in the {registerName[entry.type]} Register of this parish, Book {entry.register.book}, Page{' '}
          {entry.register.page}, Line {entry.register.line}.
        </p>
        <dl className="mx-auto mt-5 grid max-w-lg grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-sm">
          {entry.details
            .filter(([k]) => !k.startsWith('Informant'))
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-stone-600">{k}</dt>
                <dd className="font-medium text-stone-900">{v}</dd>
              </div>
            ))}
        </dl>
        {purpose && <p className="mx-auto mt-5 max-w-lg text-center text-sm text-stone-700">Issued for: {purpose}</p>}
        <div className="mt-10 flex flex-wrap items-end justify-between gap-6 text-sm">
          <div className="text-stone-700">
            <p>Issued {longDate.format(new Date())}</p>
            {requestNumber && <p className="text-xs text-stone-600">Reference {requestNumber}</p>}
          </div>
          <div className="w-56 text-center">
            <div className="h-10 border-b border-stone-500" aria-hidden="true" />
            <p className="mt-1 font-semibold text-stone-900">{signedBy ?? 'Parish Priest'}</p>
            <p className="text-xs text-stone-600">{signedBy ? 'Parish Priest · signature and parish seal' : 'Signature and parish seal'}</p>
          </div>
        </div>
        {draft && <p className="mt-6 text-center text-xs font-semibold text-brown">Draft. Not valid until signed by the parish priest.</p>}
      </div>
    </article>
  )
}
