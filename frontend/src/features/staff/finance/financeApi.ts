import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '../../../lib/api'

// Collections & Funds (backend Staff\FinanceController, ExpenseController,
// FundAllocationController). Every amount is in Philippine pesos.

export interface Fund {
  /** Omitted for a fund added in Settings and not saved yet. */
  key?: string
  name: string
  percent: number
}

export interface FundAllocationSettings {
  funds: Fund[]
  opening_balance: number
  /** The suggested split, for "Restore the suggested split". */
  defaults: Fund[]
}

export interface FundLine {
  key: string
  name: string
  /** Null for spending charged to a fund since removed from the allocation. */
  percent: number | null
  allocated: number
  spent: number
  remaining: number
}

export interface FinanceSummary {
  month: string
  currency: 'PHP'
  opening_balance: number
  fund_balance: number
  income: number
  expenses: number
  net: number
  allocation: FundLine[]
  income_by_category: { category: string; total: number }[]
}

export interface Expense {
  id: string
  fund_key: string
  fund_name: string
  /** False once the fund is removed from the allocation. */
  fund_current: boolean
  description: string
  payee: string | null
  reference_no: string | null
  amount: number
  /** 'YYYY-MM-DD' */
  spent_on: string
  recorded_by: string | null
  recorded_at: string | null
}

export interface ExpenseInput {
  fund_key: string
  description: string
  payee: string
  reference_no: string
  /** As typed, e.g. "12500.50". */
  amount: string
  spent_on: string
}

/** Fetches `path` and keeps the last result per key; `reload` fetches again. */
function useLoad<T>(path: string) {
  const [attempt, setAttempt] = useState(0)
  const key = `${path}#${attempt}`
  const [result, setResult] = useState<{ key: string; value: T | 'error' } | null>(null)

  useEffect(() => {
    let cancelled = false
    api<T>(path)
      .then((r) => !cancelled && setResult({ key, value: r }))
      .catch(() => !cancelled && setResult({ key, value: 'error' }))
    return () => {
      cancelled = true
    }
  }, [key, path])

  const state: T | 'loading' | 'error' = result?.key === key ? result.value : 'loading'
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, reload }
}

export const useFinance = (month: string) => useLoad<FinanceSummary>(`/api/secretary/finance?month=${month}`)

export const useExpenses = (month: string) =>
  useLoad<{ data: Expense[]; total: number }>(`/api/secretary/expenses?${new URLSearchParams({ from: month, to: month })}`)

export const useFundAllocation = () => useLoad<FundAllocationSettings>('/api/secretary/fund-allocation')

export async function saveFundAllocation(funds: Fund[], openingBalance: number) {
  return api<FundAllocationSettings>('/api/secretary/fund-allocation', { method: 'PUT', body: { funds, opening_balance: openingBalance } })
}

export type SaveExpenseResult = { expense: Expense } | { errors: Partial<Record<keyof ExpenseInput, string>> } | { message: string }

/** Adds an expense, or edits the one with `id`. */
export async function saveExpense(input: ExpenseInput, id?: string): Promise<SaveExpenseResult> {
  try {
    return await api<{ expense: Expense }>(id ? `/api/secretary/expenses/${id}` : '/api/secretary/expenses', {
      method: id ? 'PATCH' : 'POST',
      body: { ...input, amount: input.amount.replace(/[,\s₱]/g, '') },
    })
  } catch (e) {
    if (!(e instanceof ApiError)) return { message: 'Could not save. Check the connection and try again.' }
    if (e.status !== 422) return { message: e.message }
    const keys: (keyof ExpenseInput)[] = ['fund_key', 'description', 'payee', 'reference_no', 'amount', 'spent_on']
    return { errors: Object.fromEntries(keys.map((k) => [k, e.field(k)])) }
  }
}

export async function deleteExpense(id: string): Promise<string | null> {
  try {
    await api(`/api/secretary/expenses/${id}`, { method: 'DELETE' })
    return null
  } catch (e) {
    return e instanceof ApiError ? e.message : 'Could not delete. Check the connection and try again.'
  }
}

/** "15%" or "12.5%". */
export const percentText = (p: number) => `${Number(p.toFixed(2))}%`
