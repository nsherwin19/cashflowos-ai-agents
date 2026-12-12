// PUBLIC — is this promo code valid? Returns only its % (never lists codes).
import { getSettings } from '@/lib/shop'
import { promoMatches } from '@/lib/shop-pricing'
import { tooMany } from '@/lib/shop-maps'

export async function GET(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local'
  if (tooMany('c:' + ip, 15, 10 * 60_000)) return Response.json({ ok: false, error: 'Too many tries — please wait a few minutes.' }, { status: 429 })
  const code = (new URL(req.url).searchParams.get('code') || '').slice(0, 40)
  const s = await getSettings()
  if (!promoMatches(code, s.promo)) return Response.json({ ok: false, error: 'That code isn’t valid.' })
  return Response.json({ ok: true, code: s.promo!.code.toUpperCase(), pct: s.promo!.pct })
}
