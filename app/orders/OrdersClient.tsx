'use client'
import { useState, useTransition } from 'react'
import { dayLabel, deliveryWindow } from '@/lib/shop-dates'
import { useRouter } from 'next/navigation'
import { cancelOrder, markDelivered, markNotReceived, markPaid, markSignupsNotified, removeSignup, saveProduct, saveShopSettings } from './actions'

export function OrderActions({ id, status, canPay = true, deliver = true, handed = false }: { id: number; status: string; canPay?: boolean; deliver?: boolean; handed?: boolean }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState('')
  const router = useRouter()
  const run = (fn: (id: number) => Promise<{ ok: boolean; message?: string }>, confirmText?: string) => () => {
    if (confirmText && !window.confirm(confirmText)) return
    start(async () => {
      const r = await fn(id)
      setMsg(r.ok ? '' : r.message || 'Something went wrong.')
      router.refresh()
    })
  }
  const closed = ['rejected', 'cancelled', 'delivered'].includes(status)
  if (closed) return null
  return (
    <footer className="ord-actions">
      {status !== 'paid' && canPay && <button className="btn sm" disabled={pending} onClick={run(markPaid)}>✅ Payment received</button>}
      {status !== 'awaiting_payment' && status !== 'paid' && <button className="btn sm ghost" disabled={pending} onClick={run(markNotReceived, handed ? 'Mark as NOT received? The order stays here as delivered but unpaid.' : 'Mark as NOT received? The stock goes back on the shop.')}>❌ Not received</button>}
      {status === 'paid' && deliver && <button className="btn sm" disabled={pending} onClick={run(i => markDelivered(i))}>🚚 Delivered</button>}
      {status === 'paid' && <button className="btn sm ghost" disabled={pending} onClick={run(markNotReceived, 'Payment turned out NOT received? This takes it out of Cash In and puts the stock back.')}>❌ Not received</button>}
      {!handed && <button className="btn sm ghost" disabled={pending} onClick={run(cancelOrder, 'Cancel this order? The stock goes back on the shop.')}>Cancel order</button>}
      {msg && <span className="ord-msg">{msg}</span>}
    </footer>
  )
}

type StockP = { id: string; name: string; emoji: string; image: string | null; unit: string; price: number; hasVariants: boolean; in_stock: boolean; stock: number | null; active: boolean; soldOut: boolean }

export function StockRow({ p }: { p: StockP }) {
  const [pending, start] = useTransition()
  const [stock, setStock] = useState(p.stock === null ? '' : String(p.stock))
  const [price, setPrice] = useState(String(p.price))
  const [msg, setMsg] = useState('')
  const router = useRouter()
  const save = (patch: Parameters<typeof saveProduct>[1]) => start(async () => {
    const r = await saveProduct(p.id, patch)
    setMsg(r.ok ? 'Saved ✓' : r.message || 'Error')
    router.refresh()
    setTimeout(() => setMsg(''), 2000)
  })
  const dirty = stock !== (p.stock === null ? '' : String(p.stock)) || (!p.hasVariants && Number(price) !== p.price)
  return (
    <div className={`stock-row${!p.active ? ' hidden' : p.soldOut ? ' sold' : ''}`}>
      <div className="stock-name">
        {p.image ? <img src={p.image} alt="" /> : <span>{p.emoji}</span>}
        <div><b>{p.name}</b><small>{!p.active ? 'Hidden from the page' : p.soldOut ? 'Sold out' : 'On sale'}</small></div>
      </div>
      <label className="stock-toggle">
        <input type="checkbox" checked={p.in_stock && !(p.stock !== null && p.stock <= 0)} disabled={pending || !p.active}
          onChange={e => save(e.target.checked && p.stock !== null && p.stock <= 0 ? { in_stock: true, stock: null } : { in_stock: e.target.checked })} />
        <span>{p.soldOut ? 'Sold out' : 'In stock'}</span>
      </label>
      <label className="stock-num"><span>Left</span>
        <input inputMode="numeric" value={stock} placeholder="no limit" onChange={e => setStock(e.target.value.replace(/\D/g, ''))} /></label>
      {p.hasVariants ? <span className="stock-num muted">bundle prices</span> : (
        <label className="stock-num"><span>RM / {p.unit}</span>
          <input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value.replace(/[^\d.]/g, ''))} /></label>
      )}
      <div className="stock-btns">
        {dirty && <button className="btn sm" disabled={pending} onClick={() => save({ stock: stock === '' ? null : Number(stock), ...(p.hasVariants ? {} : { price: Number(price) }) })}>Save</button>}
        <button className="btn sm ghost" disabled={pending} onClick={() => save({ active: !p.active })}>{p.active ? 'Hide' : 'Show'}</button>
        {msg && <span className="ord-msg">{msg}</span>}
      </div>
    </div>
  )
}

