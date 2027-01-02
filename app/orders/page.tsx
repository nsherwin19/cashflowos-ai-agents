// The Orders tab: every order (online or told to Apple) by delivery date, the live stock list, and shop settings (QR, open/closed).
import { supabase } from '@/lib/supabase'
import { getProducts, getSettings, signedUrls, soldOut, STATUS_LABEL, waLink, paidMessage, type Order } from '@/lib/shop'
import { rm } from '@/lib/records'
import { pricingRows } from '@/lib/shop-pricing'
import { mapsReady } from '@/lib/shop-maps'
import Stat from '@/app/_components/Stat'
import { myToday } from '@/lib/shop-dates'
import { OrdersBoard, type Col, type Row } from './OrdersBoard'
import { bookedByDay, suggestDays } from '@/lib/shop-capacity'
import { missingInfo, OPEN_STATUSES, orderDate, unitKg } from '@/lib/order-info'
import { StockRow, ShopSettingsForm, CopyLink, NotifyList } from './OrdersClient'
import { listOffers } from '@/lib/offers'
import { Offers } from './Offers'
import { listSignups, openMessage, signupWaLink } from '@/lib/shop-notify'

export const dynamic = 'force-dynamic'

const PAY_LABEL: Record<string, string> = { awaiting_payment: 'Unpaid', checking: 'To confirm', needs_review: 'To confirm', paid: 'Paid', delivered: 'Delivered' }
const SHORT: Record<string, string> = { royale: 'Royale', taster: 'Taster', blackthorn: 'Black Thorn', musangking: 'Musang King', passionfruit: 'Passion' }
const ALWAYS = ['royale', 'taster', 'blackthorn'] // always have a column; other fruit only when ordered

