'use client'
// The orders, one table per delivery date. Three ways to look at them: delivery
// route (trips of up to 1.5 hours), products (boxes and kg to prepare), sales value.
import { Fragment, useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { dayLabel } from '@/lib/shop-dates'
import type { RoutePlan, Trip } from '@/lib/delivery-plan'
import { addOrder, changeDate, loadTrips, markDelivered, undoDelivered } from './actions'
import { OrderActions } from './OrdersClient'

export type Row = {
  id: number; code: string; name: string; phone: string; address: string; date: string | null; deliveryNote: string
  voucher: number; note: string; status: string; handed: boolean; statusLabel: string; total: number; missing: string[]
  qty: Record<string, number>; lines: { text: string; rm: string }[]; extras: string[]
  ideas: { date: string; over: string }[]; ordered: string; ai: { ok: boolean; text: string } | null; receipt: string | null; wa: string | null; waPaid: string | null
}
export type Col = { id: string; name: string; short: string; kg: number | null; group: 'mixed' | 'blackthorn' | 'musangking' | null }
type View = 'route' | 'products' | 'sales'
const VIEWS: { key: View; label: string }[] = [
  { key: 'route', label: '🗺 Delivery route' }, { key: 'products', label: '🍈 Products' }, { key: 'sales', label: '💰 Sales value' },
]
const money = (n: number) => n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const isPaid = (r: Row) => r.status === 'paid' || r.status === 'delivered'
const sum = (rows: Row[], id: string, paid: boolean) => rows.filter(r => isPaid(r) === paid).reduce((s, r) => s + (r.qty[id] ?? 0), 0)
const kgText = (n: number) => `${Math.round(n * 10) / 10} kg`
const time = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`)

function Count({ paid, unpaid }: { paid: number; unpaid: number }) {
  if (!paid && !unpaid) return <span className="ob-nil">–</span>
  return <>{paid || (unpaid ? 0 : '')}{unpaid ? <small className="ob-un"> +{unpaid} unpaid</small> : null}</>
}

function kgOf(rows: Row[], cols: Col[], paid: boolean) {
  const g = { mixed: 0, blackthorn: 0, musangking: 0 }
  for (const c of cols) if (c.group && c.kg) g[c.group] += sum(rows, c.id, paid) * c.kg
  return g
}
function Fresh({ rows, cols }: { rows: Row[]; cols: Col[] }) {
  const p = kgOf(rows, cols, true), u = kgOf(rows, cols, false)
  const parts = ([['mixed', 'mixed durian'], ['blackthorn', 'Black Thorn'], ['musangking', 'Musang King']] as const)
    .filter(([k]) => p[k] || u[k]).map(([k, label]) => `${kgText(p[k])} ${label}${u[k] ? ` (+${kgText(u[k])} unpaid)` : ''}`)
  return parts.length ? <span className="ob-kg">🍈 {parts.join(' · ')}</span> : null
}

const lalamoveText = (plan: RoutePlan, t: Trip) =>
  `Pick-up: ${plan.anchor}\n\n` + t.stops.map((s, i) =>
    `Stop ${i + 1}: ${s.name}${s.phone ? `, ${s.phone}` : ''}\n${s.address}\n${s.boxes} (${s.code})${s.note ? `\nNote: ${s.note}` : ''}`).join('\n\n')

function CopyTrip({ plan, trip }: { plan: RoutePlan; trip: Trip }) {
  const [done, setDone] = useState('')
  return <button type="button" className="btn sm ghost" onClick={async () => {
    try { await navigator.clipboard.writeText(lalamoveText(plan, trip)); setDone('Copied ✓') } catch { setDone('Could not copy') }
    setTimeout(() => setDone(''), 2500)
  }}>{done || '📋 Copy for Lalamove'}</button>
}

type Moved = { text: string; wa: string | null; undo?: number }
function MoveDate({ r, today, onMoved }: { r: Row; today: string; onMoved: (m: Moved) => void }) {
  const [date, setDate] = useState(r.date && r.date >= today ? r.date : '')
  const [warn, setWarn] = useState('')
  const [msg, setMsg] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  const go = (force: boolean) => start(async () => {
    const x = await changeDate(r.id, date, force)
    setWarn(!x.ok && x.full ? x.message : ''); setMsg(!x.ok && !x.full ? x.message : '')
    if (x.ok) { onMoved({ text: `${r.name || r.code} moved to ${dayLabel(date)}.`, wa: x.wa }); router.refresh() }
  })
  return (
    <div className="ob-move">
      <label>Delivery date <input type="date" min={today} value={date} onChange={e => { setDate(e.target.value); setWarn(''); setMsg('') }} /></label>
      {date && date !== r.date && !warn && <button type="button" className="btn sm" disabled={pending} onClick={() => go(false)}>{pending ? 'Moving…' : `Move to ${dayLabel(date)}`}</button>}
      {warn && <span className="ob-warn">⚠️ {warn}. <button type="button" className="btn sm" disabled={pending} onClick={() => go(true)}>Move anyway</button></span>}
      <span className="ord-msg" aria-live="polite">{msg}</span>
    </div>
  )
}

// ✅ Delivered (completes the sale) and 🗓 Delay (pick another day), under every order with a date.
function Deliver({ r, today, onMoved }: { r: Row; today: string; onMoved: (m: Moved) => void }) {
  const [ask, setAsk] = useState<'delay' | 'money' | null>(null)
  const [msg, setMsg] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  const paid = r.status === 'paid', who = r.name || r.code
  const done = (pay?: 'paid' | 'later') => start(async () => {
    const x = await markDelivered(r.id, pay)
    if (!x.ok) { setMsg(x.message || 'Could not save.'); return }
    onMoved({ text: pay === 'later' ? `${who} is delivered. RM ${money(r.total)} still to be paid.` : `${who} is delivered. RM ${money(r.total)} sale completed.`, wa: null, undo: r.id }); router.refresh()
  })
  const flip = (a: 'delay' | 'money') => { setMsg(''); setAsk(ask === a ? null : a) }
  return (
    <>
      <div className="ob-do">
        <button type="button" className="btn sm" disabled={pending} aria-label={`Delivered: ${who}`} onClick={() => paid ? done() : flip('money')}>{pending ? 'Saving…' : '✅ Delivered'}</button>
        {r.date && <button type="button" className="btn sm ghost" disabled={pending} aria-expanded={ask === 'delay'} aria-label={`Delay: ${who}`} onClick={() => flip('delay')}>🗓 Delay</button>}
        <span className="ord-msg" aria-live="polite">{msg}</span>
      </div>
      {ask === 'money' && (r.total > 0 && r.lines.length > 0
        ? <div className="ob-warn">This order isn’t paid yet. Did you receive RM {money(r.total)}?
            <button type="button" className="btn sm" disabled={pending} onClick={() => done('paid')}>Yes, paid and delivered</button>
            <button type="button" className="btn sm ghost" disabled={pending} onClick={() => done('later')}>Delivered, not paid yet</button>
            <button type="button" className="btn sm ghost" onClick={() => setAsk(null)}>Close</button></div>
        : <div className="ob-warn">This order has no items or price yet. Tell Apple what they ordered first.</div>)}
      {ask === 'delay' && <>
        {r.ideas.length > 0 && <Ideas r={r} onMoved={onMoved} />}
        <div><MoveDate r={r} today={today} onMoved={onMoved} /></div>
      </>}
    </>
  )
}

// One tap gives the order a (new) date.
function Ideas({ r, onMoved }: { r: Row; onMoved: (m: Moved) => void }) {
  const [msg, setMsg] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  return (
    <div>
      <span>📅 {r.ideas[0].over ? 'Too big for one day’s limit. Closest:' : 'Days with room:'}</span>
      {r.ideas.map(d => (
        <button key={d.date} type="button" className="btn sm ghost" disabled={pending} onClick={() => start(async () => {
          const x = await changeDate(r.id, d.date, !!d.over)
          if (!x.ok) { setMsg(x.message); return }
          onMoved({ text: `${r.name || r.code} is now on ${dayLabel(d.date)}.`, wa: x.wa }); router.refresh()
        })}>{dayLabel(d.date)}{d.over ? <small> · {d.over}</small> : null}</button>
      ))}
      <span className="ord-msg" aria-live="polite">{msg}</span>
    </div>
  )
}

function Undo({ id, onDone }: { id: number; onDone: () => void }) {
  const [msg, setMsg] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  return <><button type="button" className="btn sm ghost" disabled={pending} onClick={() => start(async () => {
    const x = await undoDelivered(id)
    if (!x.ok) { setMsg(x.message || 'Could not undo.'); return }
    onDone(); router.refresh()
  })}>↩ Undo delivered</button><span className="ord-msg" aria-live="polite">{msg}</span></>
}

function AddOrder({ cols, today, onDone }: { cols: Col[]; today: string; onDone: (text: string) => void }) {
  const [msg, setMsg] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  return (
    <form className="ob-add" onSubmit={e => {
      e.preventDefault()
      const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) || '')
      start(async () => {
        const x = await addOrder({ name: v('name'), phone: v('phone'), address: v('address'), payment: v('payment'), date: v('date'), total: v('total'), items: cols.map(c => ({ product: c.id, qty: Number(v(`q_${c.id}`)) || 0 })) })
        if (!x.ok) { setMsg(x.message || 'Could not save.'); return }
        onDone(x.message || 'Saved.'); router.refresh()
      })
    }}>
      <label className="wide">Name<input name="name" required maxLength={80} /></label>
      {cols.map(c => <label key={c.id}>{c.short}<input name={`q_${c.id}`} type="number" min={0} max={500} inputMode="numeric" placeholder="0" /></label>)}
      <label className="wide">Address<input name="address" maxLength={300} placeholder="Can add later" /></label>
      <label>Phone<input name="phone" type="tel" placeholder="Can add later" /></label>
      <label>Payment<select name="payment" defaultValue=""><option value="">Not known yet</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option></select></label>
      <label>Delivery date<input name="date" type="date" min={today} /></label>
      <label>Total RM<input name="total" type="number" min={0} step="0.01" inputMode="decimal" placeholder="Menu price" /></label>
      <div className="wide"><button className="btn sm" disabled={pending}>{pending ? 'Saving…' : 'Save order'}</button> <span className="ord-msg" aria-live="polite">{msg}</span></div>
    </form>
  )
}

function Table({ rows, cols, view, today, plan, open, setOpen, onMoved }: {
  rows: Row[]; cols: Col[]; view: View; today: string; plan?: RoutePlan | null
  open: number | null; setOpen: (id: number | null) => void; onMoved: (m: Moved) => void
}) {
  const span = cols.length + 5
  const boxes = (r: Row) => cols.reduce((s, c) => s + (r.qty[c.id] ?? 0) * (c.kg ?? 0.01), 0)
  const line = (r: Row, stop?: number) => (
    <Fragment key={r.id}>
      <tr className={`ob-row${open === r.id ? ' on' : ''}`} onClick={() => setOpen(open === r.id ? null : r.id)}>
        <td className="ob-stop">{stop ?? ''}</td>
        <td className="ob-who">
          <button type="button" aria-expanded={open === r.id} onClick={e => { e.stopPropagation(); setOpen(open === r.id ? null : r.id) }}>{r.name || 'No name yet'}</button>
          {r.missing.length ? <small className="ob-miss">Incomplete</small> : null}
          {r.voucher ? <small className="ob-un">🎟 Has RM{r.voucher} voucher</small> : null}
        </td>
        <td className="ob-addr">{r.address || <span className="ob-miss">No address yet</span>}</td>
        {cols.map(c => <td key={c.id} className={`n${view === 'products' ? ' hl' : ''}`}>{r.qty[c.id] || <span className="ob-nil">–</span>}</td>)}
        <td className={`r${view === 'sales' ? ' hl' : ''}`}>{money(r.total)}</td>
        <td><span className={`ord-pill s-${r.status}`}>{r.statusLabel}</span></td>
      </tr>
      {r.status !== 'delivered' && (
        <tr className="ob-idea"><td colSpan={span}>{r.handed
          ? <div className="ob-do"><OrderActions id={r.id} status={r.status} canPay={r.total > 0 && r.lines.length > 0} handed /><Undo id={r.id} onDone={() => setOpen(null)} /></div>
          : <>{!r.date && r.ideas.length > 0 && <Ideas r={r} onMoved={onMoved} />}<Deliver r={r} today={today} onMoved={onMoved} /></>}</td></tr>
      )}
      {open === r.id && (
        <tr className="ob-detail"><td colSpan={span}>
          <div className="ord-body">
            <div>
              {r.missing.length ? <p className="ob-warn">❓ Still need: {r.missing.join(', ')}. Tell Apple, e.g. “{r.code} {r.missing[0] === 'address' ? 'address is 12 Jalan Bunga, Cheras' : r.missing[0].startsWith('payment') ? 'is paid' : r.missing[0] === 'delivery date' ? 'deliver Saturday' : '…'}”.</p> : null}
              <p className="ord-meta">📍 {r.address || '—'}</p>
              <p className="ord-meta">📱 {r.wa ? <a href={r.wa} target="_blank" rel="noreferrer">{r.phone} (WhatsApp)</a> : 'No phone number'}</p>
              <ul className="ord-items">{r.lines.map((l, i) => <li key={i}>{l.text} <span>{l.rm}</span></li>)}</ul>
              {r.extras.map(x => <p key={x} className="ord-meta">{x}</p>)}
              {r.deliveryNote && <p className="ord-meta">🚚 {r.deliveryNote}</p>}
              {r.note && <p className="ord-meta">📝 {r.note}</p>}
              <p className="ord-meta">Ordered {r.ordered} · {r.code}</p>
              {r.ai && <p className={`ord-ai ${r.ai.ok ? 'match' : 'review'}`}>🤖 {r.ai.text}</p>}
              {r.waPaid && <a className="btn sm ord-wa" href={r.waPaid} target="_blank" rel="noreferrer">💬 Send “it’s paid” on WhatsApp</a>}
            </div>
            {r.receipt ? <a className="ord-receipt" href={r.receipt} target="_blank" rel="noreferrer"><img src={r.receipt} alt={`Receipt for ${r.code}`} /><span>Open receipt</span></a> : null}
          </div>
          {r.status !== 'delivered' && !r.handed && !r.date && <MoveDate r={r} today={today} onMoved={onMoved} />}
          {!r.handed && <OrderActions id={r.id} status={r.status} canPay={r.total > 0 && r.lines.length > 0} deliver={false} />}
          {r.status === 'delivered' && <Undo id={r.id} onDone={() => setOpen(null)} />}
        </td></tr>
      )}
    </Fragment>
  )

  let body: React.ReactNode
  if (view === 'route' && plan) {
    const by = new Map(rows.map(r => [r.id, r])), used = new Set<number>()
    body = <>
      {plan.trips.map((t, k) => (
        <Fragment key={k}>
          <tr className="ob-trip"><td colSpan={span}><div>
            <b>{plan.trips.length > 1 ? `Trip ${k + 1} of ${plan.trips.length}` : 'One trip'}</b>
            {t.minutes !== null ? <span>about {time(t.minutes)} · {t.km} km</span> : <span>Couldn’t work out drive times, so this isn’t in driving order</span>}
            {t.over ? <span className="ob-warn">⚠️ Over 1.5 hours on its own</span> : null}
            {t.link ? <a className="btn sm ghost" href={t.link} target="_blank" rel="noreferrer">🗺 Google Maps</a> : null}
            <CopyTrip plan={plan} trip={t} />
          </div></td></tr>
          {t.stops.map((s, i) => { const r = by.get(s.id); if (!r) return null; used.add(s.id); return line(r, i + 1) })}
        </Fragment>
      ))}
      {rows.filter(r => !used.has(r.id)).map(r => line(r))}
    </>
  } else {
    body = [...rows].sort((a, b) => view === 'sales' ? b.total - a.total : view === 'products' ? boxes(b) - boxes(a) : a.id - b.id).map(r => line(r))
  }
  const paidT = rows.filter(isPaid).reduce((s, r) => s + r.total, 0), unT = rows.filter(r => !isPaid(r)).reduce((s, r) => s + r.total, 0)
  return (
    <div className="ob-scroll"><table className="ob-table">
      <thead><tr><th className="ob-stop"></th><th>Customer</th><th className="ob-addr">Address</th>
        {cols.map(c => <th key={c.id} className="n">{c.short}</th>)}<th className="r">RM</th><th>Payment</th></tr></thead>
      <tbody>{body}</tbody>
      <tfoot><tr><td className="ob-stop"></td><td>Total</td><td className="ob-addr"></td>
        {cols.map(c => <td key={c.id} className="n"><Count paid={sum(rows, c.id, true)} unpaid={sum(rows, c.id, false)} /></td>)}
        <td className="r">{money(paidT)}{unT ? <small className="ob-un">+{money(unT)} unpaid</small> : null}</td><td></td></tr></tfoot>
    </table></div>
  )
}

export function OrdersBoard({ rows, cols, today, startPlans = {} }: { rows: Row[]; cols: Col[]; today: string; startPlans?: Record<string, RoutePlan | null> }) {
  const [view, setView] = useState<View>('route')
  const [only, setOnly] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [moved, setMoved] = useState<Moved | null>(null)
  const [plans, setPlans] = useState<Record<string, RoutePlan | null>>(startPlans)
  const [planning, setPlanning] = useState(false)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState('')

  const live = rows.filter(r => r.status !== 'delivered' && !r.handed)
  const owing = rows.filter(r => r.handed)
  const late = live.filter(r => r.date && r.date < today)
  const undated = live.filter(r => !r.date)
  const next = live.filter(r => r.date && r.date >= today)
  const dates = [...new Set(next.map(r => r.date!))].sort()
  const done = rows.filter(r => r.status === 'delivered')
  const doneDates = [...new Set(done.map(r => r.date ?? ''))].sort().reverse()

  // Trips are worked out only when you look at them, and again when a day changes.
  const sig = next.map(r => `${r.id}|${r.date}|${r.address}|${r.status}|${r.name}|${r.lines.map(l => l.text)}`).join('~')
  useEffect(() => {
    if (view !== 'route' || !dates.length) return
    let gone = false
    setPlanning(true)
    loadTrips(dates).then(p => { if (!gone && Object.keys(p).length) setPlans(p) }).catch(() => {}).finally(() => { if (!gone) setPlanning(false) })
    return () => { gone = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, sig])

  const shown = (rs: Row[]) => view === 'products' && only ? rs.filter(r => r.qty[only]) : rs
  const table = (rs: Row[], date?: string) => (
    <Table rows={shown(rs)} cols={cols} view={view} today={today} plan={date ? plans[date] : null} open={open} setOpen={setOpen} onMoved={m => { setMoved(m); setOpen(null) }} />
  )
  const section = (title: string, rs: Row[], date?: string, tone = '') => shown(rs).length ? (
    <section key={title} className={`ob-day ${tone}`}>
      <header><h3>{title}</h3><span>{shown(rs).length} order{shown(rs).length === 1 ? '' : 's'}</span>{!tone.includes('owing') && <Fresh rows={shown(rs)} cols={cols} />}
        {date && <a className="btn sm ghost ob-print" href={`/orders/labels?date=${date}`} target="_blank" rel="noreferrer">🏷️ Print labels</a>}
        {date && view === 'route' && planning && !plans[date] ? <span className="ob-un">Planning the route…</span> : null}</header>
      {table(rs, date)}
    </section>
  ) : null

  return (
    <>
      <div className="ord-filters" role="group" aria-label="View orders by">
        {VIEWS.map(v => <button key={v.key} type="button" aria-pressed={view === v.key} className={view === v.key ? 'on' : ''} onClick={() => setView(v.key)}>{v.label}</button>)}
      </div>
      {view === 'products' && (
        <div className="ord-filters small" role="group" aria-label="Show one product">
          <button type="button" aria-pressed={!only} className={!only ? 'on' : ''} onClick={() => setOnly(null)}>All products</button>
          {cols.map(c => <button key={c.id} type="button" aria-pressed={only === c.id} className={only === c.id ? 'on' : ''} onClick={() => setOnly(c.id)}>{c.name}</button>)}
        </div>
      )}
      <div aria-live="polite">{moved && (
        <p className="ob-moved">{moved.undo ? '✅' : '🚚'} {moved.text} {moved.undo ? <Undo id={moved.undo} onDone={() => setMoved(null)} /> : moved.wa ? <a className="btn sm ord-wa" href={moved.wa} target="_blank" rel="noreferrer">💬 Send new date on WhatsApp</a> : 'There’s no phone number, so please tell them yourself.'}
          <button type="button" className="btn sm ghost" onClick={() => setMoved(null)}>Close</button></p>
      )}</div>

      {view === 'products' && dates.length > 0 && (
        <section className="ob-day"><header><h3>What to prepare</h3><span>all coming days</span></header>
          <div className="ob-scroll"><table className="ob-table prep"><thead><tr><th>Day</th>{cols.map(c => <th key={c.id} className="n">{c.short}</th>)}<th>Fresh durian</th></tr></thead>
            <tbody>{dates.map(d => { const rs = next.filter(r => r.date === d); return (
              <tr key={d}><td>{dayLabel(d)}</td>{cols.map(c => <td key={c.id} className="n"><Count paid={sum(rs, c.id, true)} unpaid={sum(rs, c.id, false)} /></td>)}<td><Fresh rows={rs} cols={cols} /></td></tr>) })}</tbody>
            <tfoot><tr><td>Total</td>{cols.map(c => <td key={c.id} className="n"><Count paid={sum(next, c.id, true)} unpaid={sum(next, c.id, false)} /></td>)}<td><Fresh rows={next} cols={cols} /></td></tr></tfoot>
          </table></div></section>
      )}

      {section('Delivered, not paid yet', owing, undefined, 'late owing')}
      {section('Not marked delivered', late, undefined, 'late')}
      <section className="ob-day pend">
        <header><h3>Pending</h3><span>{shown(undated).length ? `${shown(undated).length} order${shown(undated).length === 1 ? '' : 's'} without a delivery date` : 'Every order has a delivery date'}</span>
          <Fresh rows={shown(undated)} cols={cols} />
          <button type="button" className="btn sm" aria-expanded={adding} onClick={() => { setAdding(!adding); setAdded('') }}>{adding ? 'Close' : '+ Add order'}</button></header>
        {added && <p className="ob-added" aria-live="polite">✓ {added}</p>}
        {adding && <AddOrder cols={cols} today={today} onDone={t => { setAdding(false); setAdded(t) }} />}
        {shown(undated).length ? table(undated) : null}
      </section>
      {dates.map(d => section(`${dayLabel(d)}${d === today ? ' · today' : ''}`, next.filter(r => r.date === d), d))}
      {!live.length && <div className="panel ob-empty"><p className="cap">No open orders. Share your shop link, or tell Apple about a manual order. 🍈</p></div>}

      {done.length > 0 && (
        <details className="ob-done"><summary>✅ Sales completed · {done.length} order{done.length === 1 ? '' : 's'} · RM {money(done.reduce((s, r) => s + r.total, 0))}</summary>
          {doneDates.map(d => section(d ? dayLabel(d) : 'No date', done.filter(r => (r.date ?? '') === d)))}
        </details>
      )}
    </>
  )
}
