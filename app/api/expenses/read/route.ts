import { NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { supabaseConfigured } from '@/lib/supabase'
import { requireUser, Forbidden } from '@/lib/users'
import { readExpenses } from '@/lib/vision'
import { bumpDailyCounter } from '@/lib/bot-memory'
import { getRecords } from '@/lib/records'
import { getSettings } from '@/lib/shop'
import { myToday } from '@/lib/shop-dates'
import { filedBefore, storeReceipt, twinOf } from '@/lib/expenses'

// Expenses page: read ONE screenshot and hand back what it says. Nothing is saved
// as an expense here; the person checks it and presses Save (app/expenses/actions.ts).
export const runtime = 'nodejs'
export const maxDuration = 60

const MIME = new Set(['image/jpeg', 'image/png', 'application/pdf'])
const MAX_BYTES = 4 * 1024 * 1024 // Vercel caps uploads at ~4.5 MB; photos are shrunk on the phone first
const DAILY_CAP = 80
const fail = (message: string, status: number) => NextResponse.json({ ok: false, message }, { status })

export async function POST(req: Request) {
  let me
  try { me = await requireUser('expenses') } catch (e) { return fail(e instanceof Forbidden ? e.message : 'Please log in again.', 403) }
  if (!supabaseConfigured) return fail('Database not connected.', 503)
  const file = (await req.formData().catch(() => null))?.get('file')
  if (!(file instanceof File)) return fail('Choose a screenshot first.', 400)
  const mime = (file.type || '').toLowerCase()
  if (!MIME.has(mime)) return fail('Only photos, screenshots and PDFs work here.', 400)
  if (file.size > MAX_BYTES) return fail('That file is over 4 MB. Try a smaller one.', 400)

  const bytes = Buffer.from(await file.arrayBuffer())
  const sha = createHash('sha256').update(bytes).digest('hex')
  try {
    const before = await filedBefore(sha)
    if (before.live) return NextResponse.json({ ok: false, message: 'Already saved before, so I left it out.' })
    if (before.waiting) return NextResponse.json({ ok: false, message: 'Apple is already waiting for your ✅ on this one in Telegram.' })
  } catch { return fail('Could not check this screenshot. Please try again.', 500) }

  const used = await bumpDailyCounter(-(1_000_000 + me.id), 'vision', myToday())
  if (used > DAILY_CAP) return fail(`You’ve reached today’s limit of ${DAILY_CAP} screenshots. You can still type expenses in.`, 429)

  const [rows, settings, path] = await Promise.all([getRecords(), getSettings(), storeReceipt(bytes, sha, mime)])
  if (!path) return fail('Could not keep that screenshot. Please try again.', 500)
  const r = await readExpenses(bytes.toString('base64'), mime, { today: myToday(), payee: settings.payee_name })
  return NextResponse.json({
    ok: true, sha, mime, kind: r.kind,
    items: r.items.map(d => ({ ...d, twin: !!twinOf(rows, d) })),
  })
}
