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
  /** Null for a fund since removed from the allocation that still holds money or spending. */
  percent: number | null
  /** From collections verified in the period. */
  allocated: number
  spent: number
  /** allocated − spent in the period; negative when overspent. */
  remaining: number
  /** How much the period's spending went over the period's allocation. */
  excess: number
  /** Running balance at the end of the period: everything allocated to the fund, less everything paid from it. */
  balance: number
}

export interface MonthTotals {
  month: string
  collections: number
  disbursements: number
  net: number
}

export interface FinanceSummary {
  month: string
  currency: 'PHP'
  opening_balance: number
  fund_balance: number
  income: number
  expenses: number
  net: number
  /** The month's collections not verified yet, so not in any fund. */
  unallocated: number
  /** Every collection not yet verified, in any month. */
  waiting: { entries: number; total: number }
  allocation: FundLine[]
  income_by_category: { category: string; total: number }[]
  /** The six months up to and including this one. */
  trend: MonthTotals[]
}

export type ReportPeriod = 'monthly' | 'quarterly' | 'annual'

export interface FinanceReport {
  title: string
  period: string
  from: string
  to: string
  summary: {
    collections: number
    collection_entries: number
    verified: number
    unallocated: number
    unverified_entries: number
    disbursements: number
    disbursement_entries: number
    net: number
    opening_balance: number
    closing_balance: number
  }
  by_type: { category: string; entries: number; total: number }[]
  funds: FundLine[]
  /** Month by month, for quarterly and annual reports. */
  months: MonthTotals[]
  collections: { date: string; type: string; description: string | null; amount: number; recorded_by: string | null; verified_by: string | null }[]
  disbursements: {
    date: string
    fund: string
    description: string
    payee: string | null
    reference_no: string | null
    approved_by: string | null
    receipts: number
    amount: number
  }[]
}

export interface Receipt {
  id: string
  file_name: string
  file_type: string
  file_size: number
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
  /** Who authorized the disbursement. */
  approved_by: string | null
  receipts: Receipt[]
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
  approved_by: string
  /** As typed, e.g. "12500.50". */
  amount: string
  spent_on: string
}

/** The secretary keeps the records; the priest reads the same figures from their own portal. */
export type FinancePortal = 'secretary' | 'priest'
const apiBase = (portal: FinancePortal) => (portal === 'priest' ? '/api/priest' : '/api/secretary')

/** Fetches `path` (nothing while it is empty) and keeps the last result per key; `reload` fetches again. */
function useLoad<T>(path: string) {
  const [attempt, setAttempt] = useState(0)
  const key = `${path}#${attempt}`
  const [result, setResult] = useState<{ key: string; value: T | 'error' } | null>(null)

  useEffect(() => {
    if (!path) return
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

export const useFinance = (month: string, portal: FinancePortal = 'secretary') => useLoad<FinanceSummary>(`${apiBase(portal)}/finance?month=${month}`)

export const useExpenses = (month: string, portal: FinancePortal = 'secretary') =>
  useLoad<{ data: Expense[]; total: number; approvers: string[] }>(`${apiBase(portal)}/expenses?${new URLSearchParams({ from: month, to: month })}`)

export const useFinanceReport = (query: string | null, portal: FinancePortal = 'secretary') =>
  useLoad<FinanceReport>(query ? `${apiBase(portal)}/finance/report?${query}` : '')

export const useFundAllocation = (portal: FinancePortal = 'secretary') => useLoad<FundAllocationSettings>(`${apiBase(portal)}/fund-allocation`)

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
    const keys: (keyof ExpenseInput)[] = ['fund_key', 'description', 'payee', 'reference_no', 'approved_by', 'amount', 'spent_on']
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

/** Uploads one receipt; returns the updated disbursement, or an error message. */
export async function addReceipt(expenseId: string, file: File): Promise<{ expense: Expense } | { message: string }> {
  const body = new FormData()
  body.append('file', file)
  try {
    return await api<{ expense: Expense }>(`/api/secretary/expenses/${expenseId}/receipts`, { method: 'POST', body })
  } catch (e) {
    return { message: e instanceof ApiError ? (e.field('file') ?? e.message) : 'Could not upload. Check the connection and try again.' }
  }
}

export async function removeReceipt(expenseId: string, receiptId: string): Promise<{ expense: Expense } | { message: string }> {
  try {
    return await api<{ expense: Expense }>(`/api/secretary/expenses/${expenseId}/receipts/${receiptId}`, { method: 'DELETE' })
  } catch (e) {
    return { message: e instanceof ApiError ? e.message : 'Could not remove. Check the connection and try again.' }
  }
}

/** A short-lived link to view a receipt. */
export const receiptLink = (expenseId: string, receiptId: string, portal: FinancePortal = 'secretary') =>
  api<{ url: string }>(`${apiBase(portal)}/expenses/${expenseId}/receipts/${receiptId}/link`).then((r) => r.url)
