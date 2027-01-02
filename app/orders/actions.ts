'use server'

// Orders tab actions. Everyone with the Orders tab may use these; each one is
// recorded in Admin → history.
import { cleanFull, dayLabel, isIsoDate, myToday } from '@/lib/shop-dates'
import { routeFor, type RoutePlan } from '@/lib/delivery-plan'
import { moveOrder, saveManualOrder } from '@/lib/manual-orders'
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { requireUser, logActivity } from '@/lib/users'
import { bookPaid, getSettings, notifyOwner, rejectOrder, setSetting, updateProduct } from '@/lib/shop'
import { orderDate } from '@/lib/order-info'
import { reopenNote } from '@/lib/shop-capacity'
import { markNotified } from '@/lib/shop-notify'
import { stepOffer, type OfferStep } from '@/lib/offers'

// Trips for the days on screen (saved per day, so Google is only asked when a day changes).
export async function loadTrips(dates: string[]): Promise<Record<string, RoutePlan | null>> {
  const me = await guard(); if (!me) return {}
  const list = [...new Set(dates.filter(isIsoDate))].slice(0, 31)
  return Object.fromEntries(await Promise.all(list.map(async d => [d, await routeFor(d).catch(() => null)])))
}

export async function changeDate(orderId: number, date: string, force: boolean): Promise<{ ok: true; wa: string | null } | { ok: false; full: boolean; message: string }> {
  const me = await guard(); if (!me) return { ok: false, full: false, message: 'Please log in again.' }
  const r = await moveOrder(orderId, date, me.username, force)
  if (!r.ok) return { ok: false, full: r.reason === 'full', message: r.message }
  revalidatePath('/orders')
  return { ok: true, wa: r.wa }
}

// The "Add order" form. Anything left empty can be filled in later.
export async function addOrder(f: { name: string; phone: string; address: string; items: { product: string; qty: number }[]; payment: string; date: string; total: string }): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  if (!f.name.trim() || !f.items.some(i => i.qty > 0)) return { ok: false, message: 'Please fill in a name and at least one box.' }
  const r = await saveManualOrder({
    customer: f.name, phone: f.phone, address: f.address, items: f.items.filter(i => i.qty > 0), payment: f.payment || undefined,
    delivery_date: f.date || undefined, total: Number(f.total) || undefined, new_order: true,
  }, me.username)
  if (!r.ok) return { ok: false, message: r.reply.replace(/<[^>]+>/g, '') }
  revalidatePath('/orders')
  return { ok: true, message: `Saved ${f.name.trim()}’s order.${f.payment === 'paid' ? ' Tap ✅ in Telegram once you see the money.' : ''}` }
}

type Res = { ok: boolean; message?: string }
const guard = async () => { try { return await requireUser('orders') } catch { return null } }

export async function markPaid(orderId: number): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  const done = await bookPaid(orderId, me.username)
  if (!done) return { ok: false, message: 'Already handled.' }
  await logActivity(me, 'shop.paid', `Marked order #${orderId} paid`, { order_id: orderId })
  revalidatePath('/orders')
  return { ok: true }
}

export async function markNotReceived(orderId: number): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  const o = await rejectOrder(orderId, me.username)
  if (!o) return { ok: false, message: 'Already handled.' }
  await logActivity(me, 'shop.rejected', `Order ${o.code}: payment not received`, { order_id: orderId })
  revalidatePath('/orders')
  return { ok: true }
}

// Delivered = the sale is completed. The money must be in: a paid order already sits in
// Cash In; for an unpaid one the person says whether the money came ('paid' books it now) or is still
// owed ('later': it leaves the delivery lists and waits under “Delivered, not paid yet”).
export async function markDelivered(orderId: number, money?: 'paid' | 'later'): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  const now = new Date().toISOString()
  const { data: cur } = await supabase.from('shop_orders').select('delivery').eq('id', orderId).maybeSingle()
  // No delivery date was ever set → it was delivered today.
  const when = { delivered_at: now, ...(orderDate(cur?.delivery) ? {} : { delivery: `${myToday()} (${dayLabel(myToday())})` }) }
  if (money === 'later') {
    const { data } = await supabase.from('shop_orders').update(when).eq('id', orderId).in('status', ['awaiting_payment', 'checking', 'needs_review']).is('delivered_at', null).select('code').maybeSingle()
    if (!data) return { ok: false, message: 'That order has changed. Please refresh the page.' }
    await logActivity(me, 'shop.delivered', `Order ${data.code} delivered, not paid yet`, { order_id: orderId })
    revalidatePath('/orders')
    return { ok: true }
  }
  if (money === 'paid' && await bookPaid(orderId, me.username)) await logActivity(me, 'shop.paid', `Marked order #${orderId} paid`, { order_id: orderId })
  const { data } = await supabase.from('shop_orders').update({ status: 'delivered', ...when }).eq('id', orderId).eq('status', 'paid').select('code').maybeSingle()
  if (!data) return { ok: false, message: 'Only paid orders can be marked delivered.' }
  await logActivity(me, 'shop.delivered', `Order ${data.code} delivered`, { order_id: orderId })
  revalidatePath('/orders')
  return { ok: true }
}

// A wrong tap on Delivered: back to the orders still to deliver.
export async function undoDelivered(orderId: number): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  let { data } = await supabase.from('shop_orders').update({ status: 'paid', delivered_at: null }).eq('id', orderId).eq('status', 'delivered').select('code').maybeSingle()
  if (!data) ({ data } = await supabase.from('shop_orders').update({ delivered_at: null }).eq('id', orderId).in('status', ['awaiting_payment', 'checking', 'needs_review']).not('delivered_at', 'is', null).select('code').maybeSingle())
  if (!data) return { ok: false, message: 'That order is not marked delivered.' }
  await logActivity(me, 'shop.undelivered', `Order ${data.code}: delivered undone`, { order_id: orderId })
  revalidatePath('/orders')
  return { ok: true }
}