// Shrink the QR a little before upload (keeps it sharp but well under the limit).
async function shrinkQr(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size < 900_000) return file
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url })
    const scale = Math.min(1, 1100 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const blob = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/png'))
    return blob ? new File([blob], 'qr.png', { type: 'image/png' }) : file
  } catch { return file } finally { URL.revokeObjectURL(url) }
}

type Cfg = { orders_open: boolean; season_open: boolean; payee_name: string; announcement: string; full_days: string[]; today: string; hasQr: boolean; maps: boolean
  discount_tiers: { over: number; pct: number }[]; promos: { code: string; pct: number; active: boolean }[]
  delivery: { anchor: string; bands: { upto: number; fee: number }[] } }
export function ShopSettingsForm({ s }: { s: Cfg }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState('')
  const [qrPreview, setQrPreview] = useState<string | null>(null)
  const router = useRouter()
  return (
    <form className="panel shop-settings" action={fd => start(async () => {
      const f = fd.get('qr')
      if (f instanceof File && f.size > 0) fd.set('qr', await shrinkQr(f))
      const r = await saveShopSettings(fd)
      setMsg(r.ok ? r.message || 'Saved ✓' : r.message || 'Error')
      router.refresh()
    })}>
      <label className="ss-row check"><input type="checkbox" name="season_open" defaultChecked={s.season_open} /> <span><b>🍈 Durian season is open</b> — untick off-season: the order link shows the closed orchard gate with the durian character instead of the shop.</span></label>
      <label className="ss-row check"><input type="checkbox" name="orders_open" defaultChecked={s.orders_open} /> <span><b>Shop is open</b> — untick when fully booked (customers see “fully booked”).</span></label>
      <div className="ss-qr">
        <div className="ss-qr-img">{qrPreview ? <img src={qrPreview} alt="New QR" /> : s.hasQr ? <img src="/api/shop/qr" alt="Your DuitNow QR" /> : <span>No QR yet</span>}</div>
        <label className="ss-row"><span><b>DuitNow QR</b> — customers scan this to pay. Upload a screenshot of your bank’s “receive money” QR.</span>
          <input type="file" name="qr" accept="image/*" onChange={e => { const f = e.target.files?.[0]; setQrPreview(f ? URL.createObjectURL(f) : null) }} /></label>
      </div>
      <label className="ss-row"><span><b>Account name on receipts</b> — the name customers see when they pay you (e.g. “YUAN FAMILY ENTERPRISE”). The AI checks receipts against it.</span>
        <input name="payee_name" defaultValue={s.payee_name} placeholder="As shown on the payment receipt" /></label>
      <label className="ss-row"><span><b>Message at the top of the shop</b></span>
        <textarea name="announcement" rows={2} defaultValue={s.announcement} /></label>
      <div className="ss-row"><span><b>Sold-out delivery days</b> — tick a day to cross it out on the order page (customers can’t pick it). ASAP goes to the nearest day with room. Daily stock: tell Apple “29 Dec: 3 Royale, 5 Black Thorn” (1 Royale = 2 Taster).</span>
        <div className="ss-days">
          {deliveryWindow(s.today).map(d => (
            <label key={d} className="ss-day"><input type="checkbox" name="full" value={d} defaultChecked={s.full_days.includes(d)} />
              <span>{dayLabel(d)}</span></label>
          ))}
          {s.full_days.filter(d => !deliveryWindow(s.today).includes(d)).map(d => <input key={d} type="hidden" name="full" value={d} />)}
        </div></div>
      <label className="ss-row"><span><b>Order discounts</b> — one per line: <code>above RM = % off</code> (whole order, before delivery)</span>
        <textarea name="discount_tiers" rows={3} defaultValue={s.discount_tiers.map(t => `${t.over} = ${t.pct}`).join('\n')} /></label>
      <label className="ss-row"><span><b>Secret promo codes</b> — one per line: <code>CODE = % off</code>. Never shown on the page; customers type it at checkout, on top of the order discount. Delete a line to stop that code.</span>
          <textarea name="promos" rows={3} defaultValue={s.promos.filter(p => p.active).map(p => `${p.code} = ${p.pct}`).join('\n')} placeholder="SECRETWORD = 5" /></label>
      <label className="ss-row"><span><b>Delivery starts from</b>{s.maps ? '' : ' — ⚠️ Google Maps key not set yet, so customers are told you’ll WhatsApp the fee'}</span>
        <input name="delivery_anchor" defaultValue={s.delivery.anchor} /></label>
      <label className="ss-row"><span><b>Delivery fee by driving distance</b> — one per line: <code>up to km = RM</code>. Further than the last line can’t order.</span>
        <textarea name="delivery_bands" rows={3} defaultValue={s.delivery.bands.map(b => `${b.upto} = ${b.fee}`).join('\n')} /></label>
      <div className="ss-save"><button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</button>{msg && <span className="ord-msg">{msg}</span>}</div>
    </form>
  )
}