export default async function Orders() {
  const since = new Date(Date.now() - 60 * 86400_000).toISOString()
  const [openRes, doneRes, products, settings, counts, signups, offers] = await Promise.all([
    supabase.from('shop_orders').select('*').in('status', OPEN_STATUSES).order('id').limit(1000),
    supabase.from('shop_orders').select('*').eq('status', 'delivered').gte('created_at', since).order('id', { ascending: false }).limit(200),
    getProducts(true), getSettings(),
    supabase.from('shop_orders').select('status,total').in('status', ['paid', 'delivered']).gte('created_at', new Date(Date.now() - 30 * 86400_000).toISOString()),
    listSignups(), listOffers(),
  ])
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short' })
  const notifyRows = signups.map(x => ({ id: x.id, name: x.name, phone: x.phone, wa_id: x.wa_id, email: x.email, when: day(x.created_at), notified: x.notified_at ? day(x.notified_at) : null, wa: signupWaLink(x) }))
  const waitingN = notifyRows.filter(r => !r.notified).length
  const orders = [...(openRes.data ?? []), ...(doneRes.data ?? [])].map(o => ({ ...o, total: Number(o.total) })) as Order[]
  const receipts = await signedUrls(orders.map(o => o.receipt_path))
  const today = myToday()
  const booked = await bookedByDay()

  // An unused voucher shows on that customer's next order, so it isn't forgotten.
  const tel = (p: string) => p.replace(/\D/g, '').replace(/^0/, '60')
  const voucherFor = (o: Order) => o.phone && o.status !== 'delivered' ? offers.find(v => v.status === 'voucher' && v.orderId !== o.id && v.phone && tel(v.phone) === tel(o.phone))?.voucher ?? 0 : 0

  const rows: Row[] = orders.map(o => {
    const qty: Record<string, number> = {}
    for (const l of o.items) qty[l.id] = (qty[l.id] ?? 0) + (l.units || l.qty)
    const c = o.ai_check
    return {
      id: o.id, code: o.code, name: o.name, phone: o.phone, address: String(o.address || '').replace(/\s*\n\s*/g, ', '),
      date: orderDate(o.delivery), deliveryNote: String(o.delivery || '').replace(/^\d{4}-\d{2}-\d{2}\s*(\([^)]*\))?\s*(·\s*)?/, ''),
      voucher: voucherFor(o), note: o.note || '', status: o.status, handed: !!o.delivered_at && o.status !== 'delivered', total: o.total, missing: missingInfo(o), qty,
      statusLabel: o.manual && o.status === 'awaiting_payment' ? (o.manual.payment ? 'Unpaid' : 'Not known') : PAY_LABEL[o.status] || STATUS_LABEL[o.status] || o.status,
      lines: o.items.map(l => ({ text: `${l.qty}× ${l.variant || l.name}`, rm: rm(l.line_total) })),
      extras: [
        ...(o.pricing ? pricingRows(o.pricing).map(r => `${r.label}: ${r.amount < 0 ? '−' : ''}${rm(Math.abs(r.amount))}`) : []),
        ...(o.pricing && o.pricing.delivery_fee === null ? ['Delivery fee: not charged yet, agree it on WhatsApp'] : []),
      ],
      ordered: new Date(o.created_at).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
      ai: c ? { ok: c.verdict === 'match', text: c.verdict === 'match' ? `Receipt matches: ${c.amount ? rm(c.amount) : ''} on ${c.date ?? '?'}${c.bank ? ` via ${c.bank}` : ''}` : `Check this: ${c.reasons.join(' · ')}` } : null,
      receipt: o.receipt_path ? receipts.get(o.receipt_path) ?? null : null,
      wa: o.phone ? waLink(o.phone) : null,
      ideas: o.status === 'delivered' || o.delivered_at ? [] : suggestDays(o.items, settings, booked, 4).filter(d => d.date !== orderDate(o.delivery)).slice(0, 3),
      waPaid: o.phone && o.status === 'paid' ? waLink(o.phone, paidMessage(o.name)) : null,
    }
  })
  const used = new Set(rows.flatMap(r => Object.keys(r.qty)))
  const cols: Col[] = products.filter(p => ALWAYS.includes(p.id) || used.has(p.id))
    .sort((a, b) => (ALWAYS.indexOf(a.id) + 1 || 99) - (ALWAYS.indexOf(b.id) + 1 || 99) || a.sort - b.sort)
    .map(p => ({ id: p.id, name: p.name, short: SHORT[p.id] || p.name, kg: unitKg(p.unit), group: p.id === 'royale' || p.id === 'taster' ? 'mixed' : p.id === 'blackthorn' || p.id === 'musangking' ? p.id : null }))

  const open = rows.filter(r => r.status !== 'delivered')
  const needCheck = open.filter(r => r.status === 'needs_review' || r.status === 'checking').length
  const incomplete = open.filter(r => r.missing.length).length
  const paid30 = (counts.data ?? []).reduce((s, o) => s + Number(o.total), 0)

  return (
    <>
      <div className="ph-row">
        <div>
          <h1 className="ph">Orders</h1>
          <p className="cap">Every order by delivery date, from your shop and from Apple. Tap ✅ Delivered when it’s done (even if they pay later), or 🗓 Delay to pick another day. Tap a name for details.</p>
        </div>
        <CopyLink />
      </div>

      <div className="grid">
        <Stat label="Needs your check" value={needCheck} yes={needCheck > 0} fruit="rambutan" />
        <Stat label="Orders to deliver" value={open.filter(r => !r.handed).length} fruit="durian" />
        <Stat label="Paid (30 days)" value={rm(paid30)} fruit="passion" />
        <Stat label="Incomplete orders" value={incomplete} yes={incomplete > 0} fruit="mangosteen" />
      </div>

      <OrdersBoard rows={rows} cols={cols} today={today} />

      {offers.length > 0 && <>
        <h2 className="ph2" id="offers">🎁 Refunds and vouchers</h2>
        <p className="cap">Black Thorn customers who paid the old price. Tap what they chose. A refund you’ve paid goes into Cash Out by itself.</p>
        <Offers offers={offers} />
      </>}

      <h2 className="ph2" id="to-notify">🔔 To notify {waitingN ? `(${waitingN} waiting)` : ''}</h2>
      <p className="cap">People who tapped “Notify me” on the off-season page. When the gate opens, tell Apple <i>“blast the notify list”</i> — or copy the numbers into a WhatsApp broadcast list here, then mark them as messaged.</p>
      <NotifyList rows={notifyRows} message={openMessage()} />

      <h2 className="ph2">Stock on the shop</h2>
      <p className="cap">Changes go live on the order page within seconds. “Left” counts down by itself as people order; leave it empty for no limit.</p>
      <div className="panel stock-panel">
        {products.map(p => <StockRow key={p.id} p={{ id: p.id, name: p.name, emoji: p.emoji, image: p.image_url, unit: p.unit, price: p.price, hasVariants: !!p.variants?.length, in_stock: p.in_stock, stock: p.stock, active: p.active, soldOut: soldOut(p) }} />)}
      </div>

      <h2 className="ph2">Shop settings</h2>
      <ShopSettingsForm s={{ ...settings, hasQr: !!settings.qr_path, maps: mapsReady(), today }} />
    </>
  )
}
