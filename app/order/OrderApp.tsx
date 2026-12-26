'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { nextOffer, priceOrder, pricingRows, type DeliveryBand, type DeliveryOffer, type DiscountTier, type Pricing } from '@/lib/shop-pricing'
import { fits, needOf } from '@/lib/shop-boxes'
import { ASAP, ASAP_DAYS, ASAP_LABEL, ASAP_SEARCH_DAYS, beforeSeason, dayLabel, deliveryWindow, firstDay } from '@/lib/shop-dates'

// The public order page: 1) pick fruit  2) your details  3) pay by QR + upload receipt.
// Stock refreshes every few seconds, so sold-out items lock out live.

export type ShopItem = {
  id: string; name: string; description: string; image: string | null; images?: string[]; emoji: string; unit: string
  price: number; variants: { key: string; label: string; price: number; units?: number }[] | null
  tiers: number[] | null; max: number; soldOut: boolean; left: number | null
}
type Line = { key: string; id: string; variant: string | null; qty: number }

const rm = (n: number) => 'RM ' + n.toLocaleString('en-MY', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

function linePrice(it: ShopItem, qty: number, variant: string | null) {
  if (it.variants?.length) {
    const v = it.variants.find(x => x.key === variant) ?? it.variants[0]
    return { total: v.price * qty, label: v.label }
  }
  if (it.tiers?.length) {
    const t = it.tiers
    return { total: qty <= t.length ? t[qty - 1] : t[t.length - 1] + (qty - t.length) * it.price, label: it.name }
  }
  return { total: it.price * qty, label: it.name }
}

const SAVED = 'yuan-order'

// Big phone photos are shrunk before upload (keeps them fast and under the size limit).
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size < 1_500_000) return file
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url })
    const scale = Math.min(1, 1800 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const blob = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.88))
    return blob ? new File([blob], 'receipt.jpg', { type: 'image/jpeg' }) : file
  } catch { return file } finally { URL.revokeObjectURL(url) }
}

type Extra = { label: string; amount: number }
type Placed = { code: string; token: string; total: number; lines: { label: string; qty: number; total: number }[]; extras?: Extra[]; feeToConfirm?: boolean }

