import type { ReactNode } from 'react'
import { Icon } from '../../../components/ui/Icon'
import { btnPrimary, btnSecondary } from '../../../components/ui/styles'
import { navigate } from '../../../lib/router'
import { Person } from './ParishionerDetail'
import { byRole, chapelName, fullName, householdAddress, sonaName, type DirectorySona, type Household, type Parishioner } from './parishionerData'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-stone-100 px-5 py-5 first:border-t-0">
      <h3 className="mb-3 font-semibold text-stone-900">{title}</h3>
      {children}
    </section>
  )
}

interface Props {
  household: Household
  people: Parishioner[]
  sonas: DirectorySona[]
  onEdit: () => void
  onClose: () => void
}

export function HouseholdDetail({ household: h, people, sonas, onEdit, onClose }: Props) {
  const members = people.filter((p) => p.householdId === h.id).sort(byRole)
  const head = members.find((p) => p.id === h.headId)
  const open = (p: Parishioner) => navigate(`/secretary/parishioners?person=${p.id}`)

  return (
    <article aria-labelledby="hd-title" className="flex h-full flex-col bg-white">
      <header className="flex items-start gap-3 border-b border-stone-200 px-5 pt-5 pb-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-stone-600">Household</p>
          <h2 id="hd-title" className="font-serif text-3xl font-semibold text-stone-900 tabular-nums">
            {h.number}
          </h2>
          <p className="text-stone-700">{head ? `Head: ${fullName(head)}` : 'No head recorded'}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
        >
          <Icon name="close" />
        </button>
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <Section title="Address">
          <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
            {(
              [
                ['Address', householdAddress(h) || 'Not recorded'],
                ['Sona', sonaName(sonas, h.sonaId) || 'Not recorded'],
                ['Chapel (GKK)', chapelName(sonas, h.sonaId, h.chapelId) || 'Not recorded'],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className={k === 'Address' ? 'sm:col-span-2' : ''}>
                <dt className="text-stone-600">{k}</dt>
                <dd className="font-medium break-words text-stone-900">{v}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title={`Members (${members.length})`}>
          {members.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {members.map((m) => (
                <li key={m.id}>
                  <Person p={m} role={m.relationship === 'Head' ? 'Head of the household' : m.relationship || 'Relationship not recorded'} onOpen={open} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-600">No members yet.</p>
          )}
          <p className="mt-3 text-sm text-stone-600">
            To move someone already in the directory here, edit their parishioner record and choose this household. Their sacramental records stay with them.
          </p>
        </Section>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-stone-200 bg-ivory px-5 py-4 sm:flex-row sm:justify-end [&>button]:whitespace-nowrap">
        <button type="button" onClick={() => navigate(`/secretary/parishioners?edit=new&household=${h.id}`)} className={btnSecondary}>
          <Icon name="userPlus" className="size-4.5" />
          Add new member
        </button>
        <button type="button" onClick={onEdit} className={btnPrimary}>
          <Icon name="pencil" className="size-4.5" />
          Edit
        </button>
      </div>
    </article>
  )
}
