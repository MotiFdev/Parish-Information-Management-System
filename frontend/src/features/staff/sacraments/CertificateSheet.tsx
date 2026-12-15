import type { CSSProperties, ReactNode } from 'react'
import baptismArt from '../../../assets/certificates/baptism.jpg'
import burialArt from '../../../assets/certificates/burial.jpg'
import confirmationArt from '../../../assets/certificates/confirmation.jpg'
import marriageArt from '../../../assets/certificates/marriage.jpg'
import type { RegisterEntry } from '../../priest/registerData'

type Sacrament = RegisterEntry['type']

/** Paper, frame, parish seal, and each sacrament's artwork, composed from the parish's certificate design (3:2). */
const artwork: Record<Sacrament, string> = { Baptism: baptismArt, Confirmation: confirmationArt, Marriage: marriageArt, Burial: burialArt }

const PURPLE = '#4a1745'
const INK = '#1c1917'

interface Props {
  entry: RegisterEntry
  /** The unsigned preview from Sacramental Records carries a DRAFT mark. */
  draft?: boolean
  /** The priest who approved and signed the request. */
  signedBy?: string
  /** The request this certificate is issued for, e.g. "RR-7K3M-9QX2". */
  requestNumber?: string
  purpose?: string
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "2000-01-15" (or a date the register shows in words) -> its parts; null when it can't be read. */
function dateParts(value?: string): { day: number; month: string; year: number } | null {
  if (!value) return null
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  const d = iso ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])) : new Date(value)
  return Number.isNaN(d.getTime()) ? null : { day: d.getDate(), month: MONTHS[d.getMonth()], year: d.getFullYear() }
}

const ordinal = (n: number) => {
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th')
  return `${n}${suffix}`
}

/** "January 15, 2000" */
const longDate = (value?: string) => {
  const p = dateParts(value)
  return p ? `${p.month} ${p.day}, ${p.year}` : (value ?? '')
}

/** A filled-in blank: the value on its underline, the way the printed form is completed. */
function Blank({ children, width, size = 1.7 }: { children?: ReactNode; width: number; size?: number }) {
  return (
    <span
      className="inline-block border-b text-center align-baseline leading-tight not-italic"
      style={{
        minWidth: `${width}cqw`,
        borderColor: INK,
        borderBottomWidth: '0.09cqw',
        fontSize: `${size}cqw`,
        fontWeight: 600,
        color: INK,
        padding: '0 0.6cqw',
      }}
    >
      {children || ' '}
    </span>
  )
}

/** One centred line of the certificate, its top at `top` percent of the sheet's height. */
function Line({
  top,
  size = 1.85,
  italic = true,
  children,
  style,
}: {
  top: number
  size?: number
  italic?: boolean
  children: ReactNode
  style?: CSSProperties
}) {
  return (
    <p
      className="absolute inset-x-0 text-center whitespace-nowrap"
      style={{
        top: `${top}%`,
        transform: 'translateY(-50%)',
        fontSize: `${size}cqw`,
        fontStyle: italic ? 'italic' : 'normal',
        color: INK,
        lineHeight: 1.2,
        ...style,
      }}
    >
      {children}
    </p>
  )
}

/** "on the 15th day of January , 2000" with each part on its own blank, as on the form. */
function OnTheDay({ top, value, lead = 'on the' }: { top: number; value?: string; lead?: string }) {
  const p = dateParts(value)
  return (
    <Line top={top}>
      {lead} <Blank width={5.5}>{p ? ordinal(p.day) : ''}</Blank> day of <Blank width={17}>{p?.month}</Blank> , <Blank width={8.5}>{p?.year}</Blank>
    </Line>
  )
}