export default function OrderApp({ items: initial, open: initialOpen, announcement, today: initialToday, fullDays, dayLeft, hasQr, payee, tiers, hasPromo, maps, maxKm, delivery }: {
  items: ShopItem[]; open: boolean; announcement: string; today: string; fullDays: string[]; dayLeft: Record<string, Record<string, number>>; hasQr: boolean; payee: string
  tiers: DiscountTier[]; hasPromo: boolean; maps: boolean; maxKm: number
  delivery: { bands: DeliveryBand[]; offers: DeliveryOffer[] }
}) {
  const [items, setItems] = useState(initial)
  const [open, setOpen] = useState(initialOpen)
  const [cart, setCart] = useState<Line[]>([])
  const need = needOf(cart) // how much of each day's stock the basket uses
  const needKey = JSON.stringify(need)
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [pick, setPick] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ name: '', phone: '', unit: '', address: '', delivery: ASAP, note: '' })
  const [full, setFull] = useState(fullDays)
  const [left, setLeft] = useState(dayLeft)
  const [today, setToday] = useState(initialToday)
  const [promo, setPromo] = useState<{ code: string; pct: number } | null>(null)
  const [place, setPlace] = useState<{ text: string; km: number; fee: number; quote: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [placed, setPlaced] = useState<Placed | null>(null)
  const top = useRef<HTMLDivElement>(null)

  // Refreshing or reopening the link always starts a fresh order page. If they left an
  // order unpaid, show a small reminder with a link to pay it (never trap them on payment).
  const [unpaid, setUnpaid] = useState<{ code: string; token: string; total: number } | null>(null)
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(SAVED) || 'null')
      if (s?.code && Date.now() - s.at < 3 * 86400_000) {
        fetch(`/api/shop/order?code=${encodeURIComponent(s.code)}&t=${encodeURIComponent(s.token)}`, { cache: 'no-store' })
          .then(r => r.json()).then(d => {
            if (d.ok && d.status === 'awaiting_payment') setUnpaid({ code: s.code, token: s.token, total: s.total })
            else localStorage.removeItem(SAVED)
          }).catch(() => {})
      } else localStorage.removeItem(SAVED)
    } catch {}
  }, [])

  // Live stock — every 8s while the page is open, and when it comes back into view.
  useEffect(() => {
    let alive = true
    const tick = async () => {
      try {
        const r = await fetch('/api/shop/stock', { cache: 'no-store' })
        const d = await r.json()
        if (!alive) return
        if (d.season === false) { location.reload(); return }
        setOpen(d.open)
        if (Array.isArray(d.full)) setFull(d.full)
        if (d.left && typeof d.left === 'object') setLeft(d.left)
        if (d.today) setToday(d.today)
        setItems(prev => prev.map(it => {
          const live = d.products.find((p: any) => p.id === it.id)
          return live ? { ...it, soldOut: live.soldOut, left: live.left, price: live.price } : { ...it, soldOut: true }
        }))
      } catch {}
    }
    const id = setInterval(tick, 8000)
    const vis = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', vis)
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', vis) }
  }, [])

  // The chosen delivery day just filled up (or slipped out of the window) → clear it and say so.
  useEffect(() => {
    const d = form.delivery
    if (!d) return
    if (d !== ASAP && (full.includes(d) || !deliveryWindow(today).includes(d))) {
      setForm(f => ({ ...f, delivery: '' }))
      setErr(`Sorry — ${dayLabel(d)} just filled up. Please pick another day, or ASAP.`)
    } else if (d !== ASAP && !fits(need, left[d])) {
      setForm(f => ({ ...f, delivery: '' }))
      setErr(`Sorry — ${dayLabel(d)} doesn’t have room for your basket any more. Please pick another day, or ASAP.`)
    }
  }, [full, left, needKey, today, form.delivery])

  // Something in the basket just sold out → take it out and say so.
  useEffect(() => {
    const gone = cart.filter(l => items.find(i => i.id === l.id)?.soldOut)
    if (gone.length) {
      setCart(c => c.filter(l => !gone.includes(l)))
      setNotice(`Sorry — ${[...new Set(gone.map(l => items.find(i => i.id === l.id)?.name))].join(', ')} just sold out and was removed from your basket.`)
    }
  }, [items, cart])

  const lines = useMemo(() => cart.map(l => {
    const it = items.find(i => i.id === l.id)!
    const p = linePrice(it, l.qty, l.variant)
    return { ...l, label: p.label, total: p.total, item: it }
  }), [cart, items])
  const subtotal = lines.reduce((s, l) => s + l.total, 0)
  const pricing = priceOrder(subtotal, tiers, promo ? { code: promo.code, pct: promo.pct, active: true } : null, promo?.code ?? null,
    { fee: maps ? place?.fee ?? null : null, km: maps ? place?.km ?? null : null }, delivery)
  const goods = pricing.subtotal - pricing.bulk - pricing.promo
  const feeTip = maps && place ? nextOffer(place.km, goods, delivery) : null
  const total = pricing.total
  const nextTier = [...tiers].sort((a, b) => a.over - b.over).find(t => subtotal <= t.over && t.pct > pricing.bulk_pct)
  const count = cart.reduce((s, l) => s + l.qty, 0)

  const qtyOf = (id: string, variant: string | null) => cart.find(l => l.id === id && l.variant === variant)?.qty ?? 0
  function setQty(it: ShopItem, variant: string | null, qty: number) {
    setNotice('')
    const key = `${it.id}:${variant ?? ''}`
    setCart(c => {
      const rest = c.filter(l => l.key !== key)
      return qty <= 0 ? rest : [...rest, { key, id: it.id, variant, qty: Math.min(qty, it.max) }]
    })
  }

  const go = (s: 1 | 2 | 3, push = true) => {
    setStep(s); setErr('')
    if (push && typeof window !== 'undefined') history.pushState({ ...history.state, shopStep: s }, '') // keep Next.js's own state, or Back reloads
    top.current?.scrollIntoView({ behavior: 'smooth' })
  }
  // Phone/browser Back: payment → fresh order page, delivery → basket.
  const cartRef = useRef(cart); cartRef.current = cart
  const placedRef = useRef(placed); placedRef.current = placed
  useEffect(() => {
    history.replaceState({ ...history.state, shopStep: 1 }, '')
    const onPop = (e: PopStateEvent) => {
      const want = Number(e.state?.shopStep) || 1
      if (placedRef.current && want < 3) {
        const p = placedRef.current
        setUnpaid({ code: p.code, token: p.token, total: p.total }); setPlaced(null); go(1, false); return
      }
      if (want === 3 && !placedRef.current) { go(1, false); return }
      if (want === 2 && !cartRef.current.length) { go(1, false); return }
      go(want as 1 | 2 | 3, false)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  async function placeOrder(e: React.FormEvent) {
    e.preventDefault()
    if (maps && !place) { setErr('Please pick your address from the suggestions so we can work out delivery.'); return }
    if (!form.delivery) { setErr('Please choose when you’d like your durian.'); return }
    setBusy(true); setErr('')
    try {
      const r = await fetch('/api/shop/order', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, address: maps ? [form.unit.trim(), place?.text].filter(Boolean).join(', ') : form.address, promo: promo?.code ?? '', quote: place?.quote ?? '', phone: '+60' + form.phone.replace(/\D/g, '').replace(/^60/, '').replace(/^0/, ''), cart: cart.map(l => ({ id: l.id, variant: l.variant, qty: l.qty })) }),
      })
      const d = await r.json()
      if (!d.ok) {
        setErr(d.error === 'sold_out' ? `Sorry — ${d.product || 'an item'} just sold out. Please update your basket.`
          : d.error === 'closed' ? 'Orders are closed right now — please check back soon!'
          : d.error === 'day_full' ? 'Sorry — that day just filled up. Please pick another day.' : d.error || 'Something went wrong.')
        if (d.error === 'day_full') { setFull(f => [...new Set([...f, form.delivery])]); setForm(f => ({ ...f, delivery: '' })) }
        if (d.error === 'sold_out') go(1)
        return
      }
      const p: Pricing = d.pricing
      const saved = { code: d.code, token: d.token, total: d.total, lines: lines.map(l => ({ label: l.label, qty: l.qty, total: l.total })), extras: p ? pricingRows(p) : [], feeToConfirm: p ? p.delivery_fee === null : false, at: Date.now() }
      localStorage.setItem(SAVED, JSON.stringify(saved))
      setPlaced(saved); setUnpaid(null); setCart([]); go(3)
    } catch { setErr('Couldn’t reach us — check your connection and try again.') }
    finally { setBusy(false) }
  }

  return (
    <div className="shop" ref={top}>
      <div className={`shop-card shop-step-${step}`}>
        <div className="shop-progress" aria-label={`Step ${step} of 3`}>
          {[1, 2, 3].map(n => <span key={n} className={n <= step ? 'on' : ''} />)}
        </div>
        <p className="shop-kicker">🍈 YUAN FAMILY ORCHARD</p>

        {step === 1 && (
          <>
            <h1 className="shop-h">Fresh from our orchard to your table</h1>
            {announcement ? <p className="shop-sub">{announcement}</p> : null}
            {!open && <div className="shop-closed">🌙 Orders are closed right now — we’re fully booked. Check back soon!</div>}
            {notice && <div className="shop-notice">{notice}</div>}
            {unpaid && !placed && (
              <div className="shop-unpaid">
                <span>🧾 You have an unpaid order <b>{unpaid.code}</b> ({rm(unpaid.total)}).</span>
                <a href={`/order/${encodeURIComponent(unpaid.code)}?t=${encodeURIComponent(unpaid.token)}`}>Pay now →</a>
                <button type="button" aria-label="Dismiss" onClick={() => setUnpaid(null)}>✕</button>
              </div>
            )}
            {tiers.length ? (
              <div className="shop-tiers shop-tiers-list">
                <b>🎁 Order discounts</b>
                <ul>{[...tiers].sort((a, b) => a.over - b.over).map(t => <li key={t.over}><span>&gt; {rm(t.over)}</span><b>{t.pct}% discount</b></li>)}</ul>
              </div>
            ) : null}
            {maps && delivery.bands.length ? <DeliveryNote d={delivery} /> : null}

            <div className="shop-list">
              {items.map(it => {
                const variant = it.variants?.length ? (pick[it.id] ?? it.variants[0].key) : null
                const q = qtyOf(it.id, variant)
                const disabled = it.soldOut || !open
                return (
                  <article key={it.id} className={`shop-item${it.soldOut ? ' sold' : ''}`}>
                    <div className="shop-img">
                      <Photos srcs={it.images?.length ? it.images : it.image ? [it.image] : []} name={it.name} emoji={it.emoji} />
                      {it.soldOut && <b className="shop-badge">Sold out</b>}
                      {!it.soldOut && it.left !== null && <b className="shop-badge low">Only {it.left} left</b>}
                    </div>
                    <div className="shop-info">
                      <h3>{it.name}</h3>
                      <p>{it.description}</p>
                      {it.variants?.length ? (
                        <select className="shop-select" value={variant ?? ''} disabled={disabled}
                          onChange={e => setPick(p => ({ ...p, [it.id]: e.target.value }))}>
                          {it.variants.map(v => <option key={v.key} value={v.key}>{v.label} — {rm(v.price)}</option>)}
                        </select>
                      ) : (
                        <p className="shop-price">{rm(it.price)} <small>/ {it.unit}</small>
                          {it.tiers && it.tiers.length > 1 ? <small className="shop-deal"> · 2 for {rm(it.tiers[1])}</small> : null}</p>
                      )}
                      <div className="shop-qty">
                        {q === 0 ? (
                          <button className="shop-add" disabled={disabled} onClick={() => setQty(it, variant, 1)}>
                            {it.soldOut ? 'Sold out' : 'Add'}
                          </button>
                        ) : (
                          <>
                            <button aria-label="Less" onClick={() => setQty(it, variant, q - 1)}>−</button>
                            <span>{q}</span>
                            <button aria-label="More" disabled={q >= it.max || disabled} onClick={() => setQty(it, variant, q + 1)}>+</button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>

            <div className={`shop-bar${count ? ' show' : ''}`}>
              <div><b>{rm(subtotal - pricing.bulk)}</b><small>{count} item{count === 1 ? '' : 's'}{pricing.bulk_pct ? ` · ${pricing.bulk_pct}% off` : ''}{nextTier ? ` · add ${rm(Math.floor(nextTier.over - subtotal) + 1)} for ${nextTier.pct}% off` : ''}</small></div>
              <button className="shop-btn" disabled={!count || !open} onClick={() => go(2)}>Continue →</button>
            </div>
          </>
        )}

        {step === 2 && (
          <form onSubmit={placeOrder}>
            <h1 className="shop-h">Where should we deliver?</h1>
            <p className="shop-sub">We’ll WhatsApp you to confirm your delivery.</p>
            <div className="shop-summary">
              {lines.map(l => <div key={l.key}><span>{l.qty}× {l.label}</span><b>{rm(l.total)}</b></div>)}
              {pricingRows(pricing).map(r => <div key={r.label} className={r.amount < 0 ? 'disc' : ''}><span>{r.label}</span><b>{r.amount < 0 ? '−' : ''}{rm(Math.abs(r.amount))}</b></div>)}
              {maps && !place ? <div className="muted"><span>Delivery</span><b>pick address ↓</b></div> : null}
              {!maps ? <div className="muted"><span>Delivery</span><b>we’ll WhatsApp you</b></div> : null}
              <div className="tot"><span>Total</span><b>{rm(total)}</b></div>
            </div>
            {feeTip && <p className="shop-feetip">🚚 Spend above {rm(feeTip.over)} (just over {rm(Math.max(0, feeTip.over - goods))} more) for {feeTip.fee === 0 ? 'FREE delivery' : `${rm(feeTip.fee)} delivery`}!</p>}
            <label className="shop-field"><span>Full name</span>
              <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Full name" autoComplete="name" /></label>
            <label className="shop-field"><span>WhatsApp number</span>
              <div className="shop-phone"><b>MY +60</b>
                <input required type="tel" inputMode="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="12-345 6789" autoComplete="tel-national" /></div></label>
            {maps ? (
              <>
                <AddressPicker value={place} onPick={setPlace} maxKm={maxKm} />
                <label className="shop-field"><span>House / unit no., floor, building</span>
                  <input required value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })} placeholder="e.g. No. 12, Block B-3-5" /></label>
              </>
            ) : (
              <label className="shop-field"><span>Delivery address</span>
                <textarea required rows={3} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="Street, area, postcode, city" autoComplete="street-address" /></label>
            )}
            <DatePicker today={today} full={full} left={left} need={need} value={form.delivery} onPick={d => { setErr(''); setForm({ ...form, delivery: d }) }} />
            <label className="shop-field"><span>Anything else? <i>(optional)</i></span>
              <input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="e.g. call when you arrive, gate code" /></label>
            {hasPromo && <PromoBox applied={promo} onApply={setPromo} />}
            {err && <div className="shop-err">{err}</div>}
            <button className="shop-btn wide" disabled={busy || (maps && !place) || !form.delivery}>{busy ? 'Placing your order…' : `Continue to payment · ${rm(total)} →`}</button>
            <button type="button" className="shop-back" onClick={() => go(1)}>← Back to basket</button>
          </form>
        )}

        {step === 3 && placed && (
          <PayStep code={placed.code} token={placed.token} total={placed.total} items={placed.lines} extras={placed.extras} feeToConfirm={placed.feeToConfirm}
            initialStatus="awaiting_payment" hasQr={hasQr} payee={payee}
            onNew={() => { localStorage.removeItem(SAVED); setPlaced(null); go(1) }} />
        )}
      </div>
      <p className="shop-foot">Yuan Family Orchard · #durYuan</p>
    </div>
  )
}

export function PayStep({ code, token, total, items, extras = [], feeToConfirm, initialStatus, statusLabel, hasQr, payee, onNew }: {
  code: string; token: string; total: number; items: { label: string; qty: number; total: number }[]; extras?: Extra[]; feeToConfirm?: boolean
  initialStatus: string; statusLabel?: string; hasQr: boolean; payee: string; onNew?: () => void
}) {
  const [status, setStatus] = useState(initialStatus)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const link = typeof window !== 'undefined' ? `${window.location.origin}/order/${code}?t=${token}` : ''

  async function upload(f: File) {
    setErr(''); setBusy(true); setPreview(URL.createObjectURL(f))
    try {
      const fd = new FormData()
      fd.append('code', code); fd.append('token', token); fd.append('file', await shrink(f))
      const r = await fetch('/api/shop/receipt', { method: 'POST', body: fd })
      const d = await r.json()
      if (!d.ok) { setErr(d.error || 'Upload failed — please try again.'); setPreview(null); return }
      setStatus(d.status)
    } catch { setErr('Upload failed — check your connection and try again.'); setPreview(null) }
    finally { setBusy(false) }
  }

  const done = ['paid', 'checking', 'needs_review', 'delivered'].includes(status)

  if (done) {
    const paid = status === 'paid' || status === 'delivered'
    return (
      <div className="shop-done">
        <div className="shop-done-ico">{paid ? '🎉' : '🧾'}</div>
        <h1 className="shop-h">{paid ? 'Payment received — thank you!' : 'Got your receipt!'}</h1>
        <p className="shop-sub">{paid
          ? `Order ${code} is confirmed. We’ll WhatsApp you about delivery.`
          : `We’re checking your payment for order ${code}. We’ll WhatsApp you once it’s confirmed.`}</p>
        <Summary items={items} extras={extras} total={total} />
        {onNew && <button className="shop-back" onClick={onNew}>Place another order</button>}
      </div>
    )
  }

  if (status === 'rejected' || status === 'cancelled') {
    return (
      <div className="shop-done">
        <div className="shop-done-ico">💬</div>
        <h1 className="shop-h">{statusLabel || 'This order is closed'}</h1>
        <p className="shop-sub">We couldn’t confirm the payment for {code}. Please WhatsApp us and we’ll sort it out.</p>
        {onNew && <button className="shop-back" onClick={onNew}>Place a new order</button>}
      </div>
    )
  }

  return (
    <div>
      <h1 className="shop-h">Pay {rm(total)} by DuitNow QR</h1>
      <p className="shop-sub">Your order <b className="shop-code">{code}</b> is held for you. Scan the QR with any banking or e-wallet app, then upload your receipt.</p>
      <div className="shop-pay">
        <div className="shop-qr">
          {hasQr ? <img src="/api/shop/qr" alt="DuitNow QR to pay Yuan Family Orchard" /> : <div className="shop-qr-missing">QR coming soon — please WhatsApp us to pay</div>}
          {hasQr && <a className="shop-qr-save" href="/api/shop/qr" download="yuan-duitnow-qr.png">Save QR to photos</a>}
        </div>
        <ol className="shop-steps">
          <li>Pay exactly <b>{rm(total)}</b>{payee ? <> to <b>{payee}</b></> : null}.</li>
          <li>Put <b>{code}</b> as the payment reference.</li>
          <li>Screenshot the “successful” page and upload it below.</li>
        </ol>
        {feeToConfirm ? <p className="shop-small">Delivery fee isn’t included — we’ll WhatsApp you about it.</p> : null}
      </div>
      <Summary items={items} extras={extras} total={total} />
      <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden
        onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = '' }} />
      {preview && busy && <img className="shop-preview" src={preview} alt="Your receipt" />}
      {err && <div className="shop-err">{err}</div>}
      <button className="shop-btn wide" disabled={busy} onClick={() => fileRef.current?.click()}>
        {busy ? 'Checking your receipt…' : '📎 Upload payment receipt'}
      </button>
      <p className="shop-small">Paying later? Keep this link to come back: <a href={link}>{link.replace(/^https?:\/\//, '').slice(0, 40)}…</a></p>
    </div>
  )
}

function Summary({ items, extras = [], total }: { items: { label: string; qty: number; total: number }[]; extras?: Extra[]; total: number }) {
  return (
    <div className="shop-summary">
      {items.map((l, i) => <div key={i}><span>{l.qty}× {l.label}</span><b>{rm(l.total)}</b></div>)}
      {extras.map(r => <div key={r.label} className={r.amount < 0 ? 'disc' : ''}><span>{r.label}</span><b>{r.amount < 0 ? '−' : ''}{rm(Math.abs(r.amount))}</b></div>)}
      <div className="tot"><span>Total</span><b>{rm(total)}</b></div>
    </div>
  )
}

// Address search (Google, via our own server) → delivery fee from the distance.
function AddressPicker({ value, onPick, maxKm }: {
  value: { text: string; km: number; fee: number; quote: string } | null
  onPick: (v: { text: string; km: number; fee: number; quote: string } | null) => void; maxKm: number
}) {
  const [q, setQ] = useState(value?.text ?? '')
  const [list, setList] = useState<{ id: string; main: string; secondary: string; text: string }[]>([])
  const [state, setState] = useState<'' | 'busy' | 'far' | 'error'>('')
  const [farKm, setFarKm] = useState(0)
  const session = useRef(Math.random().toString(36).slice(2) + Date.now().toString(36))
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function type(v: string) {
    setQ(v); onPick(null); setState('')
    if (timer.current) clearTimeout(timer.current)
    if (v.trim().length < 3) { setList([]); return }
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch(`/api/shop/places?q=${encodeURIComponent(v)}&s=${session.current}`, { cache: 'no-store' })
        const d = await r.json()
        setList(d.ok ? d.list : [])
        if (!d.ok) setState('error')
      } catch { setState('error') }
    }, 350)
  }

  async function choose(s: { id: string; text: string }) {
    setQ(s.text); setList([]); setState('busy')
    try {
      const r = await fetch(`/api/shop/delivery?place=${encodeURIComponent(s.id)}`, { cache: 'no-store' })
      const d = await r.json()
      if (d.ok && d.tooFar) { setFarKm(d.km); setState('far'); return }
      if (!d.ok) { setState('error'); return }
      onPick({ text: s.text, km: d.km, fee: d.fee, quote: d.quote }); setState('')
      session.current = Math.random().toString(36).slice(2) + Date.now().toString(36)
    } catch { setState('error') }
  }

  return (
    <div className="shop-field shop-addr">
      <span>Delivery address</span>
      <input required value={q} onChange={e => type(e.target.value)} placeholder="Start typing your street, condo or area…" autoComplete="off" />
      {list.length > 0 && (
        <ul className="shop-sugg">
          {list.map(s => <li key={s.id}><button type="button" onClick={() => choose(s)}><b>{s.main}</b><small>{s.secondary}</small></button></li>)}
        </ul>
      )}
      {state === 'busy' && <small>Working out the delivery fee…</small>}
      {state === 'far' && <small className="bad">Sorry — that’s {farKm.toFixed(1)} km away. We deliver up to {maxKm} km for now.</small>}
      {state === 'error' && <small className="bad">Couldn’t look that up — try a nearby street or landmark.</small>}
      {value && <small className="good">🚚 {value.km.toFixed(1)} km away · delivery {rm(value.fee)}</small>}
    </div>
  )
}

