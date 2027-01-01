'use server'
import { revalidatePath } from 'next/cache'
import { requireUser, logActivity } from '@/lib/users'
import { archiveExpense, editExpense, saveExpenses } from '@/lib/expenses'
import { money, type Draft } from '@/lib/expense-types'

// Everyone with the Expenses tab may use these; each one is in Admin → history.
type Res = { ok: boolean; message?: string }
const OUT: Res = { ok: false, message: 'Please log in again.' }
const guard = async () => { try { return await requireUser('expenses') } catch { return null } }
const refresh = () => { for (const p of ['/expenses', '/cash-out', '/']) revalidatePath(p) }

export async function addExpenses(drafts: Partial<Draft>[], file: { sha: string; mime: string } | null): Promise<Res> {
  const me = await guard(); if (!me) return OUT
  const r = await saveExpenses(drafts, me.display_name, file)
  if (!r.ok) return r
  const sum = drafts.reduce((s, d) => s + Number(d.amount || 0), 0)
  await logActivity(me, 'expense.add', `Added ${r.ids.length === 1 ? `expense ${drafts[0].title}` : `${r.ids.length} expenses`} (${money(sum)})`, { ids: r.ids })
  refresh()
  return { ok: true }
}

export async function changeExpense(id: number, patch: Partial<Draft>): Promise<Res> {
  const me = await guard(); if (!me) return OUT
  const r = await editExpense(id, patch)
  if (!r.ok) return { ok: false, message: r.message }
  await logActivity(me, 'expense.edit', `Changed expense ${r.rec!.title} (${money(r.rec!.amount)})`, { id, patch })
  refresh()
  return { ok: true }
}

export async function removeExpense(id: number, gone: boolean): Promise<Res> {
  const me = await guard(); if (!me) return OUT
  const r = await archiveExpense(id, gone)
  if (!r.ok) return { ok: false, message: r.message }
  await logActivity(me, gone ? 'expense.remove' : 'expense.restore', `${gone ? 'Removed' : 'Put back'} expense ${r.rec!.title} (${money(r.rec!.amount)})`, { id })
  refresh()
  return { ok: true }
}
