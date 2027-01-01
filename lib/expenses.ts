import 'server-only'
import { supabase } from './supabase'
import type { Rec } from './records'
import { isIsoDate, myToday } from './shop-dates'
import { dateOf } from './lines'
import { isExpenseType, isSeasonExpense, SEASON, type Draft } from './expense-types'

// Saving and changing season expenses. Nothing is ever deleted: "remove" archives.

export const fileExt = (mime: string) => (mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg')
export const receiptPath = (sha: string, mime: string) => `receipts/${sha}.${fileExt(mime)}`

// Keep the original screenshot in the private vault. Null = could not be stored.
export async function storeReceipt(bytes: Buffer, sha: string, mime: string): Promise<string | null> {
  const path = receiptPath(sha, mime)
  const { error } = await supabase.storage.from('vault').upload(path, bytes, { contentType: mime, upsert: false })
  if (error && !/exist/i.test(error.message)) { console.error('[YUAN] receipt upload failed:', error.message); return null }
  return path
}

// Has this exact file been filed already? Removed (archived) ones may be filed again;
// `removed` makes the next once-only key different from the old one.
export async function filedBefore(sha: string): Promise<{ live: boolean; waiting: boolean; removed: number }> {
  const [recs, acts] = await Promise.all([
    supabase.from('records').select('status').eq('meta->>sha256', sha),
    supabase.from('agent_actions').select('id').like('idempotency_key', `photo:${sha}%`).eq('status', 'proposed').gt('expires_at', new Date().toISOString()),
  ])
  if (recs.error) throw new Error(recs.error.message)
  const removed = recs.data.filter(r => r.status === 'archived').length
  return { live: recs.data.length > removed, waiting: !!acts.data?.length, removed }
}

// The same amount, date and name is already saved → probably a second screenshot of it.
export const twinOf = (rows: Rec[], d: Draft) =>
  rows.find(r => isSeasonExpense(r) && Math.abs(Number(r.amount) - d.amount) < 0.005 && dateOf(r) === d.date && r.title.trim().toLowerCase() === d.title.trim().toLowerCase())

type Clean = Pick<Draft, 'title' | 'amount' | 'date' | 'type'>
// Never trust what the browser sends. Returns the clean fields or what is wrong.
export function cleanDraft(d: Partial<Draft>): { ok: true; d: Clean } | { ok: false; message: string } {
  const amount = Math.round(Number(d.amount) * 100) / 100
  const title = String(d.title ?? '').trim().slice(0, 120)
  const date = String(d.date ?? '')
  if (!title) return { ok: false, message: 'Please say what it was for.' }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000) return { ok: false, message: `Please check the amount for “${title}”.` }
  if (!isIsoDate(date) || date > myToday() || date < '2020-01-01') return { ok: false, message: `Please check the date for “${title}”. It can’t be in the future.` }
  if (!isExpenseType(d.type)) return { ok: false, message: `Please pick a category for “${title}”.` }
  return { ok: true, d: { title, amount, date, type: d.type } }
}

type Res = { ok: true; ids: number[] } | { ok: false; message: string }
export async function saveExpenses(drafts: Partial<Draft>[], by: string, file?: { sha: string; mime: string } | null): Promise<Res> {
  if (!Array.isArray(drafts) || !drafts.length || drafts.length > 30) return { ok: false, message: 'Nothing to save.' }
  const clean: Clean[] = []
  for (const x of drafts) { const c = cleanDraft(x); if (!c.ok) return c; clean.push(c.d) }

  let claimed: number | null = null
  let path: string | undefined
  if (file) {
    if (!/^[a-f0-9]{64}$/.test(file.sha)) return { ok: false, message: 'That screenshot could not be matched. Please upload it again.' }
    path = receiptPath(file.sha, file.mime)
    const { data } = await supabase.from('vault_files')
      .upsert({ sha256: file.sha, storage_path: path, mime: file.mime }, { onConflict: 'sha256', ignoreDuplicates: true }).select('id')
    claimed = data?.[0]?.id ?? null
    if (!claimed && (await filedBefore(file.sha)).live) return { ok: false, message: 'This screenshot was already saved, so I didn’t add it twice.' }
  }
  const { data, error } = await supabase.from('records').insert(clean.map(d => ({
    title: d.title, status: 'paid', amount: d.amount, category: 'cash_out', due_date: d.date,
    notes: `Added on the Expenses page by ${by}`,
    meta: { type: d.type, line: SEASON.line, source: 'expenses', ...(file ? { sha256: file.sha, storage_path: path } : {}) },
  }))).select('id')
  if (error || !data?.length) {
    console.error('[YUAN] expense save failed:', error?.message)
    if (claimed) await supabase.from('vault_files').delete().eq('id', claimed) // let them try again
    return { ok: false, message: 'Could not save. Please try again.' }
  }
  if (claimed) await supabase.from('vault_files').update({ record_id: data[0].id }).eq('id', claimed)
  return { ok: true, ids: data.map(r => r.id) }
}

async function getExpense(id: number): Promise<Rec | null> {
  const { data } = await supabase.from('records').select('*').eq('id', id).eq('category', 'cash_out').maybeSingle()
  return data && data.meta?.line === SEASON.line && data.meta?.type !== 'refund' ? (data as Rec) : null
}

// Change any of the fields; the rest stay as they are.
export async function editExpense(id: number, patch: Partial<Draft>): Promise<{ ok: boolean; message?: string; rec?: Rec }> {
  const r = await getExpense(id)
  if (!r || r.status === 'archived') return { ok: false, message: 'That expense is no longer there.' }
  const c = cleanDraft({ title: r.title, amount: Number(r.amount), date: dateOf(r), type: isExpenseType(r.meta.type) ? r.meta.type : 'other', ...patch })
  if (!c.ok) return c
  const { data, error } = await supabase.from('records')
    .update({ title: c.d.title, amount: c.d.amount, due_date: c.d.date, meta: { ...r.meta, type: c.d.type } }).eq('id', id).select().single()
  return error ? { ok: false, message: 'Could not save. Please try again.' } : { ok: true, rec: data as Rec }
}

export async function archiveExpense(id: number, gone: boolean): Promise<{ ok: boolean; message?: string; rec?: Rec }> {
  const r = await getExpense(id)
  if (!r) return { ok: false, message: 'That expense is no longer there.' }
  const { error } = await supabase.from('records').update({ status: gone ? 'archived' : 'paid' }).eq('id', id)
  return error ? { ok: false, message: 'Could not save. Please try again.' } : { ok: true, rec: r }
}
