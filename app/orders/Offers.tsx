'use client'
// Refund-or-voucher offers: who chose what, and what is still open.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Offer, OfferStep } from '@/lib/offers'
import { updateOffer } from './actions'

const money = (n: number) => `RM${Number.isInteger(n) ? n : n.toFixed(2)}`

function OfferRow({ o }: { o: Offer }) {
  const [msg, setMsg] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  const btn = (label: string, step: OfferStep, ghost = false) => (
    <button type="button" className={`btn sm${ghost ? ' ghost' : ''}`} disabled={pending} aria-label={`${label}: ${o.name}`} onClick={() => start(async () => {
      const r = await updateOffer(o.id, step)
      setMsg(r.ok ? '' : r.message || 'Could not save.'); router.refresh()
    })}>{label}</button>
  )
  const label = o.status === 'offered' ? 'Waiting for reply' : o.status === 'refunded' ? `${money(o.refund)} refund paid` : o.status === 'voucher' ? `Has ${money(o.voucher)} voucher` : `${money(o.voucher)} voucher used`
  return (
    <li className="offer">
      <div><b>{o.name}</b><small>{o.code}{o.when ? ` · ${o.when}` : ''}</small></div>
      <span className={`ord-pill s-${o.status === 'offered' ? 'awaiting_payment' : 'paid'}`}>{label}</span>
      <div className="offer-do">
        {o.status === 'offered' && <>{btn(`${money(o.refund)} refund paid`, 'refund')}{btn(`Chose ${money(o.voucher)} voucher`, 'voucher', true)}
          {o.remind && <a className="btn sm ghost" href={o.remind} target="_blank" rel="noreferrer">💬 Remind</a>}</>}
        {o.status === 'voucher' && btn('Voucher used', 'use')}
        {o.status !== 'offered' && btn('↩ Undo', 'undo', true)}
        <span className="ord-msg" aria-live="polite">{msg}</span>
      </div>
    </li>
  )
}

export function Offers({ offers }: { offers: Offer[] }) {
  const n = (s: Offer['status']) => offers.filter(o => o.status === s)
  const paid = n('refunded').reduce((s, o) => s + o.refund, 0), held = n('voucher').reduce((s, o) => s + o.voucher, 0)
  return (
    <div className="panel offers">
      <p className="offer-sum"><b>{n('offered').length}</b> waiting for reply · <b>{money(paid)}</b> refunded · <b>{money(held)}</b> in unused vouchers</p>
      <ul>{offers.map(o => <OfferRow key={o.id} o={o} />)}</ul>
    </div>
  )
}