function PromoBox({ applied, onApply }: { applied: { code: string; pct: number } | null; onApply: (p: { code: string; pct: number } | null) => void }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  if (applied) return (
    <div className="shop-promo ok">🎉 <b>{applied.code}</b> applied — extra {applied.pct}% off
      <button type="button" onClick={() => onApply(null)}>Remove</button></div>
  )
  return (
    <div className="shop-field">
      <span>Promo code <i>(optional)</i></span>
      <div className="shop-promo">
        <input value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setErr('') }} placeholder="Have a code?" autoCapitalize="characters" />
        <button type="button" disabled={!code.trim() || busy} onClick={async () => {
          setBusy(true)
          try {
            const d = await (await fetch(`/api/shop/promo?code=${encodeURIComponent(code.trim())}`, { cache: 'no-store' })).json()
            if (d.ok) onApply({ code: d.code, pct: d.pct }); else setErr(d.error || 'That code isn’t valid.')
          } catch { setErr('Couldn’t check the code — try again.') } finally { setBusy(false) }
        }}>Apply</button>
      </div>
      {err && <small className="bad">{err}</small>}
    </div>
  )
}

// When to deliver: ASAP (within 3 days) or one of the next 14 days. Full days are
// crossed out with a sleepy durian sticker and can't be picked.
function DatePicker({ today, full, left, need, value, onPick }: { today: string; full: string[]; left: Record<string, Record<string, number>>; need: Record<string, number>; value: string; onPick: (d: string) => void }) {
  const days = deliveryWindow(today)
  const noRoom = (d: string) => full.includes(d) || !fits(need, left[d])
  const asapOk = days.slice(0, ASAP_SEARCH_DAYS).some(d => !noRoom(d))
  const waiting = beforeSeason(today)
  const from = dayLabel(firstDay(today))
  return (
    <fieldset className="shop-field shop-dates">
      <legend>When would you like your durian?</legend>
      <p className="shop-dates-note">
        🌳 We’re a small private orchard, so what’s ready changes every day — a little like luck!
        {waiting && <>{' '}<b>Deliveries start {from}.</b> </>}
        Pick <b>ASAP</b> and you’ll get your durian within {waiting ? `${ASAP_DAYS} days from ${from}` : `the next ${ASAP_DAYS} days`} (if we can’t make it in {ASAP_DAYS} days, we’ll tell you).
        Don’t worry — it’s always harvested fresh that day.
      </p>
      <button type="button" className={`shop-asap${value === ASAP ? ' on' : ''}`} aria-pressed={value === ASAP} disabled={!asapOk} onClick={() => onPick(ASAP)}>
        <span>{ASAP_LABEL}</span><small>{waiting ? `within ${ASAP_DAYS} days from ${from}` : `within ${ASAP_DAYS} days`}</small>
      </button>
      <div className="shop-days">
        {days.map(d => {
          const isFull = full.includes(d)
          const tooMany = !isFull && !fits(need, left[d])
          const [wd, dd, mm] = dayLabel(d).split(' ')
          return (
            <button key={d} type="button" className={`shop-day${value === d ? ' on' : ''}${isFull ? ' full' : ''}`} disabled={isFull || tooMany} aria-pressed={value === d}
              aria-label={`${dayLabel(d)}${isFull ? ' — sold out' : tooMany ? ' — no room for your basket' : ''}`} onClick={() => onPick(d)}>
              <small>{wd}</small><b>{dd}</b><small>{mm}</small>
              {isFull && <DurianSticker />}
            </button>
          )
        })}
      </div>
      {full.some(d => days.includes(d)) && <small className="shop-dates-key"><DurianSticker inline /> = sold out for that day</small>}
      {days.some(d => !full.includes(d) && !fits(need, left[d])) &&
        <small className="shop-dates-key">Faded days are sold out for what’s in your basket — pick another day, or ASAP.</small>}
    </fieldset>
  )
}

