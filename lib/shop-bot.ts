import 'server-only'
import { supabase } from './supabase'
import { rm } from './records'
import { findProduct, getProducts, getSettings, setSetting, soldOut, updateProduct, STATUS_LABEL } from './shop'
import { ASAP, cleanFull, dayLabel, deliveryWindow, isIsoDate, myToday } from './shop-dates'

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
    description: 'Open or close the whole online shop. Closed = customers see "fully booked" and can\'t order. ' +
      'Use for "close orders", "we\'re fully booked", "open orders again".',
    input_schema: {
      type: 'object' as const,
      properties: { open: { type: 'boolean' } },
      required: ['open'],
    },
  },
  {
    name: 'shop_delivery_days',
    description:
      'See or change which DELIVERY DAYS are full on the online order page. Customers choose "ASAP - just feed me" (within 3 days) or one of the next 7 days; ' +
      'a full day is crossed out with a sold-out durian sticker and nobody can pick it. Use for "Saturday is full", "no more deliveries on the 20th", ' +
      '"tomorrow fully booked", "open Sunday again", "which days are full?". ASAP is ALWAYS available and can never be marked full. ' +
      'Dates are YYYY-MM-DD in Malaysia time. If unsure which date the owner means, first call with no arguments: ' +
      'it returns today and the next 7 days with their weekday names.',
    input_schema: {
      type: 'object' as const,
      properties: {
        full: { type: 'array', items: { type: 'string' }, description: 'Days to mark FULL, e.g. ["2026-12-19"].' },
        open: { type: 'array', items: { type: 'string' }, description: 'Days to OPEN again.' },
      },
    },
  },
  {
    name: 'shop_orders',
    description: 'List recent online orders with status (waiting for payment / paid / needs your check / delivered). ' +
      'Use for "any new orders?", "orders today", "who hasn\'t paid?".',
    input_schema: {
      type: 'object' as const,
      properties: {
        status: { type: 'string', enum: ['all', 'awaiting_payment', 'needs_review', 'paid', 'delivered'], description: 'Default all.' },
        days: { type: 'integer', description: 'How many days back. Default 3.' },
      },
    },
  },
]

export const SHOP_TOOL_NAMES = new Set(SHOP_TOOLS.map(t => t.name))

const log = (summary: string, detail: Record<string, unknown>) =>
  supabase.from('activity_log').insert({ username: 'apple-bot', action: 'shop.update', summary, detail })

export async function runShopTool(name: string, input: any): Promise<string> {
  try {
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
      const open = !!input?.open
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
      let full = settings.full_days
      if (add.length || del.size) {
        full = cleanFull([...full.filter(d => !del.has(d)), ...add.filter(d => !del.has(d))], today)
        await setSetting('full_days', full)
        const nice = (d: string) => dayLabel(d)
        await log(`Delivery days — full: ${add.map(nice).join(', ') || '—'}; open: ${[...del].map(nice).join(', ') || '—'}`, { full: add, open: [...del] })
      }
      const win = deliveryWindow(today)
      return JSON.stringify({
        status: add.length || del.size ? 'updated' : 'ok', today: `${today} (${dayLabel(today)})`,
        asap: 'always open',
        next_7_days: win.map(d => ({ date: d, day: dayLabel(d), status: full.includes(d) ? 'FULL' : 'open' })),
        later_full_days: full.filter(d => !win.includes(d)).map(d => `${d} (${dayLabel(d)})`),
        tell_user: add.length || del.size ? 'Say it is live on the order page now; list the full days.' : undefined,
      })
    }

    if (name === 'shop_orders') {
      const days = Math.min(60, Math.max(1, Number(input?.days) || 3))
      let q = supabase.from('shop_orders').select('code,name,phone,total,status,items,delivery,created_at')
        .gte('created_at', new Date(Date.now() - days * 86400_000).toISOString()).order('created_at', { ascending: false }).limit(30)
      if (input?.status && input.status !== 'all') q = q.eq('status', input.status)
      const { data } = await q
      return JSON.stringify({
        days, count: data?.length ?? 0,
        orders: (data ?? []).map(o => ({
          code: o.code, customer: o.name, phone: o.phone, total: rm(Number(o.total)), status: STATUS_LABEL[o.status] || o.status,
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
