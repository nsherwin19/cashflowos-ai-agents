import 'server-only'
import { createHash } from 'crypto'
import { supabaseConfigured } from './supabase'
import { bumpDailyCounter } from './bot-memory'
import { getRecords, type Rec } from './records'
import { runAutopilot, proposeAndNotify } from './actions'
import { readExpenses } from './vision'
import { getSettings } from './shop'
import { dayLabel, myToday } from './shop-dates'
import { editExpense, filedBefore, storeReceipt, twinOf } from './expenses'
import { EXPENSE_TYPES, expenseType, isExpenseType, money, SEASON, seasonTotals, typeInfo, type Draft, type ExpenseType } from './expense-types'
import { downloadFileBytes, getFilePath, sendMessage, sendWithButtons } from './telegram'

// Apple and season expenses: a screenshot sent on Telegram is read, sorted into
// packaging / delivery / others and filed. Small and clear → done, with /undo.
// Over the auto-file limit, unclear, or maybe a repeat → ✅ / ❌ buttons first.
// Runs inside after(), so the webhook has already answered Telegram.

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
const MIME = new Set(['image/jpeg', 'image/png', 'application/pdf'])
const MAX_BYTES = 8 * 1024 * 1024
const DAILY_CAP = 60 // screenshots read per chat per day, so a stuck sender can't burn credit
const PAGE = 'https://theyuanfamily.com/expenses'

const label = (t: ExpenseType) => `${typeInfo(t).ico} ${typeInfo(t).label}`
// "Not right? Move it to …" buttons under a filed expense.
export const moveButtons = (id: number, now: ExpenseType) =>
  [EXPENSE_TYPES.filter(t => t.key !== now).map(t => ({ text: `Move to ${t.ico} ${t.label}`, callback_data: `exp:${id}:${t.key}` }))]

export function seasonLine(rows: Rec[], t?: ExpenseType): string {
  const s = seasonTotals(rows)
  return `Season so far: <b>${money(s.total)}</b>${t ? ` (${typeInfo(t).label} ${money(s.by[t])})` : ''}`
}

// A tap on a "Move to" button.
export async function moveExpense(id: number, type: string): Promise<{ toast: string; text?: string; buttons?: ReturnType<typeof moveButtons> }> {
  if (!Number.isFinite(id) || !isExpenseType(type)) return { toast: 'Unknown button.' }
  const r = await editExpense(id, { type })
  if (!r.ok || !r.rec) return { toast: r.message || 'Could not change it.' }
  return { toast: 'Moved ✅', text: `${label(type)} ← ${esc(r.rec.title)} ${money(r.rec.amount)}\n${seasonLine(await getRecords(), type)}`, buttons: moveButtons(id, type) }
}