// A cute little durian with sleepy eyes — the "sold out" sticker.
function DurianSticker({ inline }: { inline?: boolean }) {
  const spikes = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2, r1 = 15, r2 = 21, w = 0.2
    const p = (r: number, t: number) => `${(24 + r * Math.cos(t)).toFixed(1)},${(25 + r * Math.sin(t)).toFixed(1)}`
    return `M${p(r1, a - w)} L${p(r2, a)} L${p(r1, a + w)} Z`
  }).join(' ')
  return (
    <svg className={inline ? 'durian-sticker inline' : 'durian-sticker'} viewBox="0 0 48 52" aria-hidden="true">
      <path d={spikes} fill="#5c8f2a" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" paintOrder="stroke" />
      <ellipse cx="24" cy="25" rx="16.5" ry="16" fill="#8bc34a" stroke="#fff" strokeWidth="2" />
      <path d="M24 9.5 q1 -5 4 -6" stroke="#6b4b2a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M15.5 24 q2.5 2.5 5 0 M27.5 24 q2.5 2.5 5 0" stroke="#33401f" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <ellipse cx="14.5" cy="29" rx="2.6" ry="1.6" fill="#f48fb1" opacity=".8" />
      <ellipse cx="33.5" cy="29" rx="2.6" ry="1.6" fill="#f48fb1" opacity=".8" />
      <path d="M21.5 31 q2.5 -2 5 0" stroke="#33401f" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {!inline && <g><rect x="3" y="40" width="42" height="11" rx="5.5" fill="#e53935" stroke="#fff" strokeWidth="1.5" />
        <text x="24" y="48.3" textAnchor="middle" fontSize="7.2" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif" letterSpacing=".4">SOLD OUT</text></g>}
    </svg>
  )
}