/** The register reference and personal details, in two columns split by a gold rule. */
function Fields({ top, left, right }: { top: number; left: Array<[string, ReactNode]>; right: Array<[string, ReactNode]> }) {
  const column = (rows: Array<[string, ReactNode]>, labelWidth: number, lineWidth: number) => (
    <dl className="grid content-start" style={{ gridTemplateColumns: `${labelWidth}cqw 1.6cqw ${lineWidth}cqw`, rowGap: '0.35cqw' }}>
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt style={{ fontSize: '1.3cqw', color: INK, lineHeight: 1.45 }}>{label}</dt>
          <span aria-hidden="true" style={{ fontSize: '1.3cqw', color: INK }}>
            :
          </span>
          <dd
            className="truncate border-b"
            style={{
              borderColor: INK,
              borderBottomWidth: '0.08cqw',
              fontSize: '1.25cqw',
              fontWeight: 600,
              color: INK,
              lineHeight: 1.45,
              paddingLeft: '0.4cqw',
            }}
          >
            {value || ' '}
          </dd>
        </div>
      ))}
    </dl>
  )
  return (
    <div className="absolute flex" style={{ top: `${top}%`, left: '18.5%', right: '10%', columnGap: '2cqw' }}>
      {column(left, 14.5, 15)}
      <span
        aria-hidden="true"
        style={{ width: '0.12cqw', alignSelf: 'stretch', background: 'linear-gradient(#c9a227, #e9c75b, #c9a227)', margin: '-0.4cqw 0 -1.6cqw' }}
      />
      {column(right, 10, 21.5)}
    </div>
  )
}

/** The two signature lines; the signing priest's name sits on his line. */
function Signatures({ top, signedBy }: { top: number; signedBy?: string }) {
  const block = (left: number, width: number, label: string, name?: string) => (
    <div className="absolute text-center" style={{ top: `${top}%`, left: `${left}%`, width: `${width}%`, transform: 'translateY(-100%)' }}>
      <p style={{ fontSize: '1.45cqw', fontWeight: 600, color: INK, lineHeight: 1.3, minHeight: '1.9cqw' }}>{name ?? ' '}</p>
      <div style={{ borderTop: `0.1cqw solid ${INK}` }} />
      <p style={{ fontSize: '1.55cqw', fontStyle: 'italic', color: INK, marginTop: '0.4cqw', lineHeight: 1.2, position: 'absolute', insetInline: 0 }}>
        {label}
      </p>
    </div>
  )
  return (
    <>
      {block(23.4, 22.8, 'Parish Priest', signedBy)}
      {block(55.3, 24.3, 'Parish Secretary')}
    </>
  )
}

/**
 * The certificate as it prints, on the parish's certificate design: the register
 * entry written into the blanks of the form's wording. Print and Save as PDF use
 * this element alone (#certificate-print in index.css), as an A4 landscape page.
 */
