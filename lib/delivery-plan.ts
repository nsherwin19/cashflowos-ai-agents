import 'server-only'
import { createHash } from 'node:crypto'
import { supabase } from './supabase'
import { getSettings } from './shop'
import { mapsReady } from './shop-maps'
import { OPEN_STATUSES, orderDate } from './order-info'
import { splitTrips, STOP_MIN, TRIP_LIMIT_MIN } from './trips'
import { ASAP_DAYS, dayLabel, firstDay, myToday, plusDays } from './shop-dates'

// After the owner taps ✅ on a payment, Apple plans the delivery:
//   1. the date — a chosen day stays; an ASAP order gets the busiest open day
//      within its 3-day promise (so drives are shared), else the soonest one;
//   2. the route — that date's orders split into trips of up to 1.5 hours, in the
//      best driving order from AEON Cheras Selatan, one way — no return trip.
//      Behind the scenes only: customers are never told about the route.

type Stop = { id: number; code: string; name: string; phone: string; address: string; boxes: string; paid: boolean; note: string }
export type Trip = { stops: Stop[]; minutes: number | null; km: number | null; over: boolean; link: string | null }
export type RoutePlan = {
  date: string
  label: string
  anchor: string
  trips: Trip[]           // each up to 1.5 hours, stops in driving order
  timed: boolean          // false = Google wasn't available, so not split or ordered
  missing: string[]       // open orders that day without an address
}

// Paid orders by date, for picking the ASAP day.
async function paidCountByDate(): Promise<Map<string, number>> {
  const { data } = await supabase.from('shop_orders').select('delivery').eq('status', 'paid')
  const m = new Map<string, number>()
  for (const o of data ?? []) { const d = orderDate(o.delivery); if (d) m.set(d, (m.get(d) ?? 0) + 1) }
  return m
}

// Give a just-booked order its delivery date. Returns the date (or null if it
// has none and none could be planned).
export async function planOrderDate(orderId: number): Promise<{ date: string | null; planned: boolean }> {
  const { data: o } = await supabase.from('shop_orders').select('id,delivery,created_at').eq('id', orderId).maybeSingle()
  if (!o) return { date: null, planned: false }
  const fixed = orderDate(o.delivery)
  if (fixed) return { date: fixed, planned: false }
  if (!/^asap\b/i.test(String(o.delivery || ''))) return { date: null, planned: false }

  const today = myToday()
  const ordered = myToday(new Date(o.created_at))
  // ASAP = within ASAP_DAYS of the earliest delivery day (tomorrow, or the season's first day).
  const start = firstDay(today)
  const last = [plusDays(firstDay(ordered), ASAP_DAYS - 1), start].sort()[1]
  const settings = await getSettings()
  const full = new Set<string>((settings as any).full_days ?? [])
  const counts = await paidCountByDate()
  const options: string[] = []
  for (let d = start; d <= last; d = plusDays(d, 1)) if (!full.has(d)) options.push(d)
  if (!options.length) options.push(start)
  // Busiest day first (share the drive), then the soonest.
  const date = [...options].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b))[0]

  await supabase.from('shop_orders').update({ delivery: `${date} (${dayLabel(date)}) · planned from ASAP` }).eq('id', orderId)
  return { date, planned: true }
}

function mapsLink(anchor: string, stops: Stop[]): string | null {
  if (!stops.length) return null
  const shown = stops.slice(0, 10)            // Google Maps links take up to 9 stops in between
  const u = new URL('https://www.google.com/maps/dir/')
  u.searchParams.set('api', '1')
  u.searchParams.set('origin', anchor)
  u.searchParams.set('destination', shown[shown.length - 1].address)
  u.searchParams.set('travelmode', 'driving')
  if (shown.length > 1) u.searchParams.set('waypoints', shown.slice(0, -1).map(s => s.address).join('|'))
  return u.toString()
}

// Drive times between the start and every stop. Google allows 50 addresses a call.
async function driveMatrix(points: string[]): Promise<{ min: number[][]; km: number[][] } | null> {
  if (!mapsReady() || points.length > 25) return null
  const pts = points.map(address => ({ waypoint: { address } }))
  try {
    const r = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': (process.env.GOOGLE_MAPS_API_KEY || '').trim(), 'X-Goog-FieldMask': 'originIndex,destinationIndex,distanceMeters,duration,condition' },
      body: JSON.stringify({ origins: pts, destinations: pts, travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE' }),
      cache: 'no-store',
    })
    if (!r.ok) { console.error('[ROUTE] matrix', r.status, (await r.text()).slice(0, 300)); return null }
    const n = points.length
    const min = Array.from({ length: n }, () => new Array<number>(n).fill(NaN)), km = min.map(x => [...x])
    for (const c of (await r.json()) as any[]) {
      const i = c.originIndex ?? 0, j = c.destinationIndex ?? 0
      if (c.condition && c.condition !== 'ROUTE_EXISTS') continue
      min[i][j] = parseInt(String(c.duration ?? '0'), 10) / 60
      km[i][j] = (c.distanceMeters ?? 0) / 1000
    }
    for (let i = 0; i < n; i++) { min[i][i] = 0; km[i][i] = 0 }
    return min.flat().some(Number.isNaN) ? null : { min, km }
  } catch (e) { console.error('[ROUTE]', e); return null }
}

