import { NextResponse } from 'next/server'
import { createHash } from 'crypto'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { requireUser, logActivity, Forbidden } from '@/lib/users'
import { readImage } from '@/lib/vision'
import { propose, proposeAndNotify } from '@/lib/actions'
import { bumpDailyCounter } from '@/lib/bot-memory'
import { rm, todayISO } from '@/lib/records'

// 🔒 Upload a receipt / document from the app (Vault tab).
// Same safety as the Telegram Vault agent: size + type checks, the same file is
// never filed twice, one robot read per file, a daily cap per person — and an
// app upload is ALWAYS ask-first: it goes to the owner's Approvals (and Telegram
// with Approve/Reject buttons). Nothing is filed until the owner says yes.
export const runtime = 'nodejs'
export const maxDuration = 60

const MIME = new Set(['image/jpeg', 'image/png', 'application/pdf'])
const MAX_BYTES = 4 * 1024 * 1024 // phones resize photos before sending; Vercel caps bodies at ~4.5 MB
const DAILY_CAP = 25

export async function POST(req: Request) {
  let me
  try { me = await requireUser('vault') } catch (e) {
    return NextResponse.json({ ok: false, message: e instanceof Forbidden ? e.message : 'Please log in again.' }, { status: 403 })
  }
  if (!supabaseConfigured) return NextResponse.json({ ok: false, message: 'Database not connected.' }, { status: 503 })

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) return NextResponse.json({ ok: false, message: 'Choose a photo or PDF first.' }, { status: 400 })
  const mime = (file.type || '').toLowerCase()
  if (!MIME.has(mime)) return NextResponse.json({ ok: false, message: 'Only photos (JPG/PNG) and PDFs can be filed.' }, { status: 400 })
  if (file.size > MAX_BYTES) return NextResponse.json({ ok: false, message: 'That file is over 4 MB — try a smaller photo or PDF.' }, { status: 400 })

  const bytes = Buffer.from(await file.arrayBuffer())
  const sha256 = createHash('sha256').update(bytes).digest('hex')

  const { data: existing } = await supabase.from('vault_files').select('id').eq('sha256', sha256).maybeSingle()
  const { data: waiting } = await supabase.from('agent_actions').select('id').eq('idempotency_key', `photo:${sha256}`).maybeSingle()
  if (existing || waiting) return NextResponse.json({ ok: true, message: 'Already received — this exact file was uploaded before, so it wasn’t added twice.' })

  // Per-person daily cap on robot reads (stored apart from Telegram chats).
  const used = await bumpDailyCounter(-(1_000_000 + me.id), 'vision', todayISO())
  if (used > DAILY_CAP) return NextResponse.json({ ok: false, message: `You’ve reached today’s ${DAILY_CAP}-upload limit. It resets tomorrow.` }, { status: 429 })

  const v = await readImage(bytes.toString('base64'), mime)

  const ext = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg'
  const path = `receipts/${sha256}.${ext}`
  const { error: upErr } = await supabase.storage.from('vault').upload(path, bytes, { contentType: mime, upsert: false })
  const storagePath = upErr && !/exist/i.test(upErr.message) ? null : path
  if (!storagePath) console.error('[YUAN] vault upload failed:', upErr?.message)

  const isExpense = typeof v.amount === 'number' && v.amount > 0 && v.kind !== 'doc'
  const payload = {
    kind: v.kind, amount: v.amount, merchant: v.merchant, date: v.date, category: v.category,
    sha256, storage_path: storagePath, mime, size_bytes: bytes.length,
    uploaded_by_user: me.username,
    idempotencyKey: `photo:${sha256}`,
    note: `Uploaded in the app by ${me.display_name}`,
  }
  const bits = [v.merchant, v.date].filter(Boolean).join(' · ')
  const what = isExpense ? `a receipt for <b>${rm(v.amount as number)}</b>${bits ? ` · ${bits}` : ''}` : `a document${v.merchant ? ` from ${v.merchant}` : ''}`
  const text = `📸 <b>${me.display_name}</b> uploaded ${what} in the app.${v.confidence === 'low' ? ' ⚠️ The robot couldn’t read it clearly — please check.' : ''} File it?`

  const ownerChat = process.env.OWNER_CHAT_ID
  const args = { agentKey: isExpense ? 'expense' : 'vault', idempotencyKey: payload.idempotencyKey, payload, text }
  const row = ownerChat ? await proposeAndNotify({ ...args, chatId: ownerChat }) : await propose(args)

  await logActivity(me, 'vault.upload', `Uploaded ${isExpense ? `a receipt (${rm(v.amount as number)}${v.merchant ? `, ${v.merchant}` : ''})` : 'a document'} for approval`, { action_id: row?.id ?? null, sha256 })

  return NextResponse.json({
    ok: true,
    message: isExpense
      ? `Got it — read as ${rm(v.amount as number)}${v.merchant ? ` from ${v.merchant}` : ''}. Sent to the owner to approve.`
      : 'Got it — sent to the owner to approve.',
  })
}
