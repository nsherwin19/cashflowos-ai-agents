import { timingSafeEqual } from 'crypto'
import { getDoc, sendKey, approveDoc, waUrl, approvedButtons, KIND_LABEL, prettyDate } from '@/lib/shop-docs'
import { notifyOwner } from '@/lib/shop'

// "✅ Confirm & send" (owner's Telegram button). Needs the send key, which only
// appears in the owner's Telegram — the customer's PDF link can't use it.
// Approves the draft (an invoice also goes into Cash In as unpaid), then opens
// WhatsApp to the customer with the message + PDF link ready. The owner presses send.
const page = (msg: string, status = 200) =>
  new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Yuan</title><body style="font-family:system-ui;padding:32px;text-align:center;color:#2b5436"><p style="font-size:18px">${msg}</p></body>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } })

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params
  const s = new URL(req.url).searchParams.get('s') || ''
  const d0 = await getDoc(String(code || '').slice(0, 30))
  const want = d0 ? sendKey(d0) : ''
  if (!d0 || s.length !== want.length || !timingSafeEqual(Buffer.from(s), Buffer.from(want))) return page('Not found', 404)
  if (d0.status === 'rejected') return page(`${d0.code} was discarded or replaced by a newer version — use the latest one in Telegram.`, 410)

  let d = d0
  if (d0.status === 'draft') {
    const a = await approveDoc(d0.id, 'telegram:owner (confirm & send)')
    if (a) {
      d = a
      await notifyOwner(
        `✅ <b>${KIND_LABEL[d.kind]} ${d.code} confirmed</b> — WhatsApp opened for ${d.customer.replace(/[<>&]/g, '')}. Press send there.` +
        (d.kind === 'invoice' ? `\n💰 Added to Cash In as <b>unpaid</b> (due ${prettyDate(d.valid_until || '')}). Tell me “${d.code} paid” once it’s in your bank.` : ''),
        approvedButtons(d),
      ).catch(() => {})
    } else {
      d = (await getDoc(d0.code)) || d0
    }
  }
  const wa = waUrl(d)
  if (!wa) return page('No phone number on this one — tap ✏️ Amend in Telegram and add it.', 400)
  return Response.redirect(wa, 302)
}
