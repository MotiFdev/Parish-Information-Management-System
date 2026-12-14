import { useState } from 'react'
import { useToast } from '../../components/toast/toastContext'
import { ErrorState, LoadingState } from '../../components/ui/DataState'
import { Drawer } from '../../components/ui/Drawer'
import { Icon } from '../../components/ui/Icon'
import { Pagination } from '../../components/ui/Pagination'
import { btnPrimary, cardClass, inputClass } from '../../components/ui/styles'
import { HouseholdDetail } from '../../features/staff/parishioners/HouseholdDetail'
import { HouseholdForm } from '../../features/staff/parishioners/HouseholdForm'
import { chapelName, fullName, householdAddress, sonaName } from '../../features/staff/parishioners/parishionerData'
import { saveHousehold, useDirectory } from '../../features/staff/parishioners/parishionersApi'
import { useStaffDefaults } from '../../features/staff/settings/settingsApi'
import { StaffLayout } from '../../layouts/StaffLayout'
import { navigate, useLocation } from '../../lib/router'

const PATH = '/secretary/households'
const cellLabel = 'block text-xs text-stone-500 lg:hidden'

export default function HouseholdsPage() {
  const pageSize = Number(useStaffDefaults().pageSize)
  const { query } = useLocation()
  const { toast } = useToast()
  const { state, reload, refresh, put } = useDirectory()
  const [search, setSearch] = useState('')
  const [sonaId, setSonaId] = useState('')
  const [page, setPage] = useState(0)

  const ready = typeof state === 'object'
  const people = ready ? state.people : []
  const households = ready ? state.households : []
  const sonas = ready ? state.sonas : []
  const byId = new Map(people.map((p) => [p.id, p]))
  const members = new Map<string, number>()
  for (const p of people) if (p.householdId && !p.archived) members.set(p.householdId, (members.get(p.householdId) ?? 0) + 1)

  // Matches the number, the address, or anyone living there.
  const q = search.trim().toLowerCase()
  const filtered = households.filter(
    (h) =>
      (!sonaId || h.sonaId === sonaId) &&
      (!q ||
        [h.number, householdAddress(h)].some((v) => v.toLowerCase().includes(q)) ||
        people.some((p) => p.householdId === h.id && fullName(p).toLowerCase().includes(q))),
  )
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pageCount - 1)
  const rows = filtered.slice(current * pageSize, (current + 1) * pageSize)

  // ?household=ID opens it; ?edit=ID or ?edit=new opens the form.
  const viewing = households.find((h) => h.id === query.get('household')) ?? null
  const editParam = query.get('edit')
  const editing = editParam === 'new' ? 'new' : (households.find((h) => h.id === editParam) ?? null)
  const go = (params: Record<string, string>, replace = false) => {
    const qs = new URLSearchParams(params).toString()
    navigate(qs ? `${PATH}?${qs}` : PATH, { replace })
  }
  const close = () => go({}, true)

  return (
    <StaffLayout activeHref={PATH}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-4xl font-semibold text-stone-900">Households</h1>
          <p className="mt-1 max-w-2xl text-stone-600">Families grouped under one household number, with their head, address, and chapel.</p>
        </div>
        <button type="button" onClick={() => go({ edit: 'new' })} disabled={!ready} className={`${btnPrimary} shrink-0`}>
          <Icon name="plus" className="size-4.5" />
          Register household
        </button>
      </div>

      <div className="mt-6">
        {!ready ? (
          <div className={cardClass}>
            {state === 'loading' ? (
              <LoadingState what="the households" variant="table" />
            ) : (
              <ErrorState what="the households" help="If it keeps happening, tell the system administrator." onRetry={reload} />
            )}
          </div>
        ) : households.length === 0 ? (
          <div className={`${cardClass} px-5 py-12 text-center`}>
            <p className="font-semibold text-stone-800">No households yet</p>
            <p className="mt-1 text-sm text-stone-600">Register the first household, then add its members from their parishioner records.</p>
          </div>
        ) : (
          <>
            <div className="grid gap-2 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <div className="relative">
                <label htmlFor="hq" className="sr-only">
                  Search households
                </label>
                <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-stone-500" />
                <input
                  id="hq"
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(0)
                  }}
                  placeholder="Household number, member name, street, or barangay"
                  className={`${inputClass} pl-10`}
                />
              </div>
              <select
                aria-label="Sona"
                value={sonaId}
                onChange={(e) => {
                  setSonaId(e.target.value)
                  setPage(0)
                }}
                className={inputClass}
              >
                <option value="">All Sonas</option>
                {sonas.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-2 text-sm text-stone-600">{households.length} households registered</p>

            <section aria-label="Households" className="mt-2 rounded-2xl border border-stone-200 bg-white">
              {filtered.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  <p className="font-semibold text-stone-800">No households match</p>
                  <p className="mt-1 text-sm text-stone-600">Try the household number or a surname alone.</p>
                </div>
              ) : (
                <>
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-stone-200 text-stone-600 max-lg:sr-only">
                      <tr>
                        <th scope="col" className="px-5 py-3 font-semibold">
                          Household
                        </th>
                        <th scope="col" className="px-3 py-3 font-semibold">
                          Address
                        </th>
                        <th scope="col" className="px-3 py-3 font-semibold">
                          Sona and chapel
                        </th>
                        <th scope="col" className="px-3 py-3 text-right font-semibold">
                          Members
                        </th>
                        <th scope="col" className="px-5 py-3">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {rows.map((h) => {
                        const head = h.headId ? byId.get(h.headId) : undefined
                        return (
                          <tr
                            key={h.id}
                            className="max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-2.5 max-lg:px-5 max-lg:py-4 sm:max-lg:grid-cols-3"
                          >
                            <td className="lg:px-5 lg:py-3 max-lg:col-span-2 sm:max-lg:col-span-3">
                              <span className="block font-semibold text-stone-900 tabular-nums">{h.number}</span>
                              <span className="block text-stone-600">{head ? fullName(head) : 'No head recorded'}</span>
                            </td>
                            <td className="text-stone-800 lg:px-3 lg:py-3">
                              <span className={cellLabel}>Address</span>
                              {householdAddress(h)}
                            </td>
                            <td className="lg:px-3 lg:py-3">
                              <span className={cellLabel}>Sona and chapel</span>
                              <span className="block text-stone-800">{sonaName(sonas, h.sonaId).replace(/^Sona /, '') || 'Not recorded'}</span>
                              <span className="block text-xs text-stone-600">{chapelName(sonas, h.sonaId, h.chapelId)}</span>
                            </td>
                            <td className="text-stone-800 tabular-nums lg:px-3 lg:py-3 lg:text-right">
                              <span className={cellLabel}>Members</span>
                              {members.get(h.id) ?? 0}
                            </td>
                            <td className="lg:px-5 lg:py-2 max-lg:col-span-2 sm:max-lg:col-span-3">
                              <div className="flex gap-2 lg:justify-end">
                                <button
                                  type="button"
                                  onClick={() => go({ household: h.id })}
                                  aria-label={`View household ${h.number}`}
                                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-stone-300 bg-white px-3.5 font-semibold text-forest hover:border-forest/50 hover:bg-forest-soft lg:flex-none"
                                >
                                  View
                                </button>
                                <button
                                  type="button"
                                  onClick={() => go({ edit: h.id })}
                                  aria-label={`Edit household ${h.number}`}
                                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 font-semibold text-forest hover:bg-forest-soft lg:flex-none"
                                >
                                  <Icon name="pencil" className="size-4" />
                                  Edit
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  <Pagination page={current} pageSize={pageSize} total={filtered.length} onPage={setPage} noun={['household', 'households']} />
                </>
              )}
            </section>
          </>
        )}
      </div>

      <Drawer open={viewing !== null && !editing} onClose={() => viewing && !editing && close()} labelledBy="hd-title">
        {viewing && !editing && (
          <HouseholdDetail key={viewing.id} household={viewing} people={people} sonas={sonas} onEdit={() => go({ edit: viewing.id }, true)} onClose={close} />
        )}
      </Drawer>

      <Drawer open={editing !== null} onClose={() => editing && close()} labelledBy="hf-title">
        {editing && (
          <HouseholdForm
            key={editing === 'new' ? 'new' : editing.id}
            household={editing === 'new' ? undefined : editing}
            people={people}
            sonas={sonas}
            onCancel={() => (editing === 'new' ? close() : go({ household: editing.id }, true))}
            onSave={async (input) => {
              const result = await saveHousehold(editing === 'new' ? null : editing.id, input)
              if ('errors' in result) return result.errors
              if ('message' in result) {
                toast(result.message)
                return
              }
              put({ household: result.household })
              // A head moves into the household, so their record (and any household they headed) changed too.
              if (result.household.headId !== (editing === 'new' ? null : editing.headId)) refresh()
              toast(editing === 'new' ? `Household ${result.household.number} registered.` : `Saved changes to household ${result.household.number}.`)
              go({ household: result.household.id }, true)
            }}
          />
        )}
      </Drawer>
    </StaffLayout>
  )
}
