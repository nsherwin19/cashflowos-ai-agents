// PUBLIC — "notify me when the gate opens" sign-up from the off-season page.
// Name + phone and/or WhatsApp ID (+ optional email). Rate-limited; a hidden field catches bots.
import { addSignup } from '@/lib/shop-notify'
import { tooMany } from '@/lib/shop-maps'

export async function POST(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local'
  if (tooMany('n:' + ip, 8, 10 * 60_000)) return Response.json({ ok: false, error: 'Too many tries — please wait a few minutes.' }, { status: 429 })
  let b: any
  try { b = await req.json() } catch { return Response.json({ ok: false, error: 'Bad request' }, { status: 400 }) }
  if (b?.website) return Response.json({ ok: true }) // honeypot: bots fill every field
  const r = await addSignup({ name: String(b?.name ?? '').slice(0, 120), phone: String(b?.phone ?? '').slice(0, 30), wa_id: String(b?.wa_id ?? '').slice(0, 60), email: String(b?.email ?? '').slice(0, 160) })
  return Response.json(r, { status: r.ok ? 200 : 400 })
}
