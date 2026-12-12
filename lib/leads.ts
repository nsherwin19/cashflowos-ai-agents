import 'server-only'
import { randomUUID } from 'crypto'
import { supabase } from './supabase'
import { getLine } from './lines'
import { runAutopilot } from './actions'
import type { Rec } from './records'
import type { InlineKeyboard } from './telegram'

// ============================================================
// Follow-up LEADS logged by the owner/staff from Telegram ("lead: …" or the
// add_lead AI tool), and the [✅ Done] [⏰ Tomorrow] [🗓 Next week] buttons that
// appear under the confirmation AND under each lead in the 9am brief.
// Callback data: ld:done:<recordId> · ld:tmr:<recordId> · ld:wk:<recordId>
// ============================================================

// Malaysia (UTC+8) calendar helpers.
export const mytToday = (now = Date.now()) => new Date(now + 8 * 3600_000).toISOString().slice(0, 10)
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// Lead statuses that still need a follow-up. ('open' is the Telegram-logged
// default; new/contacted/appointment are the older pipeline stages.)
export const OPEN_LEAD = new Set(['open', 'new', 'contacted', 'appointment'])

// Phone → digits in local form (0123456789) for matching.
export const localDigits = (s: unknown) => String(s ?? '').replace(/\D/g, '').replace(/^60/, '0')

// Phone → https://wa.me/60XXXXXXXXX (leading 0 → 60). null if it doesn't look like a number.
export function waLink(phone: unknown): string | null {
  let d = String(phone ?? '').replace(/\D/g, '')
  if (d.length < 8) return null
  if (d.startsWith('0')) d = '60' + d.slice(1)
  else if (d.startsWith('1') && d.length <= 10) d = '60' + d // "12-345 6789" typed without the 0
  return `https://wa.me/${d}`
}

const PHONE_RE = /(\+?6?0[\d\s-]{7,13}\d|\b1[\d\s-]{7,10}\d)/

function followUpFrom(text: string, today: string): string {
  const t = text.toLowerCase()
  const iso = t.match(/\b(20\d\d-\d\d-\d\d)\b/)
  if (iso) return iso[1]
  if (/\btoday\b/.test(t)) return today
  if (/\bnext week\b/.test(t)) return addDays(today, 7)
  const inN = t.match(/\bin (\d{1,2}) days?\b/)
  if (inN) return addDays(today, Number(inN[1]))
  return addDays(today, 1) // default: tomorrow
}

export type LeadDraft = {
  title: string
  customer: string
  phone?: string
  customer_id?: number
  line?: string
  follow_up: string
}

// Work out a lead from free text + the saved customers. Deterministic, no AI.
export function draftLead(
  text: string,
  customers: Pick<Rec, 'id' | 'title' | 'meta' | 'status'>[],
  today = mytToday(),
  hint: { name?: string; phone?: string; follow_up?: string } = {},
): LeadDraft | null {
  const body = text.trim()
  if (!body && !hint.name) return null
  const live = customers.filter(c => (c.status || '') !== 'archived')

  const phoneRaw = (hint.phone || body.match(PHONE_RE)?.[0] || '').trim()
  const ph = localDigits(phoneRaw)
  let match = ph.length >= 9 ? live.find(c => localDigits(c.meta?.phone) === ph) : undefined

  const lc = (hint.name || body).toLowerCase()
  if (!match) {
    // A saved customer whose name the text starts with (longest wins), or an exact hint name.
    const base = (t: string) => t.toLowerCase().split(' (')[0].trim()
    const hits = live.filter(c => {
      const b = base(c.title)
      if (b.length < 3) return false
      return hint.name ? base(hint.name) === b : lc === b || lc.startsWith(b + ' ') || lc.startsWith(b + ',')
    })
    match = hits.sort((a, b) => base(b.title).length - base(a.title).length)[0]
  }

  let customer = match?.title?.split(' (')[0].trim() || hint.name?.trim() || ''
  if (!customer) {
    // Before the phone / first comma / dash, max 4 words.
    const head = body.split(PHONE_RE)[0].split(/[,;:–—-]| wants | want | asked | asking /i)[0]
    customer = head.trim().split(/\s+/).slice(0, 4).join(' ')
  }
  const line = getLine({ title: body, notes: '', meta: { source: 'shop' } })
  return {
    title: body || customer,
    customer: customer || 'Lead',
    phone: phoneRaw || (match?.meta?.phone ? String(match.meta.phone) : undefined),
    customer_id: match?.id,
    line: line === 'other' ? undefined : line,
    follow_up: hint.follow_up && /^\d{4}-\d\d-\d\d$/.test(hint.follow_up) ? hint.follow_up : followUpFrom(body, today),
  }
}