export async function runPhotoPipeline(msg: any, limit: number): Promise<void> {
  const chatId = msg.chat?.id
  const photo = msg.photo?.length ? msg.photo[msg.photo.length - 1] : null
  const file = photo ?? msg.document
  if (!file?.file_id) return
  const mime: string = photo ? 'image/jpeg' : (msg.document.mime_type || '').toLowerCase()
  const tooBig = () => sendMessage(chatId, '📁 That file is over 8 MB. Please send a smaller photo or PDF.')
  if (Number(file.file_size || 0) > MAX_BYTES) { await tooBig(); return }
  if (!MIME.has(mime)) { await sendMessage(chatId, '📁 I can read photos, screenshots (JPG/PNG) and PDFs, but not this kind of file.'); return }

  const info = await getFilePath(file.file_id)
  const bytes = info && !(info.file_size && info.file_size > MAX_BYTES) ? await downloadFileBytes(info.file_path) : null
  if (!bytes?.length) { await sendMessage(chatId, '📁 I couldn’t get that file from Telegram. Please send it again.'); return }
  if (bytes.length > MAX_BYTES) { await tooBig(); return }
  if (!supabaseConfigured) { await sendMessage(chatId, '⚠️ The database isn’t connected, so I can’t save this.'); return }

  const sha = createHash('sha256').update(bytes).digest('hex')
  const before = await filedBefore(sha)
  if (before.live) { await sendMessage(chatId, '📁 You’ve already sent me this exact one, so I didn’t add it twice.'); return }
  if (before.waiting) { await sendMessage(chatId, '📁 I’m still waiting for your answer on this one. Check the buttons above.'); return }
  if (await bumpDailyCounter(chatId, 'vision', myToday()) > DAILY_CAP) {
    await sendMessage(chatId, `📸 That’s today’s limit of ${DAILY_CAP} screenshots. It resets tomorrow, or add it here: ${PAGE}`); return
  }

  const hint = String(msg.caption || '').trim()
  const [rows, settings, path] = await Promise.all([getRecords(), getSettings(), storeReceipt(bytes, sha, mime)])
  const r = await readExpenses(bytes.toString('base64'), mime, { today: myToday(), payee: settings.payee_name, hint })
  // A removed one may be sent again: a new once-only key, never the old one.
  const key = `photo:${sha}${before.removed ? `:again${before.removed}` : ''}`
  const base = { sha256: sha, storage_path: path, mime, size_bytes: bytes.length, uploaded_by_chat_id: chatId, line: SEASON.line }

  if (r.kind === 'money_in') {
    await sendMessage(chatId, `💰 This looks like money coming <b>in</b>${r.items[0] ? ` (${money(r.items[0].amount)})` : ''}, so I didn’t add it to expenses.\nIf you did pay this, tell me, e.g. “spent RM45 on Lalamove”.`)
    return
  }
  if (r.kind === 'unclear') {
    const row = await proposeAndNotify({
      agentKey: 'vault', idempotencyKey: key, chatId,
      payload: { ...base, kind: 'doc', merchant: hint || msg.document?.file_name || undefined },
      text: '🗂️ I can’t see an expense amount here. If it is one, tap ❌ and tell me, e.g. “spent RM45 on Lalamove”. Or keep it in your Vault as a document?',
    })
    if (!row) await sendMessage(chatId, '📁 You’ve already answered this one.')
    return
  }

  const filed: { d: Draft; undo: number; id: number }[] = []
  let asked = 0, skipped = 0
  for (const [i, d] of r.items.entries()) {
    const twin = twinOf(rows, d)
    const payload = { ...base, kind: 'receipt', merchant: d.title, amount: d.amount, date: d.date, type: d.type, category: typeInfo(d.type).label, idempotencyKey: i ? `${key}:${i}` : key }
    if (d.sure && !twin && d.amount <= limit) {
      const done = await runAutopilot('expense', { ...payload, auto: true })
      if (done) filed.push({ d, undo: done.row.id, id: done.result.record_id }); else skipped++
    } else {
      const why = twin ? 'It looks the same as one you already have.' : !d.sure ? 'I’m not sure I read it right, so please check the amount.' : `It’s over your RM${limit} limit, so I’m asking first.`
      const row = await proposeAndNotify({
        agentKey: 'expense', idempotencyKey: payload.idempotencyKey, payload, chatId,
        text: `${label(d.type)} <b>${money(d.amount)}</b> · ${esc(d.title)} · ${dayLabel(d.date)}${d.noDate ? ' (no date shown, so I used today)' : ''}\n${why} Add it to expenses?`,
      })
      if (row) asked++; else skipped++
    }
  }

  if (filed.length) {
    const now = await getRecords()
    if (filed.length === 1) {
      const { d, undo, id } = filed[0]
      await sendWithButtons(chatId,
        `✅ ${label(d.type)} <b>${money(d.amount)}</b> · ${esc(d.title)} · ${dayLabel(d.date)}${d.noDate ? ' (no date shown, so I used today)' : ''}\n${seasonLine(now, d.type)}\nWrong? Reply <code>/undo-${undo}</code> within 24h.`,
        moveButtons(id, d.type))
    } else {
      await sendMessage(chatId, `✅ Added ${filed.length} expenses, <b>${money(filed.reduce((s, f) => s + f.d.amount, 0))}</b>:\n` +
        filed.map(f => `${typeInfo(f.d.type).ico} ${money(f.d.amount)} · ${esc(f.d.title)} · ${dayLabel(f.d.date)} <code>/undo-${f.undo}</code>`).join('\n') +
        `\n${seasonLine(now)}\nTo change a category: ${PAGE}`)
    }
  }
  if (skipped && !filed.length && !asked) await sendMessage(chatId, '⚠️ I couldn’t add that one. It may have been handled already. You can add it here: ' + PAGE)
}

// The reply after ✅ Approve on an expense. Null = not a season expense.
export async function approvedExpense(result: any): Promise<{ text: string; buttons: ReturnType<typeof moveButtons> } | null> {
  if (result?.kind !== 'expense' || !isExpenseType(result.type) || !result.record_id) return null
  return { text: `✅ Added ${money(result.amount)} · ${esc(String(result.title))} to ${label(result.type)}.\n${seasonLine(await getRecords(), result.type)}`, buttons: moveButtons(result.record_id, result.type) }
}

// The bot's read tool: season totals and the latest rows.
export function seasonExpensesTool(rows: Rec[]): string {
  const s = seasonTotals(rows)
  const latest = [...s.rows].sort((a, b) => String(b.due_date).localeCompare(String(a.due_date)) || b.id - a.id).slice(0, 15)
  return JSON.stringify({
    season: SEASON.label, counted_from: SEASON.start, total: money(s.total), number_of_expenses: s.rows.length,
    packaging: money(s.by.packaging), delivery: money(s.by.delivery), others: money(s.by.other),
    latest: latest.map(r => ({ what: r.title, amount: money(r.amount), date: r.due_date, category: typeInfo(expenseType(r)).label })), page: PAGE,
  })
}
