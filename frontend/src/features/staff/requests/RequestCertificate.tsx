import { useEffect, useState } from 'react'
import { useToast } from '../../../components/toast/toastContext'
import { ErrorState, LoadingState } from '../../../components/ui/DataState'
import { Dialog } from '../../../components/ui/Dialog'
import { Icon } from '../../../components/ui/Icon'
import { btnPrimary, btnSecondary } from '../../../components/ui/styles'
import { api, ApiError } from '../../../lib/api'
import type { RegisterEntry } from '../../priest/registerData'
import { CertificateSheet } from '../sacraments/CertificateSheet'
import type { OfficeRequest } from './requestsData'

interface Certificate {
  request_number: string
  purpose: string
  signed_by: string | null
  entry: RegisterEntry
}

/**
 * The signed certificate for an approved request, ready to print or save as a
 * PDF (backend Staff\RecordRequestController::certificate). Each print is logged.
 */
export function RequestCertificate({ request, onClose }: { request: OfficeRequest | null; onClose: () => void }) {
  return (
    <Dialog open={request !== null} onClose={onClose} labelledBy="req-cert-title" className="m-auto w-[calc(100%-2rem)] max-w-3xl rounded-2xl">
      {request && <Body key={request.id} request={request} onClose={onClose} />}
    </Dialog>
  )
}

function Body({ request, onClose }: { request: OfficeRequest; onClose: () => void }) {
  const { toast } = useToast()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ attempt: number; value: Certificate | { error: string } } | null>(null)

  useEffect(() => {
    let cancelled = false
    api<Certificate>(`/api/secretary/record-requests/${request.id}/certificate`)
      .then((c) => !cancelled && setResult({ attempt, value: c }))
      .catch((e) => !cancelled && setResult({ attempt, value: { error: e instanceof ApiError && e.status === 409 ? e.message : '' } }))
    return () => {
      cancelled = true
    }
  }, [request.id, attempt])

  const current = result?.attempt === attempt ? result.value : null
  const cert = current && 'entry' in current ? current : null

  const output = (as: 'print' | 'pdf') => {
    if (!cert) return
    // The browser offers the page title as the PDF's file name.
    const title = document.title
    document.title = `${cert.entry.type}-certificate-${cert.request_number}`
    window.addEventListener('afterprint', () => (document.title = title), { once: true })
    if (as === 'pdf') toast('In the print window, choose “Save as PDF” as the printer.')
    api(`/api/secretary/record-requests/${request.id}/certificate/printed`, { method: 'POST', body: { as } }).catch(() => undefined)
    window.setTimeout(() => window.print(), as === 'pdf' ? 50 : 0)
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3 print:hidden">
        <div>
          <h2 id="req-cert-title" className="font-serif text-2xl font-semibold text-stone-900">
            Certificate for {request.number}
          </h2>
          <p className="text-sm text-stone-600">Print it on the parish certificate paper, or save it as a PDF. Check the details against the register first.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close certificate"
          className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="px-6 pb-2">
        {cert ? (
          <CertificateSheet entry={cert.entry} signedBy={cert.signed_by ?? undefined} requestNumber={cert.request_number} purpose={cert.purpose} />
        ) : current && 'error' in current ? (
          current.error ? (
            <p role="alert" className="rounded-lg bg-gold-soft px-3 py-3 text-sm text-brown">
              {current.error}
            </p>
          ) : (
            <ErrorState what="the certificate" onRetry={() => setAttempt((n) => n + 1)} />
          )
        ) : (
          <LoadingState what="the certificate" variant="detail" />
        )}
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-stone-100 bg-ivory/50 px-6 py-4 sm:flex-row sm:justify-end print:hidden">
        <button type="button" onClick={onClose} className={btnSecondary}>
          Close
        </button>
        <button type="button" onClick={() => output('pdf')} disabled={!cert} className={`${btnSecondary} disabled:cursor-not-allowed disabled:opacity-50`}>
          <Icon name="download" className="size-4.5" />
          Download PDF
        </button>
        <button type="button" onClick={() => output('print')} disabled={!cert} className={`${btnPrimary} disabled:cursor-not-allowed disabled:opacity-50`}>
          <Icon name="file" className="size-4.5" />
          Print certificate
        </button>
      </div>
    </>
  )
}
