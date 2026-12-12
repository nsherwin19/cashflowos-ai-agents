// PUBLIC — delivery fee for a chosen address: driving distance from the anchor
// (Orders → Shop settings) → fee band. Returns a signed quote the order uses.
import { mapsReady, drivingKm, signQuote, tooMany } from '@/lib/shop-maps'
import { getShopConfig } from '@/lib/shop'
import { deliveryFee, maxKm } from '@/lib/shop-pricing'

export async function GET(req: Request) {
  if (!mapsReady()) return Response.json({ ok: false, error: 'off' })
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local'
  if (tooMany('d:' + ip, 40, 10 * 60_000)) return Response.json({ ok: false, error: 'slow down' }, { status: 429 })
  const place = (new URL(req.url).searchParams.get('place') || '').slice(0, 300)
  if (!place) return Response.json({ ok: false, error: 'no place' }, { status: 400 })
  const cfg = await getShopConfig()
  try {
    const km = await drivingKm(cfg.delivery.anchor, place)
    const fee = deliveryFee(km, cfg.delivery.bands)
    if (fee === null) return Response.json({ ok: true, km, tooFar: true, max: maxKm(cfg.delivery.bands) })
    return Response.json({ ok: true, km, fee, quote: signQuote(place, km) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch { return Response.json({ ok: false, error: 'route' }) }
}
