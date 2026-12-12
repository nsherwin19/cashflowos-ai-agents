import type { Metadata } from 'next'
import { getProducts, getSettings, soldOut } from '@/lib/shop'
import OrderApp, { type ShopItem } from './OrderApp'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Order · Yuan Family Orchard',
  description: 'Fresh durian, mangosteen and golden passionfruit — from our orchard to your table.',
}

// PUBLIC order page. Stock is read live from the database Apple updates.
export default async function OrderPage() {
  const [products, settings] = await Promise.all([getProducts(), getSettings()])
  const items: ShopItem[] = products.map(p => ({
    id: p.id, name: p.name, description: p.description, image: p.image_url, emoji: p.emoji,
    unit: p.unit, price: p.price, variants: p.variants, tiers: p.tiers, max: p.max_qty,
    soldOut: soldOut(p), left: p.stock !== null && p.stock <= 5 ? Math.max(0, p.stock) : null,
  }))
  return (
    <OrderApp
      items={items}
      open={settings.orders_open}
      announcement={settings.announcement}
      slots={settings.delivery_slots}
      hasQr={!!settings.qr_path}
      payee={settings.payee_name}
    />
  )
}