// Swipeable product photos: swipe the thumbnail, dots show where you are; tap to open full screen.
function Photos({ srcs, name, emoji }: { srcs: string[]; name: string; emoji: string }) {
  const [at, setAt] = useState(0)
  const [big, setBig] = useState<number | null>(null)
  const strip = useRef<HTMLDivElement>(null)
  const bigStrip = useRef<HTMLDivElement>(null)
  const onScroll = (el: HTMLDivElement | null, set: (i: number) => void) => {
    if (el) set(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))
  }
  const go = (el: HTMLDivElement | null, i: number) => el?.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
  useEffect(() => {
    if (big === null) return
    const el = bigStrip.current
    if (el) el.scrollLeft = big * el.clientWidth
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(null) }
    window.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = '' }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [big === null])
  if (!srcs.length) return <span>{emoji}</span>
  return (
    <>
      <div className="shop-photos" ref={strip} onScroll={() => onScroll(strip.current, setAt)}>
        {srcs.map((s, i) => (
          <button key={s} type="button" className="shop-photo" onClick={() => setBig(i)} aria-label={`View ${name} photo ${i + 1} of ${srcs.length}`}>
            <img src={s} alt={`${name} ${i + 1}`} loading={i ? 'lazy' : 'eager'} draggable={false} />
          </button>
        ))}
      </div>
      {srcs.length > 1 && (
        <div className="shop-dots" aria-hidden>
          {srcs.map((s, i) => <i key={s} className={i === at ? 'on' : ''} onClick={() => go(strip.current, i)} />)}
        </div>
      )}
      {big !== null && createPortal(
        <div className="shop-lightbox" role="dialog" aria-label={`${name} photos`} onClick={() => setBig(null)}>
          <div className="shop-lb-strip" ref={bigStrip} onScroll={() => onScroll(bigStrip.current, setBig)} onClick={e => e.stopPropagation()}>
            {srcs.map((s, i) => <div key={s} className="shop-lb-slide"><img src={s} alt={`${name} ${i + 1}`} draggable={false} /></div>)}
          </div>
          {srcs.length > 1 && <>
            <button type="button" className="shop-lb-nav prev" aria-label="Previous photo" disabled={big === 0} onClick={e => { e.stopPropagation(); go(bigStrip.current, big - 1) }}>‹</button>
            <button type="button" className="shop-lb-nav next" aria-label="Next photo" disabled={big === srcs.length - 1} onClick={e => { e.stopPropagation(); go(bigStrip.current, big + 1) }}>›</button>
            <div className="shop-lb-count">{big + 1} / {srcs.length}</div>
          </>}
          <button type="button" className="shop-lb-close" aria-label="Close photos" onClick={() => setBig(null)}>✕</button>
        </div>,
        document.body,
      )}
    </>
  )
}

