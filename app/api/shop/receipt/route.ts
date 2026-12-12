import { submitReceipt } from '@/lib/shop'

// PUBLIC — the buyer uploads their payment screenshot. Needs the order's secret
// token, so nobody else can upload against someone's order.
export const maxDuration = 60
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null)
  const code = String(form?.get('code') || '')
  const token = String(form?.get('token') || '')
  const file = form?.get('file')
  if (!code || !token || !(file instanceof File)) {
    return Response.json({ ok: false, error: 'Please choose your receipt image.' }, { status: 400 })
  }
  const bytes = Buffer.from(await file.arrayBuffer())
  const res = await submitReceipt(code, token, bytes, (file.type || '').toLowerCase())
  return Response.json(res, { status: res.ok ? 200 : 400 })
}
