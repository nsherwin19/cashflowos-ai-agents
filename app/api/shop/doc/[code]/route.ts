import { timingSafeEqual } from 'crypto'
import { getDoc, renderDocPdf, KIND_LABEL } from '@/lib/shop-docs'

// PUBLIC: a quotation / invoice PDF. Needs the secret token from the link, so
// codes can't be guessed. Drafts carry a DRAFT watermark (only the owner has
// the draft link).
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params
  const t = new URL(req.url).searchParams.get('t') || ''
  const d = await getDoc(String(code || '').slice(0, 30))
  const ok = !!d && t.length === d.token.length && timingSafeEqual(Buffer.from(t), Buffer.from(d.token))
  if (!d || !ok) return new Response('Not found', { status: 404 })
  const bytes = await renderDocPdf(d)
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${KIND_LABEL[d.kind]}-${d.code}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  })
}
