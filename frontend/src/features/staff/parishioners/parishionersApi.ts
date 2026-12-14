import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '../../../lib/api'
import type { ParishionerInput } from './ParishionerForm'
import type { HouseholdInput } from './HouseholdForm'
import type { DirectorySona, Household, Parishioner, ParishionerSacrament, Relationship } from './parishionerData'

// The staff Parishioners directory (backend Staff\ParishionerController).

interface ApiParishioner {
  id: string
  first_name: string
  middle_name: string | null
  last_name: string
  suffix: string | null
  sex: 'Female' | 'Male' | null
  date_of_birth: string | null
  place_of_birth: string | null
  contact_number: string | null
  email: string | null
  address_street: string | null
  address_barangay: string | null
  address_city: string | null
  chapel_id: string | null
  sona_id: string | null
  father_id: string | null
  mother_id: string | null
  household_id: string | null
  household_no: string | null
  relationship_to_head: Relationship | null
  is_archived: boolean
  sacraments: Array<{
    record_id: string
    type: ParishionerSacrament['type']
    date: string | null
    role: ParishionerSacrament['role']
    register: ParishionerSacrament['register']
  }>
}

interface ApiHousehold {
  id: string
  household_no: string
  head_id: string | null
  address_street: string
  address_barangay: string
  address_city: string
  chapel_id: string | null
  sona_id: string | null
}

export interface Directory {
  people: Parishioner[]
  households: Household[]
  sonas: DirectorySona[]
}

const toHousehold = (h: ApiHousehold): Household => ({
  id: h.id,
  number: h.household_no,
  headId: h.head_id,
  street: h.address_street,
  barangay: h.address_barangay,
  city: h.address_city,
  sonaId: h.sona_id ?? '',
  chapelId: h.chapel_id ?? '',
})

const toParishioner = (p: ApiParishioner): Parishioner => ({
  id: p.id,
  firstName: p.first_name,
  middleName: p.middle_name ?? '',
  lastName: p.last_name,
  suffix: p.suffix ?? '',
  sex: p.sex ?? '',
  dateOfBirth: p.date_of_birth ?? '',
  placeOfBirth: p.place_of_birth ?? '',
  contact: p.contact_number ?? '',
  email: p.email ?? '',
  street: p.address_street ?? '',
  barangay: p.address_barangay ?? '',
  city: p.address_city ?? '',
  sonaId: p.sona_id ?? '',
  chapelId: p.chapel_id ?? '',
  fatherId: p.father_id,
  motherId: p.mother_id,
  householdId: p.household_id,
  relationship: p.relationship_to_head ?? '',
  archived: p.is_archived,
  sacraments: p.sacraments.map((s) => ({
    recordId: s.record_id,
    type: s.type,
    date: s.date,
    role: s.role,
    register: s.register,
  })),
})

type DirectoryResponse = {
  data: ApiParishioner[]
  households: ApiHousehold[]
  sonas: DirectorySona[]
}
const toDirectory = (r: DirectoryResponse): Directory => ({
  people: r.data.map(toParishioner),
  households: r.households.map(toHousehold),
  sonas: r.sonas,
})

/**
 * The whole directory. `put` swaps in a saved person or household without reloading; `refresh` reloads quietly
 * after a save that can touch other records (a new household head changes the old head's record too).
 */
