import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

// Google Maps for delivery fees. The key stays on the server (GOOGLE_MAPS_API_KEY);
// the page only ever talks to our own /api/shop/places and /api/shop/delivery.

const KEY = () => process.env.GOOGLE_MAPS_API_KEY?.trim() || ''
export const mapsReady = () => !!KEY()

// Rough centre of Cheras — only used to rank address suggestions nearby first.
const BIAS = { latitude: 3.03, longitude: 101.76 }

export type Suggestion = { id: string; main: string; secondary: string; text: string }

export async function suggest(input: string, session: string): Promise<Suggestion[]> {
  const r = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY() },
    body: JSON.stringify({
      input, sessionToken: session, includedRegionCodes: ['my'], languageCode: 'en',
      locationBias: { circle: { center: BIAS, radius: 50000 } },
    }),
    cache: 'no-store',
  })
  if (!r.ok) { console.error('[MAPS] autocomplete', r.status, (await r.text()).slice(0, 300)); throw new Error('maps') }
  const d = await r.json()
  return (d.suggestions ?? []).filter((s: any) => s.placePrediction).slice(0, 5).map((s: any) => {
    const p = s.placePrediction
    return {
      id: p.placeId, text: p.text?.text ?? '',
      main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '',
      secondary: p.structuredFormat?.secondaryText?.text ?? '',
    }
  })
}

// Driving distance (km) from the anchor address to a Google place.
export async function drivingKm(anchor: string, placeId: string): Promise<number> {
  const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY(), 'X-Goog-FieldMask': 'routes.distanceMeters' },
    body: JSON.stringify({ origin: { address: anchor }, destination: { placeId }, travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE' }),
    cache: 'no-store',
  })
  if (!r.ok) { console.error('[MAPS] routes', r.status, (await r.text()).slice(0, 300)); throw new Error('maps') }
  const d = await r.json()
  const m = d.routes?.[0]?.distanceMeters
  if (typeof m !== 'number') throw new Error('no route')
  return Math.round(m / 100) / 10
}

// A signed "quote" so the order can trust the distance without asking Google twice.
const SIGN_KEY = () => 'yuan-delivery:' + (process.env.SUPABASE_SERVICE_ROLE_KEY || '')
export function signQuote(placeId: string, km: number): string {
  const exp = Date.now() + 6 * 3600_000
  const body = `${placeId}|${km}|${exp}`
  const sig = createHmac('sha256', SIGN_KEY()).update(body).digest('base64url')
  return Buffer.from(body).toString('base64url') + '.' + sig
}
export function readQuote(q: string): { placeId: string; km: number } | null {
  const [b, sig] = (q || '').split('.')
  if (!b || !sig) return null
  const body = Buffer.from(b, 'base64url').toString()
  const want = createHmac('sha256', SIGN_KEY()).update(body).digest('base64url')
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null
  const [placeId, km, exp] = body.split('|')
  if (!placeId || Number(exp) < Date.now() || !Number.isFinite(Number(km))) return null
  return { placeId, km: Number(km) }
}

// Simple per-IP limit so nobody can run up the Google bill.
const hits = new Map<string, number[]>()
export function tooMany(ip: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const list = (hits.get(ip) ?? []).filter(t => now - t < windowMs)
  list.push(now); hits.set(ip, list)
  if (hits.size > 5000) hits.clear()
  return list.length > max
}
