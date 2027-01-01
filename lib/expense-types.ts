import type { Rec } from './records'
import { dateOf, getLine, isLive } from './lines'

// 👉 Season expenses: the three groups, and which season we are counting.
//    Pure data + functions, safe in server and client code.
//    An expense is a normal Cash Out row (meta.type + meta.line), so Cash Out, the
//    dashboard and this page always agree. New season? Change SEASON below.

export type ExpenseType = 'packaging' | 'delivery' | 'other'
export const EXPENSE_TYPES: { key: ExpenseType; label: string; ico: string; color: string }[] = [
  { key: 'packaging', label: 'Packaging', ico: '📦', color: 'var(--lav-deep)' },
  { key: 'delivery', label: 'Delivery', ico: '🚚', color: 'var(--pink-deep)' },
  { key: 'other', label: 'Others', ico: '🧾', color: 'var(--mint-deep)' },
]
export const SEASON = { label: 'Durian season 2026/27', line: 'duryuan', start: '2026-12-01' } as const

export const isExpenseType = (v: unknown): v is ExpenseType => EXPENSE_TYPES.some(t => t.key === v)
export const typeInfo = (t: ExpenseType) => EXPENSE_TYPES.find(x => x.key === t)!
export const expenseType = (r: Pick<Rec, 'meta'>): ExpenseType => (isExpenseType(r.meta?.type) ? r.meta.type : 'other')
export const money = (n: number) => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// One expense read from a screenshot (or typed), before it is saved.
export type Draft = { title: string; amount: number; date: string; type: ExpenseType; sure: boolean; noDate?: boolean }

// Counted this season: durian money out since the season started. Refunds to
// customers are not a running cost, so they stay in Cash Out only.
export const isSeasonExpense = (r: Rec) =>
  r.category === 'cash_out' && isLive(r) && getLine(r) === SEASON.line && dateOf(r) >= SEASON.start && r.meta?.type !== 'refund'

export function seasonTotals(rows: Rec[]) {
  const mine = rows.filter(isSeasonExpense)
  const by: Record<ExpenseType, number> = { packaging: 0, delivery: 0, other: 0 }
  for (const r of mine) by[expenseType(r)] += Number(r.amount || 0)
  return { rows: mine, by, total: by.packaging + by.delivery + by.other }
}
