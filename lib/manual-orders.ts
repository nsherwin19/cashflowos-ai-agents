import 'server-only'
import { randomBytes } from 'node:crypto'
import { supabase } from './supabase'
import { rm } from './records'
import {
  esc, findProduct, getOrder, getProducts, getSettings, linePrice, newCode, notifyOwner, waLink,
  type Order, type OrderLine, type ShopSettings,
} from './shop'
import { findCustomers, kmToAddress } from './shop-docs'
import { deliveryFee, priceOrder, round2, type Pricing } from './shop-pricing'
import { needOf } from './shop-boxes'
import { bookedByDay, dayFits, reopenNote, shortBy, suggestDays } from './shop-capacity'
import { dayLabel, isIsoDate, myToday, plusDays } from './shop-dates'
import { dateChangedMessage, missingInfo, orderDate, type ManualInfo } from './order-info'

// ============================================================
// Orders the owner tells Apple about ("manual orders"), and moving any order
// to another delivery date. Manual orders sit in shop_orders like online ones, so
// they use stock and the day's box limits, and show on the Orders page.
//   • saved straight away; "Incomplete" until name, address, order, payment
//     status and delivery date are all there
//   • "already paid" still waits for the owner's ✅ before it goes into Cash In
// ============================================================

export type ManualInput = {
  code?: string; customer?: string; phone?: string; address?: string
  items?: { product: string; qty: number }[]
  payment?: string; delivery_date?: string; total?: number; note?: string; new_order?: boolean
}
// reply = the exact Telegram text (HTML) to show; buttons are sent separately.
export type OrderResult = { ok: boolean; status: string; reply: string; code?: string }

const key = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const bad = (reply: string, status = 'error'): OrderResult => ({ ok: false, status, reply })
const itemsText = (items: OrderLine[]) => items.map(l => `${l.qty}× ${l.variant || l.name}`).join(', ')

// The AI sometimes writes the wrong year ("31 Dec" → 2024). A past date is read as
// the next time that day comes round, if that is soon; anything else is refused.
export function fixDate(raw: string, today = myToday()): string | null {
  const s = String(raw || '').trim()
  if (!isIsoDate(s)) return null
  const limit = plusDays(today, 180)
  if (s >= today) return s <= limit ? s : null
  for (const y of [Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1]) {
    const d = `${y}-${s.slice(5)}`
    if (isIsoDate(d) && d >= today && d <= plusDays(today, 120)) return d
  }
  return null
}

// "Sat 2 Jan is full: only 1 box of Royale / Taster left", or '' if it fits.
async function dayWarning(date: string, items: OrderLine[], settings: ShopSettings, exceptId?: number): Promise<string> {
  const booked = await bookedByDay(undefined, exceptId)
  const need = needOf(items)
  if (!items.length || dayFits(date, need, settings, booked)) return ''
  const why = shortBy(date, need, settings, booked)
  return `${dayLabel(date)} is ${why ? `over its box limit (${why})` : 'marked full'}`
}

// Find one open order by code, or by customer name.
async function findOpen(ref: string): Promise<{ order?: Order; many?: Order[] }> {
  const s = String(ref || '').trim()
  if (!s) return {}
  const code = s.toUpperCase().match(/\b(?:YUAN-)?([A-HJ-NP-Z2-9]{5})\b/)
  if (code && !/\s/.test(s)) {
    const o = await getOrder(`YUAN-${code[1]}`)
    if (o) return { order: o }
  }
  const { data } = await supabase.from('shop_orders').select('*')
    .in('status', ['awaiting_payment', 'checking', 'needs_review', 'paid']).order('id', { ascending: false }).limit(500)
  const n = key(s), all = (data ?? []).map(o => ({ ...o, total: Number(o.total) })) as Order[]
  const exact = all.filter(o => key(o.name) === n)
  const hits = exact.length ? exact : all.filter(o => n.split(' ').every(t => key(o.name).split(' ').some(w => w.startsWith(t))))
  return hits.length === 1 ? { order: hits[0] } : { many: hits }
}
const orderList = (os: Order[]) => os.slice(0, 8).map(o =>
  `• <code>${o.code}</code> ${esc(o.name)} — ${esc(itemsText(o.items) || 'no items yet')}, ${orderDate(o.delivery) ? dayLabel(orderDate(o.delivery)!) : 'no date'}`).join('\n')

