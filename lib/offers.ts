import 'server-only'
import { supabase } from './supabase'
import { waLink } from './shop'
import { rm } from './records'
import { myToday } from './shop-dates'

// ============================================================
// Refund-or-voucher offers to past customers (e.g. after a price cut).
//   offered → refunded   the owner has paid the refund: it goes into Cash Out
//   offered → voucher    money off the next order → used
// Nothing here pays anyone: the owner makes the transfer, this keeps the record.
// ============================================================

export type OfferStatus = 'offered' | 'refunded' | 'voucher' | 'used'
export type OfferStep = 'refund' | 'voucher' | 'use' | 'undo'
export type Offer = {
  id: number; orderId: number; code: string; name: string; phone: string; reason: string
  refund: number; voucher: number; status: OfferStatus; when: string | null; remind: string | null
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short' })
const remindText = (name: string, refund: number, voucher: number) =>
  `Hi ${name.trim()}! 💛🍈\n\nJust checking in on our little thank-you for your last order. Which would you prefer?\n\n1️⃣ ${rm(refund)} refund now\n2️⃣ ${rm(voucher)} off your next order\n\nJust reply 1 or 2. 🥰\n\nThe Yuán Family 💙`

export async function listOffers(): Promise<Offer[]> {
  const { data, error } = await supabase.from('shop_offers').select('*, shop_orders(code,name,phone)').order('id')
  if (error) { console.error('[OFFERS]', error.message); return [] }
  return (data ?? []).map((o: any) => {
    const s = o.shop_orders, refund = Number(o.refund), voucher = Number(o.voucher), at = o.used_at || o.decided_at
    return {
      id: o.id, orderId: o.order_id, code: s.code, name: s.name || s.code, phone: s.phone || '', reason: o.reason, refund, voucher, status: o.status,
      when: at ? day(at) : null, remind: s.phone && o.status === 'offered' ? waLink(s.phone, remindText(s.name, refund, voucher)) : null,
    }
  })
}

const STEPS: Record<Exclude<OfferStep, 'undo'>, { from: OfferStatus; to: OfferStatus }> = {
  refund: { from: 'offered', to: 'refunded' }, voucher: { from: 'offered', to: 'voucher' }, use: { from: 'voucher', to: 'used' },
}

// Each change only goes through from the expected status, so a double tap can't book a refund twice.
export async function stepOffer(id: number, step: OfferStep, by: string): Promise<{ ok: boolean; message?: string }> {
  const { data: o } = await supabase.from('shop_offers').select('*, shop_orders(code,name,items)').eq('id', id).maybeSingle()
  if (!o) return { ok: false, message: 'Could not find that offer.' }
  const from: OfferStatus = step === 'undo' ? o.status : STEPS[step].from
  if (step === 'undo' && from === 'offered') return { ok: false, message: 'Nothing to undo.' }
  const to: OfferStatus = step === 'undo' ? (from === 'used' ? 'voucher' : 'offered') : STEPS[step].to
  const now = new Date().toISOString()
  const { data: claimed } = await supabase.from('shop_offers').update({
    status: to, decided_at: to === 'offered' ? null : from === 'offered' ? now : o.decided_at, used_at: to === 'used' ? now : null,
  }).eq('id', id).eq('status', from).select('id').maybeSingle()
  if (!claimed) return { ok: false, message: 'Already updated. Refresh the page.' }

  const s = o.shop_orders as any
  if (to === 'refunded') {
    const { data: rec, error } = await supabase.from('records').insert({
      category: 'cash_out', status: 'paid', amount: Number(o.refund), due_date: myToday(),
      title: `Refund ${s.code} — ${s.name}`, notes: o.reason,
      meta: { type: 'refund', line: 'duryuan', source: 'shop', customer: s.name, order_code: s.code },
    }).select('id').single()
    if (error || !rec) {
      await supabase.from('shop_offers').update({ status: 'offered', decided_at: null }).eq('id', id)
      return { ok: false, message: 'Could not save the refund. Please try again.' }
    }
    await supabase.from('shop_offers').update({ cash_out_id: rec.id }).eq('id', id)
  }
  if (from === 'refunded' && o.cash_out_id) {
    await supabase.from('records').update({ status: 'archived' }).eq('id', o.cash_out_id)
    await supabase.from('shop_offers').update({ cash_out_id: null }).eq('id', id)
  }
  const what = step === 'undo' ? `undone (was ${from})` : step === 'refund' ? `${rm(Number(o.refund))} refund paid` : step === 'voucher' ? `chose the ${rm(Number(o.voucher))} voucher` : `${rm(Number(o.voucher))} voucher used`
  await supabase.from('activity_log').insert({ username: by, action: `offer.${step}`, summary: `${s.name} (${s.code}): ${what}`, detail: { offer: id, order: s.code } })
  return { ok: true }
}