// One quiet line ("Delivery from RM 10 · FREE delivery above RM 200 · See fees"); tapping
// "See fees" opens the full table in a pop-up, like a size guide.
function DeliveryNote({ d }: { d: { bands: DeliveryBand[]; offers: DeliveryOffer[] } }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!show) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setShow(false) }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [show])
  const bands = [...d.bands].sort((a, b) => a.upto - b.upto)
  const offers = [...d.offers].sort((a, b) => a.over - b.over)
  const firstFree = offers.find(o => o.fees.some(f => f === 0))
  const cell = (n: number) => (n === 0 ? <b className="free">FREE</b> : rm(n))
  const rows = [
    { label: 'Normal', fees: bands.map(b => b.fee) },
    ...offers.map(o => ({ label: `Above ${rm(o.over)}`, fees: bands.map((b, i) => (typeof o.fees[i] === 'number' ? o.fees[i] : b.fee)) })),
  ]
  return (
    <>
      <p className="shop-deliv-note">
        🚚 Delivery from {rm(Math.min(...bands.map(b => b.fee)))}
        {firstFree ? <> · <b>FREE delivery</b> above {rm(firstFree.over)}</> : null}
        {' · '}<button type="button" className="shop-deliv-link" onClick={() => setShow(true)}>See fees</button>
      </p>
      {show && createPortal(
        <div className="shop-modal" role="dialog" aria-modal="true" aria-label="Delivery fees" onClick={() => setShow(false)}>
          <div className="shop-modal-card" onClick={e => e.stopPropagation()}>
            <button type="button" className="shop-modal-x" aria-label="Close" onClick={() => setShow(false)}>×</button>
            <h3>🚚 Delivery fees</h3>
            <p className="shop-modal-sub">By driving distance from AEON Cheras Selatan, up to {bands[bands.length - 1].upto} km. Order total is after discounts.</p>
            <table className="shop-deliv-table">
              <thead><tr><th>Order total</th>{bands.map((b, i) => <th key={b.upto}>{i === 0 ? '0' : bands[i - 1].upto}–{b.upto} km</th>)}</tr></thead>
              <tbody>{rows.map(r => <tr key={r.label}><th>{r.label}</th>{r.fees.map((f, i) => <td key={i}>{cell(f)}</td>)}</tr>)}</tbody>
            </table>
            <p className="shop-modal-sub">Your exact fee shows once you pick your address.</p>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
