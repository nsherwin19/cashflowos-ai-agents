import { getProducts, getSettings, soldOut } from '@/lib/shop'
import { myToday } from '@/lib/shop-dates'

// PUBLIC — live stock for the order page (polled every few seconds).
export const dynamic = 'force-dynamic'
export async function GET() {
  const [products, settings] = await Promise.all([getProducts(), getSettings()])
  return Response.json(
    {
      open: settings.orders_open,
      season: settings.season_open,
      today: myToday(),
      full: settings.full_days,
      products: products.map(p => ({ id: p.id, soldOut: soldOut(p), left: p.stock !== null && p.stock <= 5 ? Math.max(0, p.stock) : null, price: p.price })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
