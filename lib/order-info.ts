// Small order facts shared by the server, Apple and the Orders page (client-safe).
import { dayLabel } from './shop-dates'

export type ManualInfo = { by: string; payment: 'paid' | 'unpaid' | null; total_given: boolean }

export const orderDate = (delivery: string | null | undefined) =>
  String(delivery || '').match(/^(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? null

export const OPEN_STATUSES = ['awaiting_payment', 'checking', 'needs_review', 'paid']

type Checkable = {
  name: string; address: string | null; delivery: string | null; status: string
  items: unknown[]; manual: ManualInfo | null; delivered_at?: string | null
}
// The five things a manual order must have. Online orders always have them.
export function missingInfo(o: Checkable): string[] {
  if (!o.manual) return []
  const out: string[] = []
  if (!o.name.trim()) out.push('customer name')
  if (!String(o.address || '').trim()) out.push('address')
  if (!o.items.length) out.push('what they ordered')
  if (!o.manual.payment && o.status === 'awaiting_payment') out.push('payment status (paid or unpaid)')
  if (!orderDate(o.delivery) && !o.delivered_at) out.push('delivery date')
  return out
}

export const dateChangedMessage = (name: string, code: string, date: string) =>
  `Hi ${name.trim()}! A quick update on your Yuan order ${code}: your delivery is now on ${dayLabel(date)}. See you then! 🙂`

// "1 kg box" → 1, "500 g box" → 0.5. Used for the fresh-durian kg.
export function unitKg(unit: string): number | null {
  const m = String(unit || '').match(/([\d.]+)\s*(kg|g)\b/i)
  if (!m) return null
  return m[2].toLowerCase() === 'g' ? Number(m[1]) / 1000 : Number(m[1])
}

// ["1 x Royale", "2 x Taster"]
export const itemLines = (items: unknown): string[] =>
  (Array.isArray(items) ? items : []).map((l: any) => `${l.qty ?? 1} x ${String(l.variant || l.name || 'item').replace(/^The /, '')}`)

// Unit number and jalan only: "A-1-01, Example Residence, Jalan Contoh, Taman Contoh, …" → "A-1-01, Jalan Contoh".
// No jalan in it → the first two parts ("A-1-01, Example Soho").
export function shortAddress(address: string | null | undefined): string {
  const plain = (s: string) => s.toLowerCase().replace(/^(no|unit|lot)\b\.?\s*/, '').replace(/[^a-z0-9]/g, '')
  const parts: string[] = []
  for (const p of String(address || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean)) {
    if (!parts.some(q => plain(q) === plain(p))) parts.push(p) // "25, 25, Jalan…" → once
  }
  const road = parts.findIndex(p => /\b(jalan|jln|jl|lorong|lrg|persiaran|lebuh|lebuhraya|lingkungan|changkat|leboh|street|road)\b/i.test(p))
  if (road < 0) return parts.slice(0, 2).join(', ')
  const house = road > 1 && /^(no\.?\s*)?\d+[a-z]?$/i.test(parts[road - 1]) ? [parts[road - 1]] : []
  return (road ? [parts[0], ...house, parts[road]] : [parts[0]]).join(', ')
}

// "Thursdays 6pm – 8pm" in the shop's slots → "6 PM – 8 PM" for a Thursday. Days without one use the evening slot.
export function deliveryTime(date: string, slots: string[]): string {
  const day = new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long' }).toLowerCase()
  const m = slots.find(s => s.toLowerCase().startsWith(day.slice(0, 3)))?.match(/(\d{1,2}(?::\d{2})?)\s*([ap]m)\s*[–-]\s*(\d{1,2}(?::\d{2})?)\s*([ap]m)/i)
  return m ? `${m[1]} ${m[2].toUpperCase()} – ${m[3]} ${m[4].toUpperCase()}` : '6 PM – 8 PM'
}

// The day-before message. The owner taps it in Telegram and presses send in WhatsApp.
export const tomorrowMessage = (name: string, date: string, time: string, items: unknown) =>
  `Hi ${name.trim()}! 💛🍈

Just a little heads-up! Your DURYUÁN delivery is tomorrow, ${dayLabel(date)}, between ${time}.

Your order is:
${itemLines(items).map(s => `• ${s}`).join('\n')}

As a little family orchard juggling our day jobs, we can only pack and deliver after office hours. But rest assured, your durians are freshly harvested and packed within the day! 🌳

Sorry for the late hours, and thank you so much for understanding! 🥰

Hope you enjoy a sweet little treat after dinner! 💛

The Yuán Family 💙`
