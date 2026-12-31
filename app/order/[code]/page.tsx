import type { Metadata } from 'next'
import { getOrder, getSettings, STATUS_LABEL } from '@/lib/shop'
import { PayStep } from '../OrderApp'
import { pricingRows } from '@/lib/shop-pricing'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Your order · Yuan Family Orchard', manifest: '/icons/shop.webmanifest' }

// PUBLIC — "come back later" link for one order. Needs the secret ?t= token.
export default async function OrderStatus({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ t?: string }> }) {
  const { code } = await params
  const { t } = await searchParams
  const order = await getOrder(code)
  if (!order || !t || order.token !== t) {
    return (
      <div className="shop"><div className="shop-card"><h1 className="shop-h">Order not found</h1>
        <p className="shop-sub">Please check your link, or WhatsApp us and we’ll help.</p>
        <a className="shop-btn" href="/order">Back to the shop</a></div></div>
    )
  }
  const settings = await getSettings()
  return (
    <div className="shop">
      <div className="shop-card">
        <PayStep
          code={order.code} token={order.token} total={order.total}
          items={order.items.map(l => ({ label: l.variant || l.name, qty: l.qty, total: l.line_total }))}
          extras={order.pricing ? pricingRows(order.pricing) : []} feeToConfirm={!!order.pricing && order.pricing.delivery_fee === null}
          initialStatus={order.status} statusLabel={STATUS_LABEL[order.status] || order.status}
          hasQr={!!settings.qr_path} payee={settings.payee_name}
        />
        <a className="shop-back" href="/order">← Back to the shop</a>
      </div>
    </div>
  )
}
