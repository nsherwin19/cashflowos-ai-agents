import 'server-only'
import { supabase } from './supabase'
import { getSettings } from './shop'
import { mapsReady } from './shop-maps'
import { ASAP_DAYS, dayLabel, firstDay, myToday, plusDays } from './shop-dates'

// After the owner taps ✅ on a payment, Apple plans the delivery:
//   1. the date — a chosen day stays; an ASAP order gets the busiest open day
//      within its 3-day promise (so drives are shared), else the soonest one;
//   2. the route — every paid order for that date, in the best driving order
//      from the anchor (AEON Cheras Selatan), one way — no return trip.
//      Behind the scenes only: customers are never told about the route.

const ISO_START = /^(\d{4}-\d{2}-\d{2})\b/
export const orderDate = (delivery: string | null | undefined) => String(delivery || '').match(ISO_START)?.[1] ?? null

type Stop = { id: number; code: string; name: string; phone: string; address: string }
export type RoutePlan = {
  date: string
  label: string
  anchor: string
  stops: Stop[]           // in driving order
  km: number | null
  minutes: number | null
  optimized: boolean
  link: string | null     // Google Maps directions, opens on the phone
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

// The delivery run for one date.
export async function routeFor(date: string): Promise<RoutePlan | null> {
  const { data } = await supabase.from('shop_orders').select('id,code,name,phone,address,delivery').eq('status', 'paid')
  let stops: Stop[] = (data ?? [])
    .filter(o => orderDate(o.delivery) === date && String(o.address || '').trim())
    .map(o => ({ id: o.id, code: o.code, name: o.name, phone: o.phone, address: String(o.address).replace(/\s*\n\s*/g, ', ').trim() }))
  if (!stops.length) return null
  const anchor = (await getSettings()).delivery.anchor
  let km: number | null = null, minutes: number | null = null, optimized = false

  // ONE-WAY run: start at the anchor, finish at the last drop-off (no return).
  // The drop-off farthest from the anchor (by driving distance) is the finish;
  // Google puts the others in the best order on the way there.
  if (mapsReady() && stops.length <= 25) {
    const KEY = (process.env.GOOGLE_MAPS_API_KEY || '').trim()
    try {
      let last = stops.length - 1
      if (stops.length > 1) {
        const m = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY, 'X-Goog-FieldMask': 'destinationIndex,distanceMeters' },
          body: JSON.stringify({
            origins: [{ waypoint: { address: anchor } }],
            destinations: stops.map(s => ({ waypoint: { address: s.address } })),
            travelMode: 'DRIVE',
          }),
          cache: 'no-store',
        })
        if (m.ok) {
          const cells: any[] = await m.json()
          let far = -1
          for (const c of cells ?? []) if (typeof c?.distanceMeters === 'number' && c.distanceMeters > far) { far = c.distanceMeters; last = c.destinationIndex ?? last }
        } else console.error('[ROUTE] matrix', m.status, (await m.text()).slice(0, 300))
      }
      const finish = stops[last]
      const middle = stops.filter((_, i) => i !== last)
      const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY,
          'X-Goog-FieldMask': 'routes.optimizedIntermediateWaypointIndex,routes.distanceMeters,routes.duration',
        },
        body: JSON.stringify({
          origin: { address: anchor }, destination: { address: finish.address },
          intermediates: middle.map(s => ({ address: s.address })),
          travelMode: 'DRIVE', optimizeWaypointOrder: middle.length > 1,
        }),
        cache: 'no-store',
      })
      if (r.ok) {
        const route = (await r.json()).routes?.[0]
        const idx: number[] | undefined = route?.optimizedIntermediateWaypointIndex
        const ordered = Array.isArray(idx) && idx.length === middle.length && idx.every(i => i >= 0) ? idx.map(i => middle[i]) : middle
        stops = [...ordered, finish]
        optimized = stops.length > 1
        if (typeof route?.distanceMeters === 'number') km = Math.round(route.distanceMeters / 100) / 10
        const sec = parseInt(String(route?.duration ?? ''), 10)
        if (Number.isFinite(sec)) minutes = Math.round(sec / 60)
      } else console.error('[ROUTE]', r.status, (await r.text()).slice(0, 300))
    } catch (e) { console.error('[ROUTE]', e) }
  }
  return { date, label: dayLabel(date), anchor, stops, km, minutes, optimized, link: mapsLink(anchor, stops) }
}

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`)

// Telegram text for a route (HTML).
export function routeText(p: RoutePlan, highlight?: number): string {
  const head = `🗺 <b>Route for ${esc(p.label)}</b> — ${p.stops.length} stop${p.stops.length === 1 ? '' : 's'}` +
    (p.km !== null ? ` · ${p.km} km` : '') + (p.minutes !== null ? ` · ~${dur(p.minutes)}` : '') +
    (p.optimized ? ' (best order)' : '')
  const lines = p.stops.map((s, i) => {
    const short = s.address.length > 60 ? s.address.slice(0, 59) + '…' : s.address
    return `${i + 1}. ${s.id === highlight ? '🆕 ' : ''}<b>${esc(s.name)}</b> — ${esc(short)}`
  })
  const tail = p.stops.length > 10 ? '\n<i>The map link shows the first 10 stops.</i>' : ''
  return `${head}\n🏁 Start: ${esc(p.anchor.split(',')[0])} (one way)\n${lines.join('\n')}${tail}`
}