export async function saveManualOrder(input: ManualInput, by: string): Promise<OrderResult> {
  const today = myToday()
  const name = String(input.customer || '').trim().slice(0, 80)
  const [settings, products] = await Promise.all([getSettings(), getProducts(true)])

  // ---- which order? ----
  let cur: Order | null = null
  if (input.code) {
    cur = (await findOpen(input.code)).order ?? null
    if (!cur) return bad(`I can’t find order ${esc(String(input.code))}.`, 'not_found')
  } else if (!input.new_order) {
    // More details for an order that is still incomplete → fill that one in.
    const { data } = await supabase.from('shop_orders').select('*').not('manual', 'is', null)
      .eq('status', 'awaiting_payment').gte('created_at', new Date(Date.now() - 14 * 86400_000).toISOString()).order('id', { ascending: false })
    const waiting = ((data ?? []) as Order[]).filter(o => missingInfo(o).length)
    const same = name ? waiting.filter(o => !o.name || key(o.name) === key(name)) : waiting
    if (same.length === 1) cur = { ...same[0], total: Number(same[0].total) }
    else if (same.length > 1 && !input.items?.length) return bad(`Which order is this for?\n${orderList(same)}`, 'ambiguous')
  }
  if (cur && !cur.manual) return bad(`${cur.code} is an online order. I can move its delivery date, but its details come from the customer.`)
  if (cur && !['awaiting_payment', 'checking', 'needs_review', 'paid'].includes(cur.status)) return bad(`${cur.code} is already closed.`)

  // ---- what they told us ----
  let lines: OrderLine[] | null = null
  if (input.items?.length) {
    if (cur?.status === 'paid') return bad(`${cur.code} is already paid and in Cash In, so I left the items alone. Mark it “Not received” on the Orders page first if the order really changed.`)
    lines = []
    for (const it of input.items) {
      const qty = Math.floor(Number(it.qty))
      if (!Number.isFinite(qty) || qty < 1 || qty > 500) return bad(`How many ${esc(String(it.product || 'boxes'))}?`)
      const hits = findProduct(products, String(it.product || ''))
      if (hits.length !== 1) return bad(`Which product is “${esc(String(it.product || ''))}”? We have ${products.filter(p => p.active).map(p => p.name).join(', ')}.`, 'ambiguous')
      const p = hits[0]
      const same = lines.find(l => l.id === p.id)
      const n = qty + (same?.qty ?? 0)
      const pr = linePrice(p, n, p.variants?.[0]?.key) ?? { total: round2(p.price * n), units: n, label: null }
      const line: OrderLine = { id: p.id, name: p.name, variant: pr.label, qty: n, units: pr.units, line_total: pr.total }
      if (same) Object.assign(same, line); else lines.push(line)
    }
  }
  let date: string | null = null
  if (input.delivery_date) {
    date = fixDate(input.delivery_date, today)
    if (!date) return bad(`Which delivery date? I couldn’t use “${esc(input.delivery_date)}”.`)
  }
  const said = String(input.payment || '').toLowerCase()
  const payment: ManualInfo['payment'] = said === 'paid' || said === 'unpaid' ? said : cur?.manual?.payment ?? null

  let phone = String(input.phone || '').replace(/[^\d+]/g, '').slice(0, 16) || cur?.phone || ''
  let address = String(input.address || '').trim().slice(0, 300) || cur?.address || ''
  const who = name || cur?.name || ''
  const notes: string[] = []
  let customerId = cur?.customer_id ?? null
  if (who && (!phone || !address)) {
    // Only a full name or phone match counts — never guess someone's address.
    const hits = (await findCustomers({ name: who, phone })).filter(h => key(h.name) === key(who) || (phone && h.phone && h.phone.replace(/\D/g, '').slice(-8) === phone.replace(/\D/g, '').slice(-8)))
    // "Mei" when there is also a "Mei Ling" → could be either, so don't pick one.
    const alike = phone ? [] : (await findCustomers({ name: who, similar: true })).filter(h => key(h.name).startsWith(key(who) + ' '))
    if (hits.length && alike.length) {
      notes.push(`📇 You have more than one ${esc(who)} (${[...hits, ...alike].slice(0, 4).map(h => esc(h.name)).join(', ')}), so I didn’t fill in the phone or address.`)
    } else if (hits.length === 1) {
      const got: string[] = []
      if (!address && hits[0].address) { address = hits[0].address; got.push('address') }
      if (!phone && hits[0].phone) { phone = hits[0].phone; got.push('phone') }
      customerId = hits[0].id
      if (got.length) notes.push(`📇 Used the ${got.join(' and ')} saved in your customer list — tell me if it changed.`)
    }
  }

  const items = lines ?? cur?.items ?? []
  if (!cur && !input.new_order && who && items.length) {
    const { data } = await supabase.from('shop_orders').select('*').not('manual', 'is', null)
      .in('status', ['awaiting_payment', 'checking', 'needs_review', 'paid']).gte('created_at', new Date(Date.now() - 3 * 86400_000).toISOString())
    const twin = ((data ?? []) as Order[]).find(o => key(o.name) === key(who) && itemsText(o.items) === itemsText(items) && (!date || orderDate(o.delivery) === date))
    if (twin) return bad(`That looks the same as <code>${twin.code}</code> (${esc(twin.name)}, ${esc(itemsText(twin.items))}), so I didn’t save it twice. If it really is another order, tell me “new order” with the details again.`, 'duplicate')
  }

  // ---- price: the owner's total wins, else menu price + usual discounts + delivery ----
  const given = Number.isFinite(input.total) && Number(input.total) > 0 && Number(input.total) < 100000 ? round2(Number(input.total)) : null
  let total = cur?.total ?? 0
  let pricing: Pricing | null = cur?.pricing ?? null
  let totalGiven = cur?.manual?.total_given ?? false
  if (cur?.status === 'paid') {
    if (given !== null && given !== total) return bad(`${cur.code} is already booked at ${rm(total)}, so I can’t change the total.`)
  } else if (given !== null) { total = given; pricing = null; totalGiven = true }
  else if (lines || (!totalGiven && items.length && address !== (cur?.address || ''))) {
    let km: number | null = null
    if (address) km = await kmToAddress(settings.delivery.anchor, address)
    const fee = km === null ? null : deliveryFee(km, settings.delivery.bands)
    pricing = priceOrder(items.reduce((s, l) => s + l.line_total, 0), settings.discount_tiers, null, null, { fee, km: fee === null ? null : km }, settings.delivery)
    total = pricing.total; totalGiven = false
  }

  const day = date ?? orderDate(cur?.delivery)
  const warn = day && (lines || date) ? await dayWarning(day, items, settings, cur?.id) : ''
  const row = {
    name: who, phone, address: address || null, customer_id: customerId, total, pricing,
    delivery: date ? `${date} (${dayLabel(date)})` : cur?.delivery ?? null,
    note: String(input.note || '').trim().slice(0, 300) || cur?.note || null,
    manual: { by: cur?.manual?.by ?? by, payment, total_given: totalGiven } satisfies ManualInfo,
  }

  // ---- save ----
  let id = cur?.id, code = cur?.code
  if (cur) {
    const { error } = await supabase.from('shop_orders').update(row).eq('id', cur.id)
    if (error) { console.error('[ORDERS] update:', error.message); return bad('I couldn’t save that — please send it again.') }
  } else {
    for (let i = 0; i < 3 && !id; i++) {
      code = newCode()
      const { data, error } = await supabase.from('shop_orders')
        .insert({ ...row, code, token: randomBytes(18).toString('base64url'), items: [], status: 'awaiting_payment' }).select('id').single()
      if (!error) id = data.id
      else if (!/duplicate key/i.test(error.message)) { console.error('[ORDERS] insert:', error.message); return bad('I couldn’t save that order — please send it again.') }
    }
    if (!id) return bad('I couldn’t save that order — please send it again.')
  }
  if (lines) {
    const { data: ok, error } = await supabase.rpc('shop_set_lines', { p_id: id, p_lines: lines })
    if (error || !ok) {
      console.error('[ORDERS] set_lines:', error?.message)
      if (!cur) await supabase.from('shop_orders').delete().eq('id', id)
      return bad('I couldn’t save the items — please send the order again.')
    }
    const { data: after } = await supabase.from('shop_products').select('name,stock').in('id', lines.map(l => l.id)).not('stock', 'is', null)
    for (const p of after ?? []) {
      if (p.stock < 0) notes.push(`🔴 That’s ${-p.stock} more ${esc(p.name)} than your shop stock.`)
      else if (p.stock === 0) notes.push(`🔴 ${esc(p.name)} is now sold out on the shop.`)
    }
  }
  await supabase.from('activity_log').insert({
    username: by.startsWith('telegram:') || by === 'apple-bot' ? 'apple-bot' : by, action: cur ? 'order.edited' : 'order.manual',
    summary: `${cur ? 'Updated' : 'Added'} manual order ${code}${who ? ` — ${who}` : ''}`, detail: { order: code, by },
  })

  // ---- payment ----
  let status = cur?.status ?? 'awaiting_payment'
  if (status === 'needs_review' && payment === 'unpaid') {
    status = 'awaiting_payment'
    await supabase.from('shop_orders').update({ status }).eq('id', id).eq('status', 'needs_review')
  }
  const askPaid = payment === 'paid' && total > 0 && items.length > 0 && ['awaiting_payment', 'needs_review'].includes(status) &&
    (status === 'awaiting_payment' || total !== cur?.total)
  if (askPaid) {
    status = 'needs_review'
    await supabase.from('shop_orders').update({ status }).eq('id', id).in('status', ['awaiting_payment', 'needs_review'])
    await notifyOwner(`🏦 <b>${code}</b> — ${esc(who || 'customer')} paid ${rm(total)}?\nTap ✅ once you see it in your bank, and I’ll put it in Cash In.`,
      [[{ text: '✅ Received — book it', callback_data: `shp:ok:${id}` }, { text: '❌ Not received', callback_data: `shp:no:${id}` }]])
  }

  // ---- reply (written here, not by the AI, so it always says what was really saved) ----
  const missing = missingInfo({ ...row, items, status })
  const fact = [
    `👤 ${who ? esc(who) : '—'}${phone ? ` · ${esc(phone)}` : ''}`,
    `📍 ${address ? esc(address) : '—'}`,
    `📦 ${items.length ? esc(itemsText(items)) : '—'}${items.length ? ` · <b>${rm(total)}</b>` : ''}`,
    `💳 ${status === 'paid' ? 'Paid' : status === 'needs_review' ? 'Paid — waiting for your ✅' : payment === 'unpaid' ? 'Unpaid' : '—'}`,
    `🚚 ${day ? dayLabel(day) : '—'}`,
  ].join('\n')
  if (items.length && !totalGiven && status !== 'paid') {
    notes.push(pricing?.delivery_fee == null ? '💰 Menu price, delivery fee not included yet. Tell me the total if it’s different.'
      : `💰 Menu price with ${pricing.delivery_fee ? `${rm(pricing.delivery_fee)} delivery` : 'free delivery'}. Tell me the total if it’s different.`)
  }
  if (warn) notes.push(`⚠️ ${esc(warn)}. I saved it anyway; tell me if you want another date.`)
  if (!day && items.length) {
    const ideas = suggestDays(items, settings, await bookedByDay(undefined, id))
    if (ideas.length) notes.push(`📅 ${ideas[0].over ? 'Too big for one day’s limit. Closest days' : 'Days with room'}: ${ideas.map(d => `<b>${dayLabel(d.date)}</b>${d.over ? ` (${d.over})` : ''}`).join(', ')}.`)
  }
  const ask = missing.length
    ? `\n\n❓ <b>Still need:</b> ${missing.join(', ')}.${!phone ? ' A phone number helps too (for WhatsApp and the driver).' : ''}`
    : !phone ? '\n\n📱 No phone number yet. Send it if you have it, for WhatsApp and the driver.' : ''
  return {
    ok: true, status: missing.length ? 'saved_incomplete' : 'saved', code,
    reply: `${missing.length ? '📝' : '✅'} <b>Order ${code} ${cur ? 'updated' : 'saved'}</b>${missing.length ? ' (incomplete)' : ''}\n${fact}` +
      (notes.length ? `\n\n${notes.join('\n')}` : '') + ask,
  }
}

