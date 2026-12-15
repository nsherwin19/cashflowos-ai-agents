// The Orders tab: online orders from the public /order page, their payment
// receipts, the live stock list, and shop settings (QR, open/closed).
import { supabase } from '@/lib/supabase'
import { getProducts, getSettings, signedUrl, soldOut, STATUS_LABEL, waLink, paidMessage, type Order } from '@/lib/shop'
import { rm } from '@/lib/records'
import { pricingRows } from '@/lib/shop-pricing'
import { mapsReady } from '@/lib/shop-maps'
import Stat from '@/app/_components/Stat'
import { myToday } from '@/lib/shop-dates'
import { OrderActions, StockRow, ShopSettingsForm, CopyLink, NotifyList } from './OrdersClient'
import { listSignups, openMessage, signupWaLink } from '@/lib/shop-notify'

export const dynamic = 'force-dynamic'

const FILTERS = [
  { key: 'todo', label: 'To do', statuses: ['needs_review', 'checking', 'awaiting_payment', 'paid'] },
  { key: 'paid', label: 'Paid, to deliver', statuses: ['paid'] },
  { key: 'review', label: 'Needs your check', statuses: ['needs_review', 'checking'] },
  { key: 'waiting', label: 'Waiting payment', statuses: ['awaiting_payment'] },
  { key: 'all', label: 'All', statuses: [] as string[] },
]