export function useDirectory() {
  const [attempt, setAttempt] = useState(0)
  // Tagged with the request it answers, so a retry shows loading without resetting state in the effect.
  const [result, setResult] = useState<{
    attempt: number
    value: Directory | 'error'
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    api<DirectoryResponse>('/api/secretary/parishioners')
      .then((r) => !cancelled && setResult({ attempt, value: toDirectory(r) }))
      .catch((e) => {
        console.error('Could not load the parishioner directory:', e)
        if (!cancelled) setResult({ attempt, value: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  const state: Directory | 'loading' | 'error' = result?.attempt === attempt ? result.value : 'loading'
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const refresh = useCallback(() => {
    api<DirectoryResponse>('/api/secretary/parishioners')
      .then((r) => setResult((x) => (x && x.value !== 'error' ? { ...x, value: toDirectory(r) } : x)))
      .catch(() => undefined)
  }, [])
  const put = useCallback((item: { person: Parishioner } | { household: Household }) => {
    setResult((r) => {
      if (!r || r.value === 'error') return r
      const swap = <T extends { id: string }>(list: T[], x: T) => (list.some((y) => y.id === x.id) ? list.map((y) => (y.id === x.id ? x : y)) : [...list, x])
      return {
        ...r,
        value:
          'person' in item
            ? { ...r.value, people: swap(r.value.people, item.person) }
            : {
                ...r.value,
                households: swap(r.value.households, item.household),
              },
      }
    })
  }, [])

  return { state, reload, refresh, put }
}

/** Form field => API field, both ways. */
const fields: Array<[keyof ParishionerInput, string]> = [
  ['firstName', 'first_name'],
  ['middleName', 'middle_name'],
  ['lastName', 'last_name'],
  ['suffix', 'suffix'],
  ['sex', 'sex'],
  ['dateOfBirth', 'date_of_birth'],
  ['placeOfBirth', 'place_of_birth'],
  ['contact', 'contact_number'],
  ['email', 'email'],
  ['street', 'address_street'],
  ['barangay', 'address_barangay'],
  ['city', 'address_city'],
  ['chapelId', 'chapel_id'],
  ['fatherId', 'father_id'],
  ['motherId', 'mother_id'],
  ['householdId', 'household_id'],
  ['relationship', 'relationship_to_head'],
]

export type SaveResult = { person: Parishioner } | { errors: Partial<Record<keyof ParishionerInput, string>> } | { message: string }

/** Adds (no id) or edits a parishioner. */
export async function saveParishioner(id: string | null, input: ParishionerInput): Promise<SaveResult> {
  const body = Object.fromEntries(fields.map(([k, f]) => [f, typeof input[k] === 'string' ? (input[k] as string).trim() || null : input[k]]))
  try {
    const r = await api<{ data: ApiParishioner }>(id ? `/api/secretary/parishioners/${id}` : '/api/secretary/parishioners', {
      method: id ? 'PATCH' : 'POST',
      body,
    })
    return { person: toParishioner(r.data) }
  } catch (e) {
    if (!(e instanceof ApiError)) return { message: 'Could not save. Try again.' }
    if (e.status !== 422) return { message: e.message }
    return {
      errors: Object.fromEntries(fields.map(([k, f]) => [k, e.field(f)])),
    }
  }
}

/** Archives or restores; resolves with the updated person, or a message to show. */
export async function setArchived(id: string, archived: boolean): Promise<{ person: Parishioner } | { message: string }> {
  try {
    const r = await api<{ data: ApiParishioner }>(`/api/secretary/parishioners/${id}/${archived ? 'archive' : 'restore'}`, { method: 'POST' })
    return { person: toParishioner(r.data) }
  } catch (e) {
    return {
      message: e instanceof ApiError && e.status !== 500 ? e.message : 'That could not be saved. Try again.',
    }
  }
}

const householdFields: Array<[keyof HouseholdInput, string]> = [
  ['headId', 'head_id'],
  ['street', 'address_street'],
  ['barangay', 'address_barangay'],
  ['city', 'address_city'],
  ['chapelId', 'chapel_id'],
]

export type HouseholdSaveResult = { household: Household } | { errors: Partial<Record<keyof HouseholdInput, string>> } | { message: string }

/** Registers (no id) or edits a household. */
export async function saveHousehold(id: string | null, input: HouseholdInput): Promise<HouseholdSaveResult> {
  const body = Object.fromEntries(householdFields.map(([k, f]) => [f, typeof input[k] === 'string' ? (input[k] as string).trim() || null : input[k]]))
  try {
    const r = await api<{ data: ApiHousehold }>(id ? `/api/secretary/households/${id}` : '/api/secretary/households', { method: id ? 'PATCH' : 'POST', body })
    return { household: toHousehold(r.data) }
  } catch (e) {
    if (!(e instanceof ApiError)) return { message: 'Could not save. Try again.' }
    if (e.status !== 422) return { message: e.message }
    return {
      errors: Object.fromEntries(householdFields.map(([k, f]) => [k, e.field(f)])),
    }
  }
}
