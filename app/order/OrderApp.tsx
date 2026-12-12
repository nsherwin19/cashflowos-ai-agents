'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { priceOrder, pricingRows, type DiscountTier, type Pricing } from '@/lib/shop-pricing'

// The public order page: 1) pick fruit  2) your details  3) pay by QR + upload receipt.
// Stock refreshes every few seconds, so sold-out items lock out live.

export type ShopItem = {
  id: string; name: string; description: string; image: string | null; emoji: string; unit: string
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

export default function OrderApp({ items: initial, open: initialOpen, announcement, slots, hasQr, payee, tiers, hasPromo, maps, maxKm }: {
  items: ShopItem[]; open: boolean; announcement: string; slots: string[]; hasQr: boolean; payee: string
  tiers: DiscountTier[]; hasPromo: boolean; maps: boolean; maxKm: number
}) {
  const [items, setItems] = useState(initial)
  const [open, setOpen] = useState(initialOpen)
  const [cart, setCart] = useState<Line[]>([])
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [pick, setPick] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ name: '', phone: '', unit: '', address: '', delivery: slots[0] || '', note: '' })
  const [promo, setPromo] = useState<{ code: string; pct: number } | null>(null)
  const [place, setPlace] = useState<{ text: string; km: number; fee: number; quote: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [placed, setPlaced] = useState<Placed | null>(null)
  const top = useRef<HTMLDivElement>(null)

  // Came back after placing an order? Go straight to the payment step.
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(SAVED) || 'null')
      if (s?.code && Date.now() - s.at < 3 * 86400_000) {
        // Only resume if the order still exists and is still waiting for payment.
        fetch(`/api/shop/order?code=${encodeURIComponent(s.code)}&t=${encodeURIComponent(s.token)}`, { cache: 'no-store' })
          .then(r => r.json()).then(d => {
            if (d.ok && d.status === 'awaiting_payment') { setPlaced(s); setStep(3) }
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
        setOpen(d.open)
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
    { fee: maps ? place?.fee ?? null : null, km: maps ? place?.km ?? null : null })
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

  const go = (s: 1 | 2 | 3) => { setStep(s); setErr(''); top.current?.scrollIntoView({ behavior: 'smooth' }) }

  async function placeOrder(e: React.FormEvent) {
    e.preventDefault()
    if (maps && !place) { setErr('Please pick your address from the suggestions so we can work out delivery.'); return }
    setBusy(true); setErr('')
    try {
      const r = await fetch('/api/shop/order', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, address: maps ? [form.unit.trim(), place?.text].filter(Boolean).join(', ') : form.address, promo: promo?.code ?? '', quote: place?.quote ?? '', phone: '+60' + form.phone.replace(/\D/g, '').replace(/^60/, '').replace(/^0/, ''), cart: cart.map(l => ({ id: l.id, variant: l.variant, qty: l.qty })) }),
      })
      const d = await r.json()
      if (!d.ok) {
        setErr(d.error === 'sold_out' ? `Sorry — ${d.product || 'an item'} just sold out. Please update your basket.`
          : d.error === 'closed' ? 'Orders are closed right now — please check back soon!' : d.error || 'Something went wrong.')
        if (d.error === 'sold_out') go(1)
        return
      }
      const p: Pricing = d.pricing
      const saved = { code: d.code, token: d.token, total: d.total, lines: lines.map(l => ({ label: l.label, qty: l.qty, total: l.total })), extras: p ? pricingRows(p) : [], feeToConfirm: p ? p.delivery_fee === null : false, at: Date.now() }
      localStorage.setItem(SAVED, JSON.stringify(saved))
      setPlaced(saved); setCart([]); go(3)
    } catch { setErr('Couldn’t reach us — check your connection and try again.') }
    finally { setBusy(false) }
  }

  return (
    <div className="shop" ref={top}>
      <div className="shop-card">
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
            {tiers.length ? <div className="shop-tiers">🎁 Order discounts: {[...tiers].sort((a, b) => a.over - b.over).map(t => `${t.pct}% off above ${rm(t.over)}`).join(' · ')}</div> : null}

            <div className="shop-list">
              {items.map(it => {
                const variant = it.variants?.length ? (pick[it.id] ?? it.variants[0].key) : null
                const q = qtyOf(it.id, variant)
                const disabled = it.soldOut || !open
                return (
                  <article key={it.id} className={`shop-item${it.soldOut ? ' sold' : ''}`}>
                    <div className="shop-img">
                      {it.image ? <img src={it.image} alt={it.name} loading="lazy" /> : <span>{it.emoji}</span>}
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
            {slots.length ? (
              <label className="shop-field"><span>Preferred delivery</span>
                <select className="shop-select" value={form.delivery} onChange={e => setForm({ ...form, delivery: e.target.value })}>
                  {slots.map(s => <option key={s}>{s}</option>)}
                </select>
                <small>Organic harvest, limited quantities — we’ll let you know the next available date.</small></label>
            ) : null}
            <label className="shop-field"><span>Anything else? <i>(optional)</i></span>
              <input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="e.g. specific date request" /></label>
            {hasPromo && <PromoBox applied={promo} onApply={setPromo} />}
            {err && <div className="shop-err">{err}</div>}
            <button className="shop-btn wide" disabled={busy || (maps && !place)}>{busy ? 'Placing your order…' : `Continue to payment · ${rm(total)} →`}</button>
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
