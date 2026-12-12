import { placeOrder } from '@/lib/shop'

// PUBLIC — place an order. Prices and stock are checked on the server.
// A light per-IP limit stops someone spamming fake orders to lock up stock.
const hits = new Map<string, number[]>()
function limited(ip: string) {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter(t => now - t < 10 * 60_000)
  recent.push(now)
  hits.set(ip, recent)
  return recent.length > 6
}

export async function POST(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local'
  if (limited(ip)) return Response.json({ ok: false, error: 'Too many orders from this device — please WhatsApp us.' }, { status: 429 })
  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return Response.json({ ok: false, error: 'Bad request' }, { status: 400 })
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const cart = Array.isArray(b.cart)
    ? b.cart.slice(0, 20).map((c: any) => ({ id: str(c?.id), variant: str(c?.variant) || null, qty: Number(c?.qty) }))
    : []
  const res = await placeOrder({
    name: str(b.name), phone: str(b.phone), address: str(b.address),
    delivery: str(b.delivery), note: str(b.note), cart,
    promo: str(b.promo).slice(0, 40), quote: str(b.quote).slice(0, 600),
  })
  return Response.json(res, { status: res.ok ? 200 : 400 })
}

// PUBLIC — is a remembered order still there, and what state is it in? (needs its token)
export async function GET(req: Request) {
  const u = new URL(req.url)
  const { getOrder } = await import('@/lib/shop')
  const o = await getOrder(u.searchParams.get('code') || '')
  if (!o || o.token !== u.searchParams.get('t')) return Response.json({ ok: false }, { status: 404 })
  return Response.json({ ok: true, status: o.status }, { headers: { 'Cache-Control': 'no-store' } })
}
