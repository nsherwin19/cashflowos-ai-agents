import 'server-only'
import { supabase } from './supabase'
import { esc, notifyOwner, waLink } from './shop'

// "Notify me when the gate opens" — sign-ups from the off-season page.
// Each person gives a name plus a phone number and/or a WhatsApp ID. The owner sees
// them in Orders → To notify, and Apple prepares the WhatsApp broadcast list.

export type Signup = { id: number; created_at: string; name: string; phone: string | null; wa_id: string | null; email: string | null; notified_at: string | null }

export const SHOP_URL = () => (process.env.APP_URL || 'https://theyuanfamily.com').replace(/\/$/, '') + '/order'

// Malaysian numbers become +60…; a number typed with + and a country code is kept.
export function cleanPhone(raw: unknown): string | null {
  const s = String(raw ?? '').trim()
  if (!s) return null
  const digits = s.replace(/\D/g, '')
  if (s.startsWith('+') && !digits.startsWith('60')) return digits.length >= 8 && digits.length <= 15 ? '+' + digits : null
  const local = digits.replace(/^60/, '').replace(/^0/, '')
  return local.length >= 8 && local.length <= 11 ? '+60' + local : null
}

export function cleanWaId(raw: unknown): string | null {
  const s = String(raw ?? '').trim().replace(/^@/, '').replace(/\s+/g, '')
  if (!s) return null
  return /^[\w.\-]{2,40}$/.test(s) ? s : null
}

export function cleanEmail(raw: unknown): string | null {
  const s = String(raw ?? '').trim().toLowerCase()
  if (!s) return null
  return s.length <= 120 && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(s) ? s : null
}

export async function addSignup(input: { name: unknown; phone: unknown; wa_id: unknown; email?: unknown }): Promise<{ ok: true; again: boolean } | { ok: false; error: string }> {
  const name = String(input.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  const rawPhone = String(input.phone ?? '').trim(), rawWa = String(input.wa_id ?? '').trim()
  const phone = cleanPhone(rawPhone), wa_id = cleanWaId(rawWa)
  const rawEmail = String(input.email ?? '').trim(), email = cleanEmail(rawEmail)
  if (name.length < 2) return { ok: false, error: 'Please tell us your name.' }
  if (rawPhone && !phone) return { ok: false, error: 'That phone number doesn’t look right — e.g. 012-345 6789.' }
  if (rawWa && !wa_id) return { ok: false, error: 'That WhatsApp ID doesn’t look right — letters, numbers, dots or underscores only.' }
  if (rawEmail && !email) return { ok: false, error: 'That email doesn’t look right — e.g. name@gmail.com.' }
  if (!phone && !wa_id) return { ok: false, error: 'Please leave your phone number or WhatsApp ID so we can tell you.' }

  // Already signed up (same phone or WhatsApp ID)? Just refresh their name — no duplicates.
  const or = [phone ? `phone.eq.${phone}` : '', wa_id ? `wa_id.ilike.${wa_id}` : ''].filter(Boolean).join(',')
  const { data: found } = await supabase.from('shop_notify').select('id,phone,wa_id,email').or(or).limit(1).maybeSingle()
  if (found) {
    await supabase.from('shop_notify').update({ name, phone: phone ?? found.phone, wa_id: wa_id ?? found.wa_id, email: email ?? found.email, notified_at: null }).eq('id', found.id)
    return { ok: true, again: true }
  }
  const { error } = await supabase.from('shop_notify').insert({ name, phone, wa_id, email })
  if (error) { console.error('[NOTIFY] insert:', error.message); return { ok: false, error: 'Couldn’t save that — please try again.' } }
  const { count } = await supabase.from('shop_notify').select('id', { count: 'exact', head: true }).is('notified_at', null)
  notifyOwner(`🔔 <b>New “notify me” sign-up</b>\n${esc(name)} · ${esc(phone || '—')}${wa_id ? ` · WA ID ${esc(wa_id)}` : ''}${email ? ` · ${esc(email)}` : ''}\n📋 ${count ?? '?'} waiting to hear when the gate opens.`).catch(() => {})
  return { ok: true, again: false }
}

export async function listSignups(onlyWaiting = false): Promise<Signup[]> {
  let q = supabase.from('shop_notify').select('*').order('created_at', { ascending: true }).limit(1000)
  if (onlyWaiting) q = q.is('notified_at', null)
  const { data, error } = await q
  if (error) { console.error('[NOTIFY] list:', error.message); return [] }
  return (data ?? []) as Signup[]
}

export async function markNotified(ids: number[] | 'all'): Promise<number> {
  let q = supabase.from('shop_notify').update({ notified_at: new Date().toISOString() }).is('notified_at', null)
  if (ids !== 'all') q = q.in('id', ids)
  const { data } = await q.select('id')
  return data?.length ?? 0
}

export const firstName = (n: string) => n.trim().split(/\s+/)[0] || 'there'
export function openMessage(name?: string) {
  return `Hi ${name ? firstName(name) : 'there'}! 💛 The Yuán Family orchard gate is OPEN — DURYUÁN season is here 🍈\n` +
    `You asked us to tell you first, so here's your early link: ${SHOP_URL()}\nFresh from our orchard to your table!`
}
export const signupWaLink = (s: Signup, text = openMessage(s.name)) => (s.phone ? waLink(s.phone, text) : null)