export type MoveResult =
  | { ok: true; from: string | null; to: string; order: Order; wa: string | null }
  | { ok: false; reason: 'closed' | 'date' | 'same' | 'full' | 'error'; message: string }

// Move an order to another delivery date. Full day → comes back with reason 'full'
// until the owner says go ahead (force).
export async function moveOrder(orderId: number, rawDate: string, by: string, force = false): Promise<MoveResult> {
  const { data } = await supabase.from('shop_orders').select('*').eq('id', orderId).maybeSingle()
  if (!data || !['awaiting_payment', 'checking', 'needs_review', 'paid'].includes(data.status)) return { ok: false, reason: 'closed', message: 'That order is already closed.' }
  if (data.delivered_at) return { ok: false, reason: 'closed', message: 'That order is already delivered.' }
  const o = { ...data, total: Number(data.total) } as Order
  const to = fixDate(rawDate)
  if (!to) return { ok: false, reason: 'date', message: 'Please choose a date from today onwards.' }
  const from = orderDate(o.delivery)
  if (from === to) return { ok: false, reason: 'same', message: `It is already on ${dayLabel(to)}.` }
  const settings = await getSettings()
  const warn = await dayWarning(to, o.items, settings, o.id)
  if (warn && !force) return { ok: false, reason: 'full', message: warn }
  const { data: moved } = await supabase.from('shop_orders').update({ delivery: `${to} (${dayLabel(to)})` })
    .eq('id', o.id).in('status', ['awaiting_payment', 'checking', 'needs_review', 'paid']).select('id').maybeSingle()
  if (!moved) return { ok: false, reason: 'error', message: 'Could not move it — please try again.' }
  const freed = await reopenNote(o.delivery, o.items, settings)
  if (freed) notifyOwner(freed).catch(() => {})
  await supabase.from('activity_log').insert({
    username: by, action: 'order.moved', summary: `Order ${o.code} moved ${from ? `from ${dayLabel(from)} ` : ''}to ${dayLabel(to)}`,
    detail: { order: o.code, from, to },
  })
  return { ok: true, from, to, order: o, wa: o.phone ? waLink(o.phone, dateChangedMessage(o.name, o.code, to)) : null }
}