// The delivery trips for one date: every open order (unpaid ones are marked).
export async function routeFor(date: string): Promise<RoutePlan | null> {
  const { data } = await supabase.from('shop_orders').select('id,code,name,phone,address,delivery,items,status,note')
    .in('status', OPEN_STATUSES).is('delivered_at', null).like('delivery', `${date}%`).order('id')
  const all = data ?? []
  const stops: Stop[] = all.filter(o => String(o.address || '').trim()).map(o => ({
    id: o.id, code: o.code, name: o.name, phone: o.phone, address: String(o.address).replace(/\s*\n\s*/g, ', ').trim(),
    boxes: ((o.items ?? []) as any[]).map(l => `${l.qty}× ${l.variant || l.name}`).join(', '), paid: o.status === 'paid', note: o.note || '',
  }))
  if (!all.length) return null
  const anchor = (await getSettings()).delivery.anchor
  const base = { date, label: dayLabel(date), anchor, missing: all.filter(o => !String(o.address || '').trim()).map(o => o.name || o.code) }
  if (!stops.length) return { ...base, trips: [], timed: false }

  // Same stops as last time → reuse the saved answer; only names/boxes are refreshed.
  const key = createHash('sha256').update(JSON.stringify([TRIP_LIMIT_MIN, STOP_MIN, anchor, stops.map(s => [s.id, s.address])])).digest('hex')
  type Saved = { ids: number[]; minutes: number; km: number }[]
  const { data: hit } = await supabase.from('shop_routes').select('key,plan').eq('date', date).maybeSingle()
  let saved: Saved | null = hit?.key === key ? hit!.plan as Saved : null
  if (!saved) {
    const m = await driveMatrix([anchor, ...stops.map(s => s.address)])
    if (m) {
      saved = splitTrips(m.min).map(t => {
        let at = 0, km = 0
        for (const s of t.stops) { km += m.km[at][s + 1]; at = s + 1 }
        return { ids: t.stops.map(i => stops[i].id), minutes: Math.round(t.minutes), km: Math.round(km * 10) / 10 }
      })
      await supabase.from('shop_routes').upsert({ date, key, plan: saved, updated_at: new Date().toISOString() })
    }
  }
  if (!saved) return { ...base, timed: false, trips: [{ stops, minutes: null, km: null, over: false, link: mapsLink(anchor, stops) }] }
  const by = new Map(stops.map(s => [s.id, s]))
  return {
    ...base, timed: true,
    trips: saved.map(t => {
      const list = t.ids.map(id => by.get(id)!)
      return { stops: list, minutes: t.minutes, km: t.km, over: t.minutes > TRIP_LIMIT_MIN, link: mapsLink(anchor, list) }
    }),
  }
}

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
export const tripTime = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`)

// Telegram text for a day's trips (HTML).
export function routeText(p: RoutePlan, highlight?: number): string {
  const n = p.trips.reduce((s, t) => s + t.stops.length, 0)
  const many = p.trips.length > 1
  const head = `🗺 <b>Route for ${esc(p.label)}</b> — ${n} stop${n === 1 ? '' : 's'}${many ? `, split into <b>${p.trips.length} trips</b>` : ''}`
  const body = p.trips.map((t, k) => {
    const top = [many ? `<b>Trip ${k + 1}</b>` : '', t.km !== null ? `${t.km} km` : '', t.minutes !== null ? `~${tripTime(t.minutes)}` : ''].filter(Boolean).join(' · ')
    return (top ? `${top}${t.over ? ' ⚠️ over 1.5 hours' : ''}\n` : '') + t.stops.map((s, i) => {
      const short = s.address.length > 60 ? s.address.slice(0, 59) + '…' : s.address
      return `${i + 1}. ${s.id === highlight ? '🆕 ' : ''}<b>${esc(s.name)}</b>${s.paid ? '' : ' (not paid yet)'} — ${esc(short)}`
    }).join('\n')
  }).join('\n\n')
  return `${head}\n🏁 Start: ${esc(p.anchor.split(',')[0])} (one way, ${STOP_MIN} min per stop)\n${body}` +
    (p.missing.length ? `\n⚠️ No address yet: ${p.missing.map(esc).join(', ')}` : '') +
    (p.trips.some(t => t.stops.length > 10) ? '\n<i>Map links show the first 10 stops.</i>' : '')
}

export const routeButtons = (p: RoutePlan) => p.trips.filter(t => t.link).map((t, k) =>
  [{ text: `🗺 Open ${p.label}${p.trips.length > 1 ? ` trip ${k + 1}` : ''} in Google Maps`, url: t.link! }])