export function CertificateSheet({ entry, draft, signedBy }: Props) {
  const v = entry.values ?? {}
  const detail = (label: string) => entry.details.find(([k]) => k === label)?.[1]
  const value = (slug: string, label: string) => v[slug] || detail(label) || ''
  const { book, page, line } = entry.register

  let body: ReactNode
  if (entry.type === 'Baptism') {
    body = (
      <>
        <Line top={49.2}>
          <Blank width={48.5} size={2.3}>
            {value('baptized', 'Baptized') || entry.subject}
          </Blank>
        </Line>
        <Line top={53.2}>was baptized in the Catholic Church according to the Rite of Baptism</Line>
        <OnTheDay top={57.1} value={value('date_of_baptism', 'Date of baptism') || entry.date} />
        <Line top={60.3}>at the Sacred Heart of Jesus Parish,</Line>
        <Line top={63.4}>San Francisco, Agusan del Sur.</Line>
        <Fields
          top={65.9}
          left={[
            ['Baptismal Register No.', ''],
            ['Book No.', book],
            ['Page No.', page],
            ['Entry No.', line],
          ]}
          right={[
            ['Date of Birth', longDate(value('date_of_birth', 'Date of birth'))],
            ['Place of Birth', value('place_of_birth', 'Place of birth')],
            ['Father', value('father', 'Father')],
            ['Mother', value('mother', 'Mother')],
          ]}
        />
        <Signatures top={88} signedBy={signedBy} />
      </>
    )
  } else if (entry.type === 'Confirmation') {
    body = (
      <>
        <Line top={50.6}>
          <Blank width={54} size={2.3}>
            {value('confirmed', 'Confirmed') || entry.subject}
          </Blank>
        </Line>
        <Line top={55.4}>received the Sacrament of Confirmation</Line>
        <OnTheDay top={59.9} value={value('date_of_confirmation', 'Date of confirmation') || entry.date} />
        <Line top={64.3}>at the Sacred Heart of Jesus Parish,</Line>
        <Line top={67.9}>San Francisco, Agusan del Sur.</Line>
        <Signatures top={85.6} signedBy={signedBy} />
      </>
    )
  } else if (entry.type === 'Marriage') {
    body = (
      <>
        <Line top={50.2}>
          <Blank width={25.5} size={2.1}>
            {value('groom', 'Groom')}
          </Blank>{' '}
          and{' '}
          <Blank width={25} size={2.1}>
            {value('bride', 'Bride')}
          </Blank>
        </Line>
        <Line top={55.6}>were lawfully joined in Holy Matrimony</Line>
        <OnTheDay top={59.9} value={value('date_of_marriage', 'Date of marriage') || entry.date} />
        <Line top={64.3}>at the Sacred Heart of Jesus Parish,</Line>
        <Line top={67.9}>San Francisco, Agusan del Sur.</Line>
        <Fields
          top={72.6}
          left={[
            ['Marriage Register No.', ''],
            ['Book No.', book],
          ]}
          right={[
            ['Page No.', page],
            ['Entry No.', line],
          ]}
        />
        <Signatures top={86.6} signedBy={signedBy} />
      </>
    )
  } else {
    body = (
      <>
        <Line top={49.2}>
          <Blank width={49} size={2.3}>
            {value('deceased', 'Deceased') || entry.subject}
          </Blank>
        </Line>
        <OnTheDay top={53.6} lead="died on the" value={value('date_of_death', 'Date of death')} />
        <Line top={57.2}>and was Christianly buried</Line>
        <OnTheDay top={61.2} value={value('date_of_burial', 'Date of burial') || entry.date} />
        <Line top={64.8}>at the Sacred Heart of Jesus Parish,</Line>
        <Line top={68.2}>San Francisco, Agusan del Sur.</Line>
        <Fields
          top={72.6}
          left={[
            ['Burial Register No.', ''],
            ['Book No.', book],
          ]}
          right={[
            ['Page No.', page],
            ['Entry No.', line],
          ]}
        />
        <Signatures top={86.8} signedBy={signedBy} />
      </>
    )
  }

  return (
    <article
      id="certificate-print"
      aria-label={`Certificate of ${entry.type}${draft ? ', draft' : ''}`}
      className="relative aspect-[3/2] w-full overflow-hidden rounded-lg shadow-sm"
      style={{ containerType: 'inline-size', fontFamily: 'var(--font-book)' }}
    >
      <img src={artwork[entry.type]} alt="" className="absolute inset-0 size-full select-none" draggable={false} />

      <Line top={18.3} italic={false} size={2.25} style={{ fontWeight: 700, color: PURPLE, letterSpacing: '0.02em' }}>
        SACRED HEART OF JESUS PARISH
      </Line>
      <Line top={21.7} italic={false} size={1.55}>
        San Francisco, Agusan del Sur
      </Line>
      <h3
        className="absolute inset-x-0 text-center whitespace-nowrap"
        style={{
          top: '32.2%',
          transform: 'translateY(-50%)',
          fontFamily: 'var(--font-script)',
          fontSize: '5.9cqw',
          color: '#6b1f5f',
          lineHeight: 1.1,
          textShadow: '0 0.05cqw 0 rgba(74, 23, 69, 0.35)',
        }}
      >
        Certificate of {entry.type}
      </h3>
      <Line top={43} size={2}>
        This is to certify that
      </Line>

      {body}

      {draft && (
        <p
          className="pointer-events-none absolute inset-0 grid -rotate-12 place-items-center font-semibold select-none"
          style={{ fontSize: '11cqw', color: 'rgba(74, 23, 69, 0.12)', letterSpacing: '0.1em' }}
          aria-hidden="true"
        >
          DRAFT
        </p>
      )}
    </article>
  )
}