// Apple: "move Mei Ling to Saturday".
export async function moveOrderByRef(ref: string, date: string, force: boolean, by: string): Promise<OrderResult> {
  const f = await findOpen(ref)
  if (!f.order) return f.many?.length ? bad(`Which order?\n${orderList(f.many)}`, 'ambiguous') : bad(`I can’t find an open order for “${esc(ref)}”.`, 'not_found')
  const o = f.order
  const r = await moveOrder(o.id, date, by, force)
  if (!r.ok) {
    if (r.reason === 'full') return bad(`⚠️ ${esc(r.message)}. I haven’t moved <b>${o.code}</b> (${esc(o.name)}) yet. Say “move ${o.code} anyway” or give me another date.`, 'day_full')
    return bad(`${o.code}: ${esc(r.message)}`)
  }
  if (r.wa) await notifyOwner(`Tap to tell ${esc(o.name)} the new date. The message is ready, just hit send.`, [[{ text: '💬 Send new date (WhatsApp)', url: r.wa } as any]])
  return { ok: true, status: 'moved', code: o.code, reply: `🚚 <b>${o.code}</b> (${esc(o.name)}, ${esc(itemsText(o.items))}) moved ${r.from ? `from ${dayLabel(r.from)} ` : ''}to <b>${dayLabel(r.to)}</b>.${r.wa ? '' : '\nThere’s no phone number on it, so please tell them yourself.'}` }
}
