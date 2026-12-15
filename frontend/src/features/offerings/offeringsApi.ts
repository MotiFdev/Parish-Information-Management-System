import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '../../lib/api'

// Collection records staff and the priest keep (backend Api\OfferingController).
// A second person verifies each one; that fixes its split among the funds.

export interface Offering {
  id: string
  category: string
  description: string | null
  amount: number
  /** 'YYYY-MM-DD', the parish day it was received. */
  received_on: string
  recorded_by: string | null
  recorded_at: string | null
  /** Set for a fee paid on an appointment; change it from that appointment instead. */
  appointment_reference: string | null
  /** Set for a certificate fee paid on a record request; read-only here too. */
  request_reference?: string | null
  /** Null until a second person verifies it. A verified collection is locked. */
  verified_by: string | null
  verified_at: string | null
  /** Whether the signed-in person may verify it (not the one who recorded it, unless the priest). */
  can_verify: boolean
  /** Parish priest only: undo the verification so it can be corrected. */
  can_reopen: boolean
  /** Each fund's share: fixed once verified, a preview from the current percentages until then. */
  breakdown: { fund_key: string; fund_name: string; percent: number; amount: number }[]
}

export interface OfferingInput {
  category: string
  description: string
  /** As typed, e.g. "12500.50". */
  amount: string
  received_on: string
}

interface Ledger {
  data: Offering[]
  total: number
  categories: string[]
}

/** The ledger for a month range ('YYYY-MM'), newest first. */
export function useOfferings(from: string, to: string, enabled = true) {
  const [attempt, setAttempt] = useState(0)
  const key = enabled ? `${from}:${to}:${attempt}` : ''
  const [result, setResult] = useState<{ key: string; value: Ledger | 'error' } | null>(null)

  useEffect(() => {
    if (!key) return
    let cancelled = false
    api<Ledger>(`/api/offerings?${new URLSearchParams({ from, to })}`)
      .then((r) => !cancelled && setResult({ key, value: r }))
      .catch(() => !cancelled && setResult({ key, value: 'error' }))
    return () => {
      cancelled = true
    }
  }, [key, from, to])

  const state: Ledger | 'loading' | 'error' = result?.key === key ? result.value : 'loading'
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, reload }
}

export type SaveOfferingResult = { offering: Offering } | { errors: Partial<Record<keyof OfferingInput, string>> } | { message: string }

/** Adds an entry, or edits the one with `id`. */
export async function saveOffering(input: OfferingInput, id?: string): Promise<SaveOfferingResult> {
  try {
    return await api<{ offering: Offering }>(id ? `/api/offerings/${id}` : '/api/offerings', {
      method: id ? 'PATCH' : 'POST',
      body: { ...input, amount: input.amount.replace(/[,\s₱]/g, '') },
    })
  } catch (e) {
    if (!(e instanceof ApiError)) return { message: 'Could not save. Check the connection and try again.' }
    if (e.status !== 422) return { message: e.message }
    return { errors: { category: e.field('category'), description: e.field('description'), amount: e.field('amount'), received_on: e.field('received_on') } }
  }
}

export async function deleteOffering(id: string): Promise<string | null> {
  try {
    await api(`/api/offerings/${id}`, { method: 'DELETE' })
    return null
  } catch (e) {
    return e instanceof ApiError ? e.message : 'Could not delete. Check the connection and try again.'
  }
}

/** Verifies a collection, or (priest) reopens a verified one. Returns the updated entry, or an error message. */
export async function setVerified(id: string, verify: boolean): Promise<{ offering: Offering } | { message: string }> {
  try {
    return await api<{ offering: Offering }>(`/api/offerings/${id}/${verify ? 'verify' : 'reopen'}`, { method: 'POST' })
  } catch (e) {
    return { message: e instanceof ApiError ? e.message : 'Could not save. Check the connection and try again.' }
  }
}
