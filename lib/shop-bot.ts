import 'server-only'
import { supabase } from './supabase'
import { rm } from './records'
import { findProduct, getProducts, getSettings, setSetting, soldOut, updateProduct, STATUS_LABEL } from './shop'
import { POOLS } from './shop-boxes'
import { ASAP, cleanFull, dayLabel, deliveryWindow, isIsoDate, myToday } from './shop-dates'
import { esc, notifyOwner } from './shop'
import { listSignups, markNotified, openMessage, signupWaLink } from './shop-notify'

// Apple's SHOP hands: change stock/prices, open/close orders, look at orders.
// Stock changes go live on the public order page straight away (it re-checks
// every few seconds). Each change is logged in Activity.

export const SHOP_TOOLS = [
  {
    name: 'shop_stock',
    description:
      'Show the online shop: every product with in-stock / sold-out, units left, price, and whether orders are open. ' +
      'Use for "what\'s in stock?", "what\'s on the shop?", before changing stock if unsure of the product name.',
    input_schema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'shop_update',
    description:
      'Change ONE product on the online order page — goes live immediately. Use when the owner says things like ' +
      '"Royale sold out", "no more mangosteen", "taster back in stock", "passionfruit 20kg left", "mangosteen RM18 now", ' +
      '"hide pulasan". Product names: royale (1kg mixed durian), taster (500g mixed durian), musangking (500g Musang King), blackthorn (500g Black Thorn), passionfruit, honey, ' +
      'mangosteen, pulasan, rambutan. Set only the fields the owner mentioned. stock = units left (boxes/kg/bottles); ' +
      'use stock null to stop counting. Giving a stock number > 0 also marks it back in stock.',
    input_schema: {
      type: 'object' as const,
      properties: {
        product: { type: 'string', description: 'Product name or id, e.g. "royale", "mangosteen".' },
        in_stock: { type: 'boolean', description: 'false = Sold out (customers can\'t order it), true = available.' },
        stock: { type: ['integer', 'null'], description: 'Units left. null = no limit / stop counting.' },
        price: { type: 'number', description: 'New price for ONE unit in RM (only for products without bundle options).' },
        visible: { type: 'boolean', description: 'false hides it from the page completely (off-season); true shows it again.' },
      },
      required: ['product'],
    },
  },
  {
    name: 'shop_open',
    description: 'Open or close the online shop. open=false: page says "fully booked" (in season, just full). ' +
      'season=false: off-season — the order link shows the closed orchard gate with the durian character instead of the shop; season=true opens the shop again. ' +
      'Use for "close orders", "we\'re fully booked", "open orders again", "season is over / close the season", "durian season is open / open the season".',
    input_schema: {
      type: 'object' as const,
      properties: { open: { type: 'boolean', description: 'Orders open (in season).' }, season: { type: 'boolean', description: 'Durian season open. Only set when the owner talks about the season.' } },
    },
  },
  {
    name: 'shop_delivery_days',
    description:
      'See or change which DELIVERY DAYS are full on the online order page. Customers choose "ASAP - just feed me" (within 3 days) or one of the next 14 days; ' +
      'a full day is crossed out with a sold-out durian sticker and nobody can pick it. Use for "Saturday is full", "no more deliveries on the 20th", ' +
      '"tomorrow fully booked", "open Sunday again", "which days are full?". ASAP cannot be marked full itself — it takes the nearest day with room. ' +
      'Each day can also have BOX LIMITS in two stock pools: "royale" = Royale and Taster share it (1 Royale = 1 box, 1 Taster = ½ box, so 3 boxes = 3 Royale or 6 Taster), ' +
      'and "blackthorn" = Black Thorn on its own. When a pool is used up that day it sells out by itself, and ASAP orders go to the nearest day with room. ' +
      'Set limits with caps, e.g. {"2026-12-29": {"royale": 3, "blackthorn": 5}} (a day\'s pools are replaced as given; null removes that day\'s limits). ' +
      'Use for "29 Dec only 3 Royale", "how many boxes left on Saturday?", "add 2 Black Thorn to the 30th" (read first, then set the new total). ' +
      'Dates are YYYY-MM-DD in Malaysia time. If unsure which date the owner means, first call with no arguments: ' +
      'it returns today and the next 14 days with their weekday names, limits, booked and left.',
    input_schema: {
      type: 'object' as const,
      properties: {
        full: { type: 'array', items: { type: 'string' }, description: 'Days to mark FULL, e.g. ["2026-12-19"].' },
        caps: { type: 'object', additionalProperties: { type: ['object', 'null'] }, description: 'Box limits per day and pool, e.g. {"2026-12-29": {"royale": 3, "blackthorn": 5}}. null = no limits that day.' },
        open: { type: 'array', items: { type: 'string' }, description: 'Days to OPEN again.' },
      },
    },
  },
  {
    name: 'draft_quote',
    description:
      'Draft a QUOTATION or INVOICE PDF for a customer (corporate / bulk / gift orders). Uses MENU prices and the standard ' +
      'order discounts only (5% above RM250, 10% above RM350, 15% above RM500). It looks the customer up in the customer ' +
      'list by name/phone: an existing customer\'s phone + address are filled in automatically and the delivery fee is worked ' +
      'out from the address — so just pass the name the owner said (no need to ask for phone/address first). If several ' +
      'customers match it returns candidates: ask the owner which one, then call again with that phone. It is only a DRAFT: the ' +
      'owner gets it in Telegram with ✅ Confirm & send (opens WhatsApp to the customer, owner presses send) / ✏️ Amend / ❌ Discard. Use for "quote 20 Taster for ABC Sdn Bhd", "invoice Mei Ling 5 Royale", ' +
      '"quotation for Encik Ali, 10 royale + 10 black thorn, deliver to Bangsar". If a delivery address is given the fee is ' +
      'worked out from the distance. Product names: royale, taster, musangking, blackthorn, passionfruit, honey.',
    input_schema: {
      type: 'object' as const,
      properties: {
        kind: { type: 'string', enum: ['quote', 'invoice'], description: 'quote (default) or invoice.' },
        customer: { type: 'string', description: 'Contact person name (or the company if no person given).' },
        company: { type: 'string', description: 'Optional company name.' },
        phone: { type: 'string', description: 'Optional phone for the WhatsApp link.' },
        address: { type: 'string', description: 'Optional delivery address (the fee is worked out from it).' },
        items: {
          type: 'array', description: 'Products and quantities.',
          items: { type: 'object', properties: { product: { type: 'string' }, qty: { type: 'number' } }, required: ['product', 'qty'] },
        },
        delivery_fee: { type: 'number', description: 'Only if the owner states the delivery fee (0 = free delivery).' },
        extra_discount_pct: { type: 'number', description: 'ONLY if the owner explicitly asked for an extra discount in this conversation. Never offer one yourself.' },
        notes: { type: 'string', description: 'Optional note printed on the document (e.g. "Year-end staff gifts").' },
        new_customer: { type: 'boolean', description: 'true only if the owner says this is a NEW customer (skips the customer-list lookup).' },
      },
      required: ['customer', 'items'],
    },
  },
  {
    name: 'amend_quote',
    description: 'Change a draft quotation/invoice (after the owner tapped ✏️ Amend, or says "change Q-2026-003 …"). Pass ONLY what changes. ' +
      'items are CHANGES: {product, qty} sets that product\'s quantity (qty 0 removes it; a new product is added); untouched items stay. ' +
      'A new address re-works-out the delivery fee. The owner gets the updated draft with the same ✅ / ✏️ / ❌ buttons.',
    input_schema: {
      type: 'object' as const,
      properties: {
        code: { type: 'string', description: 'The document number, e.g. Q-2026-003.' },
        items: { type: 'array', items: { type: 'object', properties: { product: { type: 'string' }, qty: { type: 'number' } }, required: ['product', 'qty'] } },
        customer: { type: 'string', description: 'Only if switching to a different customer (they are looked up again).' },
        company: { type: 'string' }, phone: { type: 'string' }, address: { type: 'string' },
        delivery_fee: { type: 'number', description: 'Owner\'s own fee (0 = free).' },
        extra_discount_pct: { type: 'number', description: 'ONLY if the owner explicitly asked. 0 removes it.' },
        notes: { type: 'string' },
        new_customer: { type: 'boolean' },
      },
      required: ['code'],
    },
  },
  {
    name: 'quote_to_invoice',
    description: 'Turn an APPROVED quotation (e.g. Q-2026-003) into an invoice DRAFT with the same items and prices; the owner approves it again. ' +
      'Use for "ABC confirmed Q-2026-003, send invoice".',
    input_schema: { type: 'object' as const, properties: { code: { type: 'string', description: 'The quotation number.' } }, required: ['code'] },
  },
  {
    name: 'shop_notify_list',
    description:
      'The "TO NOTIFY" list: people who tapped "Notify me" on the off-season page (name + phone and/or WhatsApp ID). ' +
      'action "blast" when the owner says "blast the notify list", "tell everyone the gate is open", "message the people waiting": ' +
      'it sends the owner, in this chat, the ready opening message plus one WhatsApp button per person and the numbers to paste into a WhatsApp broadcast list. ' +
      'It never messages customers itself. action "count" for "how many signed up?". action "mark_messaged" only AFTER the owner says they have sent it. ' +
      'Optional message = the owner\'s own wording for the blast.',
    input_schema: {
      type: 'object' as const,
      properties: {
        action: { type: 'string', enum: ['count', 'blast', 'mark_messaged'] },
        message: { type: 'string', description: 'Custom blast text (optional). Default: the gate-is-open message with the shop link.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'save_manual_order',
    description:
      'Save (or complete) an order the owner tells you about that was not placed on the online shop. It goes on the Orders page and uses shop stock. ' +
      'Pass ONLY what the owner actually said; leave out anything not given. The tool saves it, then asks for whatever is missing. ' +
      'To add details to an order already saved, pass its code plus only the new details.',
    input_schema: {
      type: 'object' as const,
      properties: {
        code: { type: 'string', description: 'Only when adding to or correcting an existing manual order, e.g. "YUAN-AB12C".' },
        customer: { type: 'string', description: 'Customer name.' },
        phone: { type: 'string' },
        address: { type: 'string', description: 'Full delivery address as given.' },
        items: { type: 'array', description: 'The full order: royale (1kg), taster (500g), blackthorn (500g), or another product. When correcting, give the complete new list.',
          items: { type: 'object', properties: { product: { type: 'string' }, qty: { type: 'integer' } }, required: ['product', 'qty'] } },
        payment: { type: 'string', enum: ['paid', 'unpaid'], description: 'Only if the owner said so. "COD", "pay later", "pending" = unpaid. Never assume.' },
        delivery_date: { type: 'string', description: 'YYYY-MM-DD, Malaysia time.' },
        total: { type: 'number', description: 'Total in RM, only if the owner gave one.' },
        note: { type: 'string', description: 'Extra delivery notes.' },
        new_order: { type: 'boolean', description: 'true only when the owner says it is a separate, new order.' },
      },
    },
  },
  {
    name: 'move_order',
    description: 'Change the delivery date of any open order, online or manual. It leaves the old day and joins the new one.',
    input_schema: {
      type: 'object' as const,
      properties: {
        order: { type: 'string', description: 'Order code, or the customer name.' },
        delivery_date: { type: 'string', description: 'New date, YYYY-MM-DD, Malaysia time.' },
        anyway: { type: 'boolean', description: 'true only if the owner said to move it even though the day is full.' },
      },
      required: ['order', 'delivery_date'],
    },
  },
  {
    name: 'shop_orders',
    description: 'List orders, online and manual, with status (waiting for payment / paid / needs your check / delivered). ' +
      'Use for "any new orders?", "orders today", "who hasn\'t paid?". For a DELIVERY day ("what\'s going out Saturday?", "how many Royale on 2 Jan?") pass delivery_date.',
    input_schema: {
      type: 'object' as const,
      properties: {
        status: { type: 'string', enum: ['all', 'awaiting_payment', 'needs_review', 'paid', 'delivered'], description: 'Default all.' },
        days: { type: 'integer', description: 'How many days back they were ordered. Default 3.' },
        delivery_date: { type: 'string', description: 'YYYY-MM-DD: all orders to be delivered that day, with box totals.' },
      },
    },
  },
]

export const SHOP_TOOL_NAMES = new Set(SHOP_TOOLS.map(t => t.name))

const log = (summary: string, detail: Record<string, unknown>) =>
  supabase.from('activity_log').insert({ username: 'apple-bot', action: 'shop.update', summary, detail })

export async function runShopTool(name: string, input: any, by = 'apple-bot'): Promise<string> {
  try {
    if (name === 'save_manual_order') {
      const { saveManualOrder } = await import('./manual-orders')
      return JSON.stringify(await saveManualOrder(input ?? {}, by))
    }
    if (name === 'move_order') {
      const { moveOrderByRef } = await import('./manual-orders')
      return JSON.stringify(await moveOrderByRef(String(input?.order || ''), String(input?.delivery_date || ''), input?.anyway === true, by))
    }
    if (name === 'shop_stock') {
      const [products, settings] = await Promise.all([getProducts(true), getSettings()])
      return JSON.stringify({
        orders_open: settings.orders_open,
        products: products.map(p => ({
          product: p.name, id: p.id, shown: p.active,
          status: !p.active ? 'hidden' : soldOut(p) ? 'SOLD OUT' : 'in stock',
          units_left: p.stock, price: p.variants?.length ? p.variants.map(v => `${v.label} ${rm(v.price)}`).join('; ') : `${rm(p.price)}/${p.unit}`,
        })),
      })
    }

    if (name === 'shop_update') {
      const products = await getProducts(true)
      const hits = findProduct(products, String(input?.product || ''))
      if (hits.length === 0) return JSON.stringify({ status: 'not_found', message: `No product like "${input?.product}". Products: ${products.map(p => p.name).join(', ')}` })
      if (hits.length > 1) return JSON.stringify({ status: 'ambiguous', message: 'Which one?', candidates: hits.map(p => p.name) })
      const p = hits[0]
      const patch: Record<string, unknown> = {}
      if (typeof input?.in_stock === 'boolean') patch.in_stock = input.in_stock
      if (input?.stock === null || Number.isInteger(input?.stock)) patch.stock = input.stock
      if (typeof input?.price === 'number') {
        if (p.variants?.length) return JSON.stringify({ status: 'error', message: `${p.name} has bundle options with their own prices — change those in the Orders tab in Yuan.` })
        patch.price = input.price
      }
      if (typeof input?.visible === 'boolean') patch.active = input.visible
      if (!Object.keys(patch).length) return JSON.stringify({ status: 'error', message: 'Tell me what to change: sold out / back in stock / units left / price.' })
      const after = await updateProduct(p.id, patch as any)
      const state = !after.active ? 'hidden from the page' : soldOut(after) ? 'SOLD OUT on the page' : `available${after.stock !== null ? ` (${after.stock} left)` : ''}`
      await log(`${after.name}: ${state}${typeof patch.price === 'number' ? `, price ${rm(after.price)}` : ''}`, { product: p.id, patch })
      return JSON.stringify({ status: 'updated', product: after.name, now: state, price: after.variants?.length ? undefined : rm(after.price), tell_user: 'Say it is live on the order page now.' })
    }

    if (name === 'shop_open') {
      if (typeof input?.season === 'boolean') {
        const season = input.season
        await setSetting('season_open', season)
        if (season) await setSetting('orders_open', true)
        await log(season ? 'Durian season opened — shop live' : 'Off-season — order link shows the closed gate', { season })
        return JSON.stringify({ status: 'updated', season_open: season, tell_user: season ? 'The season is open: the order link shows the shop again and orders are open.' : 'Off-season: the order link now shows the closed orchard gate with the durian character. Nobody can order until you open the season.' })
      }
      if (typeof input?.open !== 'boolean') return JSON.stringify({ status: 'error', message: 'Say whether to open or close orders, or the season.' })
      const open = input.open
      await setSetting('orders_open', open)
      await log(open ? 'Online orders opened' : 'Online orders closed', { open })
      return JSON.stringify({ status: 'updated', orders_open: open, tell_user: open ? 'Orders are open on the page now.' : 'The page now says fully booked; nobody can order until you open it again.' })
    }

    if (name === 'shop_delivery_days') {
      const today = myToday()
      const settings = await getSettings()
      const norm = (v: unknown) => String(v ?? '').trim().toLowerCase()
      const ok = (d: string) => isIsoDate(d) && d >= today
      const add: string[] = (Array.isArray(input?.full) ? input.full : []).map(norm)
      const del = new Set<string>((Array.isArray(input?.open) ? input.open : []).map(norm))
      if ([...add, ...del].includes(ASAP)) return JSON.stringify({ status: 'error', message: 'ASAP is always available — it can never be blocked. Mark specific dates instead.' })
      const bad = [...add, ...del].filter(d => !ok(d))
      if (bad.length) return JSON.stringify({ status: 'error', message: `Not a usable date: ${bad.join(', ')}. Use YYYY-MM-DD from today (${today}) on.` })
      const capIn = input?.caps && typeof input.caps === 'object' ? Object.entries(input.caps as Record<string, unknown>) : []
      const goodPools = (n: unknown) => n === null || (!!n && typeof n === 'object' && Object.entries(n as Record<string, unknown>).every(([p, v]) => p in POOLS && Number.isFinite(Number(v)) && Number(v) >= 0))
      const badCap = capIn.filter(([d, n]) => !ok(norm(d)) || !goodPools(n))
      if (badCap.length) return JSON.stringify({ status: 'error', message: `Bad box limit: ${badCap.map(([d, n]) => `${d}=${JSON.stringify(n)}`).join(', ')}. Use YYYY-MM-DD from today on, and pools "royale" / "blackthorn" with a number of boxes.` })
      if (capIn.length) {
        const caps = { ...settings.day_caps }
        for (const [d, n] of capIn) {
          if (n === null) { delete caps[norm(d)]; continue }
          caps[norm(d)] = Object.fromEntries(Object.entries(n as Record<string, unknown>).map(([p, v]) => [p, Math.round(Number(v) * 2) / 2]))
        }
        for (const d of Object.keys(caps)) if (d < today) delete caps[d]
        await setSetting('day_caps', caps)
        settings.day_caps = caps
        await log(`Delivery box limits: ${capIn.map(([d, n]) => `${dayLabel(norm(d))} ${n === null ? 'no limit' : Object.entries(n as Record<string, number>).map(([p, v]) => `${POOLS[p].label} ${v}`).join(' + ')}`).join(', ')}`, { caps: Object.fromEntries(capIn) })
      }
      let full = settings.full_days
      if (add.length || del.size) {
        full = cleanFull([...full.filter(d => !del.has(d)), ...add.filter(d => !del.has(d))], today)
        await setSetting('full_days', full)
        const nice = (d: string) => dayLabel(d)
        await log(`Delivery days — full: ${add.map(nice).join(', ') || '—'}; open: ${[...del].map(nice).join(', ') || '—'}`, { full: add, open: [...del] })
      }
      const win = deliveryWindow(today)
      const { bookedByDay, roomFor } = await import('./shop-capacity')
      const booked = await bookedByDay()
      const changed = add.length || del.size || capIn.length
      return JSON.stringify({
        status: changed ? 'updated' : 'ok', today: `${today} (${dayLabel(today)})`,
        asap: 'goes to the nearest day with boxes left',
        next_14_days: win.map(d => {
          const r = roomFor(d, settings.day_caps, booked)
          const pools = Object.entries(r)
          const status = full.includes(d) ? 'FULL (marked)' : pools.length && pools.every(([, x]) => x.left <= 0) ? 'SOLD OUT' : 'open'
          return { date: d, day: dayLabel(d), status, stock: pools.length ? Object.fromEntries(pools.map(([p, x]) => [POOLS[p].label, `${x.booked} of ${x.cap} boxes booked, ${x.left} left`])) : 'no limit' }
        }),
        later_box_limits: Object.entries(settings.day_caps).filter(([d]) => !win.includes(d)).map(([d, n]) => `${d} (${dayLabel(d)}): ${Object.entries(n).map(([p, v]) => `${POOLS[p]?.label ?? p} ${booked.get(d)?.[p] ?? 0}/${v}`).join(', ')}`),
        later_full_days: full.filter(d => !win.includes(d)).map(d => `${d} (${dayLabel(d)})`),
        tell_user: changed ? 'Say it is live on the order page now; list the full days and box limits.' : undefined,
      })
    }

    if (name === 'draft_quote') {
      const { draftDoc, sendDocForApproval } = await import('./shop-docs')
      const r = await draftDoc({
        kind: input?.kind === 'invoice' ? 'invoice' : 'quote',
        customer: input?.customer, company: input?.company, phone: input?.phone, address: input?.address,
        items: Array.isArray(input?.items) ? input.items : [],
        delivery_fee: typeof input?.delivery_fee === 'number' ? input.delivery_fee : null,
        extra_discount_pct: Number(input?.extra_discount_pct) || 0, notes: input?.notes, new_customer: input?.new_customer === true,
      })
      if (!r.ok) return JSON.stringify({ status: 'error', message: r.error, candidates: r.candidates })
      await sendDocForApproval(r.doc)
      return JSON.stringify({ status: 'proposed', zone: 'yellow', code: r.doc.code, total: r.doc.pricing.total, sent_buttons: true,
        existing_customer: !!r.doc.customer_id, has_phone: !!r.doc.phone,
        tell_user: `Draft ${r.doc.code} is above — tap ✅ Confirm & send to open WhatsApp, or ✏️ Amend. Nothing has gone to the customer yet.` })
    }

    if (name === 'amend_quote') {
      const { amendDoc, sendDocForApproval } = await import('./shop-docs')
      const ch: any = {}
      for (const k of ['customer', 'company', 'phone', 'address', 'notes']) if (typeof input?.[k] === 'string' && input[k].trim()) ch[k] = input[k]
      for (const k of ['delivery_fee', 'extra_discount_pct']) if (typeof input?.[k] === 'number') ch[k] = input[k]
      if (Array.isArray(input?.items)) ch.items = input.items
      if (input?.new_customer === true) ch.new_customer = true
      const r = await amendDoc(String(input?.code || ''), ch)
      if (!r.ok) return JSON.stringify({ status: 'error', message: r.error, candidates: r.candidates })
      await sendDocForApproval(r.doc, { amended: true })
      return JSON.stringify({ status: 'proposed', zone: 'yellow', code: r.doc.code, total: r.doc.pricing.total, sent_buttons: true,
        tell_user: `Updated ${r.doc.code} is above — check it, then ✅ Confirm & send.` })
    }

    if (name === 'quote_to_invoice') {
      const { getDoc, invoiceFromQuote, sendDocForApproval } = await import('./shop-docs')
      const q = await getDoc(String(input?.code || '').trim())
      if (!q || q.kind !== 'quote') return JSON.stringify({ status: 'not_found', message: `No quotation "${input?.code}".` })
      if (q.status !== 'approved') return JSON.stringify({ status: 'error', message: `${q.code} isn't approved yet — approve the quote first.` })
      const r = await invoiceFromQuote(q.id)
      if (!r.ok) return JSON.stringify({ status: 'error', message: r.error })
      await sendDocForApproval(r.doc)
      return JSON.stringify({ status: 'proposed', zone: 'yellow', code: r.doc.code, sent_buttons: true, tell_user: `Invoice draft ${r.doc.code} sent above — tap ✅ to approve.` })
    }

    if (name === 'shop_notify_list') {
      const waiting = await listSignups(true)
      const action = String(input?.action || 'count')
      if (action === 'mark_messaged') {
        const n = await markNotified('all')
        await log(`Marked ${n} notify-me sign-ups as messaged`, { count: n })
        return JSON.stringify({ status: 'updated', marked: n, tell_user: `Say ${n} people are marked as messaged; new sign-ups will still be collected.` })
      }
      if (action !== 'blast') {
        return JSON.stringify({ status: 'ok', waiting: waiting.length, with_phone: waiting.filter(w => w.phone).length, whatsapp_id_only: waiting.filter(w => !w.phone).length,
          names: waiting.slice(0, 30).map(w => w.name), tell_user: 'Say how many are waiting; they can say "blast the notify list" when the gate opens. The full list is in Orders → To notify.' })
      }
      if (!waiting.length) return JSON.stringify({ status: 'ok', waiting: 0, tell_user: 'Nobody is waiting on the notify list right now.' })
      const custom = String(input?.message || '').trim().slice(0, 600)
      const textFor = (n: string) => custom ? custom.replace(/\{name\}/gi, n.split(/\s+/)[0]) : openMessage(n)
      const lines = waiting.map((w, i) => `${i + 1}. <b>${esc(w.name)}</b> · ${esc(w.phone || '—')}${w.wa_id ? ` · WA ID <code>${esc(w.wa_id)}</code>` : ''}${w.email ? ` · ${esc(w.email)}` : ''}`)
      const btns = waiting.filter(w => w.phone).slice(0, 40).map(w => [{ text: `💬 ${w.name.slice(0, 28)}`, url: signupWaLink(w, textFor(w.name))! } as any])
      const idOnly = waiting.filter(w => !w.phone)
      await notifyOwner(
        `📣 <b>Gate-open blast — ${waiting.length} waiting</b>\n\n<b>Message</b> (tap a name below — it opens WhatsApp with this ready, just hit send):\n<i>${esc(textFor('there'))}</i>\n\n${lines.join('\n')}` +
        (idOnly.length ? `\n\n🔎 ${idOnly.length} gave only a WhatsApp ID — search the ID in WhatsApp and paste the message.` : '') +
        (waiting.length > 40 ? `\n\n➕ Buttons for the first 40; the rest are in Orders → To notify.` : ''),
        btns,
      )
      const nums = waiting.filter(w => w.phone).map(w => w.phone).join('\n')
      const mails = waiting.filter(w => w.email).map(w => w.email).join(', ')
      if (mails) await notifyOwner(`✉️ <b>Emails</b> (optional extra, e.g. for a newsletter):\n<code>${esc(mails)}</code>`)
      if (nums) await notifyOwner(`📋 <b>Numbers for a WhatsApp broadcast list</b> (copy all):\n<code>${esc(nums)}</code>\n\nℹ️ Broadcasts only reach people who saved your number — the buttons above always work.`)
      return JSON.stringify({ status: 'sent_to_owner', waiting: waiting.length, tell_user: 'Say the list and ready message are above with one WhatsApp button per person, nothing was sent to customers, and to tell you "mark them messaged" once done.' })
    }

    if (name === 'shop_orders') {
      const days = Math.min(60, Math.max(1, Number(input?.days) || 3))
      const on = isIsoDate(input?.delivery_date) ? String(input.delivery_date) : null
      let q = supabase.from('shop_orders').select('code,name,phone,total,status,items,delivery,created_at,manual,delivered_at').order('created_at', { ascending: false }).limit(on ? 200 : 30)
      q = on ? q.like('delivery', `${on}%`).not('status', 'in', '(rejected,cancelled)') : q.gte('created_at', new Date(Date.now() - days * 86400_000).toISOString())
      if (input?.status && input.status !== 'all') q = q.eq('status', input.status)
      const { data } = await q
      const totals: Record<string, number> = {}
      for (const o of data ?? []) for (const l of o.items as any[]) totals[l.name] = (totals[l.name] ?? 0) + Number(l.qty)
      return JSON.stringify({
        ...(on ? { delivery_date: `${on} (${dayLabel(on)})`, box_totals: totals } : { days }), count: data?.length ?? 0,
        orders: (data ?? []).map(o => ({
          code: o.code, from: o.manual ? 'manual' : 'online', customer: o.name, phone: o.phone, total: rm(Number(o.total)), status: o.delivered_at && o.status !== 'delivered' ? 'Delivered, NOT PAID yet' : STATUS_LABEL[o.status] || o.status,
          items: (o.items as any[]).map(l => `${l.qty}× ${l.variant || l.name}`).join(', '), delivery: o.delivery,
        })),
      })
    }
    return JSON.stringify({ status: 'error', message: 'Unknown shop tool' })
  } catch (e: any) {
    console.error('[SHOP] bot tool failed:', e)
    return JSON.stringify({ status: 'error', message: 'That didn’t work — try again in a moment.' })
  }
}
