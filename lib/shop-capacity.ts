import 'server-only'
import { supabase } from './supabase'
import { boxesOf } from './shop-boxes'
import { dayLabel, deliveryWindow, myToday } from './shop-dates'
// Same rule as delivery-plan's orderDate (kept here to avoid a circular import).
const orderDate = (s: string | null | undefined) => String(s || '').match(/^(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? null
import type { ShopSettings } from './shop'

// Daily box limits. 'day_caps' in shop_settings = { "2026-12-29": 5, ... }; a day
// with no limit is unlimited. Every order that isn't rejected/cancelled holds its
// boxes (unpaid ones too, like product stock). A day with no boxes left is sold out.

export type DayRoom = { date: string; cap: number | null; booked: number; left: number | null }

export async function bookedByDay(): Promise<Map<string, number>> {
  const { data } = await supabase.from('shop_orders').select('delivery,items').not('status', 'in', '(rejected,cancelled)')
  const m = new Map<string, number>()
  for (const o of data ?? []) {
    const d = orderDate(o.delivery)
    if (d) m.set(d, (m.get(d) ?? 0) + boxesOf(Array.isArray(o.items) ? o.items : []))
  }
  return m
}

export function roomFor(date: string, caps: Record<string, number>, booked: Map<string, number>): DayRoom {
  const cap = typeof caps[date] === 'number' ? caps[date] : null
  const b = booked.get(date) ?? 0
  return { date, cap, booked: b, left: cap === null ? null : Math.max(0, cap - b) }
}

// What the order page needs: days that are full (marked full, or no boxes left)
// and how many boxes are left on days with a limit.
export async function dayAvailability(settings: ShopSettings, today = myToday()) {
  const booked = await bookedByDay()
  const rooms = deliveryWindow(today).map(d => roomFor(d, settings.day_caps, booked))
  const soldOut = rooms.filter(r => r.left === 0).map(r => r.date)
  const full = [...new Set([...settings.full_days, ...soldOut])].sort()
  const left: Record<string, number> = {}
  for (const r of rooms) if (r.left !== null) left[r.date] = r.left
  return { full, left, rooms, booked }
}

// Nearest day in the window with room for this many boxes (ASAP orders).
export function nearestDay(settings: ShopSettings, booked: Map<string, number>, boxes: number, today = myToday()): string | null {
  for (const d of deliveryWindow(today)) {
    if (settings.full_days.includes(d)) continue
    const r = roomFor(d, settings.day_caps, booked)
    if (r.left === null ? true : boxes === 0 ? r.left > 0 : r.left >= boxes) return d
  }
  return null
}

// Apple's message after an order frees boxes on a day that was sold out.
export async function reopenNote(delivery: string | null | undefined, freed: number, settings: ShopSettings): Promise<string | null> {
  const d = orderDate(delivery)
  if (!d || !freed || typeof settings.day_caps[d] !== 'number' || d < myToday()) return null
  const r = roomFor(d, settings.day_caps, await bookedByDay())
  if (r.left === null || r.left === 0 || r.left - freed > 0) return null // wasn't sold out before
  return `🟢 <b>${dayLabel(d)} has space again</b> — ${r.left} of ${r.cap} boxes free. It's open on the order page.`
}