// Save it through the same 🟢 autopilot funnel as the other Jarvis writes
// (agent_actions row, once-only, /undo-<id> within 24h).
export async function createLead(
  d: LeadDraft,
  extra: { amount?: number; status?: string; source?: string } = {},
): Promise<{ recordId: number; undoId: number } | null> {
  const done = await runAutopilot('add-lead', {
    op: 'insert', category: 'lead', title: d.title.slice(0, 200), status: extra.status || 'open', amount: extra.amount || 0,
    due_date: d.follow_up,
    note: 'Logged from Telegram',
    meta: {
      customer: d.customer,
      phone: d.phone || undefined,
      customer_id: d.customer_id || undefined,
      line: d.line || undefined,
      follow_up: d.follow_up,
      source: extra.source || 'telegram',
    },
    idempotencyKey: randomUUID(),
  })
  const recordId = done?.result?.record_id
  if (!done || !recordId) return null
  return { recordId: Number(recordId), undoId: done.row.id }
}

export const leadButtons = (id: number, label = ''): InlineKeyboard[number] => [
  { text: `✅ Done${label}`, callback_data: `ld:done:${id}` },
  { text: `⏰ Tomorrow`, callback_data: `ld:tmr:${id}` },
  { text: `🗓 Next week`, callback_data: `ld:wk:${id}` },
]

// A button tap. Returns a short toast + whether the lead's row should leave the keyboard.
export async function applyLeadButton(
  what: string,
  id: number,
  by: string,
): Promise<{ ok: boolean; toast: string; reply?: string }> {
  if (!['done', 'tmr', 'wk'].includes(what) || !Number.isFinite(id)) return { ok: false, toast: 'Unknown button.' }
  const { data: r } = await supabase.from('records').select('id,title,status,category,meta').eq('id', id).maybeSingle()
  if (!r || r.category !== 'lead') return { ok: false, toast: 'Lead not found.' }
  const who = String(r.meta?.customer || r.title)
  if (!OPEN_LEAD.has(String(r.status || '').toLowerCase())) return { ok: false, toast: 'Already handled.' }

  const today = mytToday()
  const meta = { ...(r.meta || {}) }
  let patch: Record<string, unknown>
  let reply: string
  if (what === 'done') {
    meta.done_at = new Date().toISOString()
    meta.done_by = by
    patch = { status: 'closed', meta } // 'closed' = the Leads board's Closed column
    reply = `✅ ${who} — marked done.`
  } else {
    const next = addDays(today, what === 'tmr' ? 1 : 7)
    meta.follow_up = next
    patch = { meta, due_date: next }
    reply = `⏰ ${who} — follow up on ${next}.`
  }
  // Only change it while it is still open (a double tap can't flip it twice).
  const { data: upd, error } = await supabase
    .from('records').update(patch).eq('id', id).eq('status', r.status).select('id')
  if (error || !upd?.length) return { ok: false, toast: 'Already handled.' }
  await supabase.from('activity_log').insert({
    username: 'telegram', action: what === 'done' ? 'lead.done' : 'lead.snooze',
    summary: reply.replace(/^\S+\s/, ''), detail: { record_id: id, by },
  })
  return { ok: true, toast: what === 'done' ? 'Done ✅' : 'Moved ⏰', reply }
}