export function CopyLink() {
  const [done, setDone] = useState(false)
  return (
    <div className="ord-link">
      <a className="btn ghost" href="/order" target="_blank" rel="noreferrer">Open shop ↗</a>
      <button className="btn" onClick={async () => { await navigator.clipboard.writeText(`${window.location.origin}/order`); setDone(true); setTimeout(() => setDone(false), 2000) }}>
        {done ? 'Copied ✓' : '🔗 Copy shop link'}
      </button>
    </div>
  )
}

// "To notify" — people who asked to hear when the orchard gate opens.
type NotifyRow = { id: number; name: string; phone: string | null; wa_id: string | null; email: string | null; when: string; notified: string | null; wa: string | null }
export function NotifyList({ rows, message }: { rows: NotifyRow[]; message: string }) {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState('')
  const [showDone, setShowDone] = useState(false)
  const router = useRouter()
  const waiting = rows.filter(r => !r.notified)
  const shown = showDone ? rows : waiting
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); setMsg(`${what} copied ✓`) } catch { setMsg('Couldn’t copy — select and copy by hand.') } }
  const phones = waiting.filter(r => r.phone).map(r => r.phone!).join('\n')
  const emails = waiting.filter(r => r.email).map(r => r.email!).join(', ')
  return (
    <div className="panel notify-panel">
      <div className="nl-tools">
        <button className="btn" disabled={!phones} onClick={() => copy(phones, `${waiting.filter(r => r.phone).length} numbers`)}>📋 Copy waiting numbers</button>
        {emails && <button className="btn ghost" onClick={() => copy(emails, `${waiting.filter(r => r.email).length} emails`)}>✉️ Copy emails</button>}
        <button className="btn ghost" onClick={() => copy(message, 'Message')}>💬 Copy the message</button>
        <button className="btn ghost" disabled={!waiting.length || pending} onClick={() => {
          if (!confirm(`Mark all ${waiting.length} as messaged? Do this after you’ve sent the broadcast.`)) return
          start(async () => { const r = await markSignupsNotified('all'); setMsg(r.message || (r.ok ? 'Done ✓' : 'Error')); router.refresh() })
        }}>✅ Mark all as messaged</button>
        {rows.length > waiting.length && <label className="nl-toggle"><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} /> Show already messaged</label>}
        {msg && <span className="ord-msg">{msg}</span>}
      </div>
      {shown.length === 0 ? <p className="cap" style={{ margin: 0 }}>{rows.length ? 'Everyone on the list has been messaged 🎉' : 'No sign-ups yet. They’ll appear here when visitors tap “Notify me” on the off-season page.'}</p> : (
        <div className="nl-rows">
          {shown.map(r => (
            <div key={r.id} className={`nl-row${r.notified ? ' done' : ''}`}>
              <div className="nl-who"><b>{r.name}</b><small>{[r.phone, r.wa_id ? `WA ID: ${r.wa_id}` : '', r.email].filter(Boolean).join(' · ')}</small><small>Signed up {r.when}{r.notified ? ` · messaged ${r.notified}` : ''}</small></div>
              <div className="nl-act">
                {r.wa ? <a className="btn" href={r.wa} target="_blank" rel="noopener noreferrer">WhatsApp</a> : r.wa_id ? <button className="btn ghost" onClick={() => copy(r.wa_id!, 'WhatsApp ID')}>Copy ID</button> : null}
                {!r.notified && <button className="btn ghost" disabled={pending} onClick={() => start(async () => { await markSignupsNotified([r.id]); router.refresh() })} title="Mark as messaged">✓</button>}
                <button className="btn ghost" disabled={pending} title="Remove from the list" onClick={() => { if (confirm(`Remove ${r.name} from the list?`)) start(async () => { await removeSignup(r.id); router.refresh() }) }}>✕</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
