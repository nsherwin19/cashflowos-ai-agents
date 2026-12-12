// PUBLIC — address suggestions for the delivery field (Google Places, key stays here).
import { mapsReady, suggest, tooMany } from '@/lib/shop-maps'

export async function GET(req: Request) {
  if (!mapsReady()) return Response.json({ ok: false, error: 'off' })
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local'
  if (tooMany('p:' + ip, 120, 10 * 60_000)) return Response.json({ ok: false, error: 'slow down' }, { status: 429 })
  const u = new URL(req.url)
  const q = (u.searchParams.get('q') || '').trim().slice(0, 120)
  const s = (u.searchParams.get('s') || '').slice(0, 64)
  if (q.length < 3) return Response.json({ ok: true, list: [] })
  try { return Response.json({ ok: true, list: await suggest(q, s) }, { headers: { 'Cache-Control': 'no-store' } }) }
  catch { return Response.json({ ok: false, error: 'maps' }) }
}