export default async function Orders({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f = 'todo' } = await searchParams
  const filter = FILTERS.find(x => x.key === f) ?? FILTERS[0]
  let q = supabase.from('shop_orders').select('*').order('created_at', { ascending: false }).limit(100)
  if (filter.statuses.length) q = q.in('status', filter.statuses)
  const [{ data }, products, settings, counts, signups] = await Promise.all([
    q, getProducts(true), getSettings(),
    supabase.from('shop_orders').select('status,total,created_at').gte('created_at', new Date(Date.now() - 30 * 86400_000).toISOString()),
    listSignups(),
  ])
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short' })
  const notifyRows = signups.map(x => ({ id: x.id, name: x.name, phone: x.phone, wa_id: x.wa_id, email: x.email, when: day(x.created_at), notified: x.notified_at ? day(x.notified_at) : null, wa: signupWaLink(x) }))
  const waitingN = notifyRows.filter(r => !r.notified).length
  const orders = (data ?? []).map(o => ({ ...o, total: Number(o.total) })) as Order[]
  const receipts = await Promise.all(orders.map(o => signedUrl(o.receipt_path)))
  const c = counts.data ?? []
  const needCheck = c.filter(o => o.status === 'needs_review').length
  const toDeliver = c.filter(o => o.status === 'paid').length
  const paid30 = c.filter(o => o.status === 'paid' || o.status === 'delivered').reduce((s, o) => s + Number(o.total), 0)

  return (
    <>
      <div className="ph-row">
        <div>
          <h1 className="ph">Orders</h1>
          <p className="cap">Online orders from your shop page. Tell Apple “Royale sold out” and the page updates live.</p>
        </div>
        <CopyLink />
      </div>

      <div className="grid">
        <Stat label="Needs your check" value={needCheck} yes={needCheck > 0} fruit="rambutan" />
        <Stat label="Paid, to deliver" value={toDeliver} fruit="durian" />
        <Stat label="Paid (30 days)" value={rm(paid30)} fruit="passion" />
        <Stat label="Shop" value={!settings.season_open ? 'Off-season' : settings.orders_open ? 'Open' : 'Closed'} fruit="mangosteen" />
      </div>

      <div className="ord-filters">
        {FILTERS.map(x => <a key={x.key} href={`/orders?f=${x.key}`} className={x.key === filter.key ? 'on' : ''}>{x.label}</a>)}
      </div>

      {orders.length === 0 ? (
        <div className="panel"><p className="cap" style={{ margin: 0 }}>No orders here yet. Share your shop link to get the first one! 🍈</p></div>
      ) : (
        <div className="ord-list">
          {orders.map((o, i) => (
            <article key={o.id} className={`ord-card s-${o.status}`}>
              <header>
                <div>
                  <b className="ord-code">{o.code}</b>
                  <span className={`ord-pill s-${o.status}`}>{STATUS_LABEL[o.status] || o.status}</span>
                </div>
                <time>{new Date(o.created_at).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time>
              </header>
              <div className="ord-body">
                <div>
                  <p className="ord-name">{o.name} · <a href={waLink(o.phone)} target="_blank" rel="noreferrer">💬 {o.phone}</a></p>
                  {o.status === 'paid' && <a className="btn sm ord-wa" href={waLink(o.phone, paidMessage(o.name))} target="_blank" rel="noreferrer">💬 Send “it’s paid” on WhatsApp</a>}
                  <ul className="ord-items">
                    {o.items.map((l, j) => <li key={j}>{l.qty}× {l.variant || l.name} <span>{rm(l.line_total)}</span></li>)}
                  </ul>
                  {o.pricing ? pricingRows(o.pricing).map(r => <p key={r.label} className="ord-meta">{r.label}: {r.amount < 0 ? '−' : ''}{rm(Math.abs(r.amount))}</p>) : null}
                  {o.pricing && o.pricing.delivery_fee === null ? <p className="ord-meta">🚚 Delivery fee: not charged yet — agree it on WhatsApp</p> : null}
                  <p className="ord-total">Total <b>{rm(o.total)}</b></p>
                  {o.address && <p className="ord-meta">📍 {o.address}</p>}
                  {o.delivery && <p className="ord-meta">🚚 {o.delivery}</p>}
                  {o.note && <p className="ord-meta">📝 {o.note}</p>}
                  {o.ai_check && (
                    <p className={`ord-ai ${o.ai_check.verdict}`}>
                      🤖 {o.ai_check.verdict === 'match'
                        ? `Receipt matches: ${o.ai_check.amount ? rm(o.ai_check.amount) : ''} on ${o.ai_check.date ?? '?'}${o.ai_check.bank ? ` via ${o.ai_check.bank}` : ''}`
                        : `Check this: ${o.ai_check.reasons.join(' · ')}`}
                    </p>
                  )}
                </div>
                {receipts[i] ? (
                  <a className="ord-receipt" href={receipts[i]!} target="_blank" rel="noreferrer"><img src={receipts[i]!} alt={`Receipt for ${o.code}`} /><span>Open receipt</span></a>
                ) : null}
              </div>
              <OrderActions id={o.id} status={o.status} />
            </article>
          ))}
        </div>
      )}

      <h2 className="ph2" id="to-notify">🔔 To notify {waitingN ? `(${waitingN} waiting)` : ''}</h2>
      <p className="cap">People who tapped “Notify me” on the off-season page. When the gate opens, tell Apple <i>“blast the notify list”</i> — or copy the numbers into a WhatsApp broadcast list here, then mark them as messaged.</p>
      <NotifyList rows={notifyRows} message={openMessage()} />

      <h2 className="ph2">Stock on the shop</h2>
      <p className="cap">Changes go live on the order page within seconds. “Left” counts down by itself as people order; leave it empty for no limit.</p>
      <div className="panel stock-panel">
        {products.map(p => <StockRow key={p.id} p={{ id: p.id, name: p.name, emoji: p.emoji, image: p.image_url, unit: p.unit, price: p.price, hasVariants: !!p.variants?.length, in_stock: p.in_stock, stock: p.stock, active: p.active, soldOut: soldOut(p) }} />)}
      </div>

      <h2 className="ph2">Shop settings</h2>
      <ShopSettingsForm s={{ ...settings, hasQr: !!settings.qr_path, maps: mapsReady(), today: myToday() }} />
    </>
  )
}