// Refund-or-voucher tracker. A paid refund also goes into Cash Out.
export async function updateOffer(id: number, step: OfferStep): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  if (!['refund', 'voucher', 'use', 'undo'].includes(step)) return { ok: false, message: 'Unknown step.' }
  const r = await stepOffer(id, step, me.username)
  revalidatePath('/orders')
  return r
}

export async function cancelOrder(orderId: number): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  const { data: o } = await supabase.from('shop_orders').select('code,status,cash_in_id,delivery,items,delivered_at').eq('id', orderId).maybeSingle()
  if (o?.delivered_at && o.status !== 'delivered') return { ok: false, message: 'This order is already delivered. Undo the delivery first if that was a mistake.' }
  if (!o || ['cancelled', 'rejected', 'delivered'].includes(o.status)) return { ok: false, message: 'Already closed.' }
  if (o.cash_in_id) await supabase.from('records').update({ status: 'archived' }).eq('id', o.cash_in_id)
  await supabase.rpc('shop_release_order', { p_id: orderId, p_status: 'cancelled' })
  const note = await reopenNote(o.delivery, Array.isArray(o.items) ? o.items : [], await getSettings())
  if (note) notifyOwner(note).catch(() => {})
  await logActivity(me, 'shop.cancelled', `Order ${o.code} cancelled (stock returned)`, { order_id: orderId })
  revalidatePath('/orders')
  return { ok: true }
}

export async function saveProduct(id: string, patch: { in_stock?: boolean; stock?: number | null; price?: number; active?: boolean }): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  try {
    const p = await updateProduct(id, patch)
    await logActivity(me, 'shop.update', `${p.name}: ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')}`, { product: id, patch })
  } catch { return { ok: false, message: 'Could not save — try again.' } }
  revalidatePath('/orders')
  return { ok: true }
}

export async function saveShopSettings(fd: FormData): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  const str = (k: string) => String(fd.get(k) ?? '').trim()
  await setSetting('orders_open', fd.get('orders_open') === 'on')
  await setSetting('season_open', fd.get('season_open') === 'on')
  await setSetting('payee_name', str('payee_name').slice(0, 80))
  await setSetting('announcement', str('announcement').slice(0, 300))
  await setSetting('full_days', cleanFull(fd.getAll('full').map(String), myToday()))
  const pairs = (k: string) => str(k).split('\n').map(l => l.split(/[=:]/).map(v => Number(v.replace(/[^\d.]/g, '')))).filter(p => p.length === 2 && p.every(Number.isFinite))
  const tiers = pairs('discount_tiers').filter(([o, p]) => o >= 0 && p > 0 && p < 100).map(([over, pct]) => ({ over, pct })).sort((x, y) => x.over - y.over)
  await setSetting('discount_tiers', tiers)
  const promos = new Map<string, { code: string; pct: number; active: boolean }>()
  for (const line of str('promos').split('\n')) {
    const [c, p] = line.split(/[=:]/)
    const code = String(c || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24)
    const pct = Number(String(p || '').replace(/[^\d.]/g, ''))
    if (code && Number.isFinite(pct) && pct > 0 && pct < 100) promos.set(code, { code, pct, active: true })
  }
  await setSetting('promos', [...promos.values()].slice(0, 20))
  const bands = pairs('delivery_bands').filter(([k, f]) => k > 0 && f >= 0).map(([upto, fee]) => ({ upto, fee })).sort((x, y) => x.upto - y.upto)
  const anchor = str('delivery_anchor').slice(0, 200)
  if (!anchor || !bands.length) return { ok: false, message: 'Delivery needs a starting address and at least one distance line.' }
  await setSetting('delivery', { anchor, bands, offers: (await getSettings()).delivery.offers ?? [] }) // keep the free-delivery offers

  const qr = fd.get('qr')
  if (qr instanceof File && qr.size > 0) {
    if (!qr.type.startsWith('image/')) return { ok: false, message: 'The QR must be an image.' }
    if (qr.size > 4 * 1024 * 1024) return { ok: false, message: 'QR image too big (max 4MB).' }
    const path = `qr/duitnow-${Date.now()}.${qr.type === 'image/png' ? 'png' : 'jpg'}`
    const up = await supabase.storage.from('shop').upload(path, Buffer.from(await qr.arrayBuffer()), { contentType: qr.type })
    if (up.error) return { ok: false, message: 'QR upload failed — try again.' }
    await setSetting('qr_path', path)
  }
  await logActivity(me, 'shop.settings', 'Updated shop settings', {})
  revalidatePath('/orders')
  return { ok: true, message: 'Saved ✓' }
}

// "To notify" list (sign-ups from the off-season page).
export async function markSignupsNotified(ids: number[] | 'all'): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  const n = await markNotified(ids === 'all' ? 'all' : ids.filter(Number.isInteger).slice(0, 1000))
  await logActivity(me, 'shop.notify', `Marked ${n} “notify me” sign-up${n === 1 ? '' : 's'} as messaged`, { count: n })
  revalidatePath('/orders')
  return { ok: true, message: `${n} marked as messaged ✓` }
}
export async function removeSignup(id: number): Promise<Res> {
  const me = await guard(); if (!me) return { ok: false, message: 'Please log in again.' }
  const { data } = await supabase.from('shop_notify').delete().eq('id', id).select('name')
  await logActivity(me, 'shop.notify', `Removed “notify me” sign-up ${data?.[0]?.name ?? '#' + id}`, { id })
  revalidatePath('/orders')
  return { ok: true }
}
