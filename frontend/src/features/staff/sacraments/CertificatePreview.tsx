import { Dialog } from '../../../components/ui/Dialog'
import { Icon } from '../../../components/ui/Icon'
import { btnPrimary, btnSecondary } from '../../../components/ui/styles'
import type { RegisterEntry } from '../../priest/registerData'
import { CertificateSheet } from './CertificateSheet'

// "Generate Certificate preview" from section 4.3. It is a draft on purpose: a
// certificate is only issued through a Certificate Request the priest approves
// and signs (section 1), so this never stands in for that.
export function CertificatePreview({ entry, onClose }: { entry: RegisterEntry | null; onClose: () => void }) {
  return (
    <Dialog open={entry !== null} onClose={onClose} labelledBy="cert-title" className="m-auto w-[calc(100%-2rem)] max-w-3xl rounded-2xl">
      {entry && (
        <>
          <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3 print:hidden">
            <div>
              <h2 id="cert-title" className="font-serif text-2xl font-semibold text-stone-900">
                Certificate preview
              </h2>
              <p className="text-sm text-stone-600">A draft for checking the wording. It is not valid until the priest signs it.</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close preview" className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800">
              <Icon name="close" />
            </button>
          </div>

          <div className="px-6 pb-2">
            <CertificateSheet entry={entry} draft />
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-stone-100 bg-ivory/50 px-6 py-4 sm:flex-row sm:justify-end print:hidden">
            <button type="button" onClick={onClose} className={btnSecondary}>
              Close
            </button>
            <button type="button" onClick={() => window.print()} className={btnPrimary}>
              <Icon name="file" className="size-4.5" />
              Print draft
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}
