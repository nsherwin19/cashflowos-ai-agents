// /orders/labels?date=2026-12-31 → the day's labels as a PDF to save or print.
// Under /orders, so it needs a login with the Orders tab.
import { requireUser } from '@/lib/users'
import { isIsoDate } from '@/lib/shop-dates'
import { labelsFor, renderLabels } from '@/lib/delivery-labels'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try { await requireUser('orders') } catch { return new Response('Please log in again.', { status: 401 }) }
  const date = new URL(req.url).searchParams.get('date')
  if (!isIsoDate(date)) return new Response('Unknown date.', { status: 400 })
  const labels = await labelsFor(date)
  if (!labels.length) return new Response('No orders for that day.', { status: 404 })
  return new Response(Buffer.from(await renderLabels(date, labels)), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="yuan-labels-${date}.pdf"`,
      'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex',
    },
  })
}
