// Small order facts shared by the server, Apple and the Orders page (client-safe).
import { dayLabel } from './shop-dates'

export type ManualInfo = { by: string; payment: 'paid' | 'unpaid' | null; total_given: boolean }

export const orderDate = (delivery: string | null | undefined) =>
  String(delivery || '').match(/^(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? null

export const OPEN_STATUSES = ['awaiting_payment', 'checking', 'needs_review', 'paid']

type Checkable = {
  name: string; address: string | null; delivery: string | null; status: string
  items: unknown[]; manual: ManualInfo | null
}
// The five things a manual order must have. Online orders always have them.
export function missingInfo(o: Checkable): string[] {
  if (!o.manual) return []
  const out: string[] = []
  if (!o.name.trim()) out.push('customer name')
  if (!String(o.address || '').trim()) out.push('address')
  if (!o.items.length) out.push('what they ordered')
  if (!o.manual.payment && o.status === 'awaiting_payment') out.push('payment status (paid or unpaid)')
  if (!orderDate(o.delivery)) out.push('delivery date')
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
