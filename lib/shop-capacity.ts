import 'server-only'
import { supabase } from './supabase'
import { POOLS, boxes, fits, needOf, type Need } from './shop-boxes'
import { ASAP_SEARCH_DAYS, dayLabel, deliveryWindow, myToday } from './shop-dates'
import type { ShopSettings } from './shop'

// Daily stock per delivery date, in pools (see shop-boxes). 'day_caps' in
// shop_settings = { "2026-12-29": { "royale": 3, "blackthorn": 5 }, ... }; a pool
// with no limit that day is unlimited. Every order that isn't rejected/cancelled
// holds its boxes (unpaid too, like product stock).

// Same rule as delivery-plan's orderDate (kept here to avoid a circular import).
const orderDate = (s: string | null | undefined) => String(s || '').match(/^(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? null

export type Caps = Record<string, Record<string, number>>
export type PoolRoom = { cap: number; booked: number; left: number }

// upTo: count only orders placed up to that order id — so when many people order at
// once, the earliest ones keep their boxes and only the latecomers miss out.
export async function bookedByDay(upTo?: number): Promise<Map<string, Need>> {
  let q = supabase.from('shop_orders').select('delivery,items').not('status', 'in', '(rejected,cancelled)')
  if (upTo) q = q.lte('id', upTo)
  const { data } = await q
  const m = new Map<string, Need>()
  for (const o of data ?? []) {
    const d = orderDate(o.delivery)
    if (!d) continue
    const sum = m.get(d) ?? {}
    for (const [p, n] of Object.entries(needOf(Array.isArray(o.items) ? o.items : []))) sum[p] = (sum[p] ?? 0) + n
    m.set(d, sum)
  }
  return m
}

// Per pool with a limit on that day: cap, booked, left.
export function roomFor(date: string, caps: Caps, booked: Map<string, Need>): Record<string, PoolRoom> {
  const out: Record<string, PoolRoom> = {}
  for (const [p, cap] of Object.entries(caps[date] ?? {})) {
    const b = booked.get(date)?.[p] ?? 0
    out[p] = { cap, booked: b, left: Math.max(0, cap - b) }
  }
  return out
}
const leftOf = (r: Record<string, PoolRoom>) => Object.fromEntries(Object.entries(r).map(([p, x]) => [p, x.left]))
// A day is sold out when every pool with a limit has nothing left.
const allGone = (r: Record<string, PoolRoom>) => Object.keys(r).length > 0 && Object.values(r).every(x => x.left <= 0)

// For the order page: days that are full (marked, or every pool sold out) and what's left per pool.
export async function dayAvailability(settings: ShopSettings, today = myToday()) {
  const booked = await bookedByDay()
  const left: Record<string, Record<string, number>> = {}
  const soldOut: string[] = []
  for (const d of deliveryWindow(today)) {
    const r = roomFor(d, settings.day_caps, booked)
    if (Object.keys(r).length) left[d] = leftOf(r)
    if (allGone(r)) soldOut.push(d)
  }
  const full = [...new Set([...settings.full_days, ...soldOut])].sort()
  return { full, left, booked }
}

export function dayFits(date: string, need: Need, settings: ShopSettings, booked: Map<string, Need>): boolean {
  if (settings.full_days.includes(date)) return false
  const r = roomFor(date, settings.day_caps, booked)
  if (!Object.keys(need).length) return !allGone(r)
  return fits(need, leftOf(r))
}

// Nearest day in the window with room for the whole order (ASAP orders).
export function nearestDay(settings: ShopSettings, booked: Map<string, Need>, need: Need, today = myToday()): string | null {
  return deliveryWindow(today, ASAP_SEARCH_DAYS).find(d => dayFits(d, need, settings, booked)) ?? null
}

// What's short on a day for this order, e.g. "only 1½ boxes of Royale / Taster".
export function shortBy(date: string, need: Need, settings: ShopSettings, booked: Map<string, Need>): string {
  const r = roomFor(date, settings.day_caps, booked)
  return Object.entries(need).filter(([p, n]) => r[p] && n > r[p].left)
    .map(([p]) => r[p].left <= 0 ? `${POOLS[p].label} is sold out` : `only ${boxes(r[p].left)} of ${POOLS[p].label} left`).join(' and ')
}

// Two orders at the same moment could both take the last boxes: true if any pool went over.
export function overbooked(date: string, settings: ShopSettings, booked: Map<string, Need>): boolean {
  return Object.values(roomFor(date, settings.day_caps, booked)).some(x => x.booked > x.cap)
}

// Apple's note after an order: a pool it used just sold out, or is nearly gone.
export function afterOrderNote(date: string, need: Need, settings: ShopSettings, booked: Map<string, Need>): string {
  const r = roomFor(date, settings.day_caps, booked)
  return Object.keys(need).filter(p => r[p]).map(p => {
    const x = r[p], name = POOLS[p].label
    if (x.left <= 0) return `🔴 <b>${dayLabel(date)}: ${name} SOLD OUT</b> (${x.booked} of ${x.cap} boxes booked).` +
      (allGone(r) ? ' The day is crossed out on the order page.' : ' Customers can’t pick that day for it any more.') + ' ASAP orders go to the next day with room.'
    if (x.left <= 1) return `⚠️ Only <b>${boxes(x.left)}</b> of ${name} left on ${dayLabel(date)}.`
    return ''
  }).filter(Boolean).join('\n')
}

// Apple's note after an order is cancelled/rejected and frees boxes that had sold out.
export async function reopenNote(delivery: string | null | undefined, items: { id: string; qty: number }[], settings: ShopSettings): Promise<string | null> {
  const d = orderDate(delivery)
  if (!d || d < myToday()) return null
  const freed = needOf(items)
  const r = roomFor(d, settings.day_caps, await bookedByDay())
  const back = Object.entries(freed).filter(([p, n]) => r[p] && r[p].left > 0 && r[p].left - n <= 0)
  if (!back.length) return null
  return back.map(([p]) => `🟢 <b>${dayLabel(d)}: ${POOLS[p].label} has space again</b> — ${boxes(r[p].left)} of ${r[p].cap} free. It's open on the order page.`).join('\n')
}
