import 'server-only'
import { createHmac, randomBytes } from 'crypto'
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { supabase } from './supabase'
import { getProducts, getSettings, findProduct, orderLine } from './shop'
import { bulkPct, offerFee, round2 } from './shop-pricing'
import { mapsReady } from './shop-maps'
import { myToday, plusDays } from './shop-dates'

// QUOTATIONS & INVOICES (🟡 ask-first).
// Apple drafts one from MENU prices + the standard order discounts only. The
// owner sees it in Telegram and taps ✅ — only then does it get a PDF link and a
// ready-made WhatsApp message (which the OWNER sends). Approving an invoice also
// adds it to Cash In as unpaid, so "who owes me?" and "mark … paid" work.

export type DocKind = 'quote' | 'invoice'
export type DocLine = { id: string; name: string; unit: string; qty: number; price: number; line_total: number }
export type DocPricing = {
  subtotal: number
  bulk_pct: number; bulk: number
  extra_pct: number; extra: number          // only when the owner asked for it
  delivery_fee: number | null; delivery_km: number | null
  total: number
}
export type ShopDoc = {
  id: number; code: string; kind: DocKind; token: string; status: 'draft' | 'approved' | 'rejected'
  customer: string; company: string | null; phone: string | null; address: string | null
  items: DocLine[]; pricing: DocPricing; notes: string | null
  issue_date: string; valid_until: string | null; from_doc_id: number | null; cash_in_id: number | null
  created_at: string; approved_at: string | null; customer_id: number | null
}

export const QUOTE_DAYS = 14
export const INVOICE_DAYS = 7
export const KIND_LABEL: Record<DocKind, string> = { quote: 'Quotation', invoice: 'Invoice' }

const BASE = () => (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://theyuanfamily.com').replace(/\/$/, '')
export const docUrl = (d: Pick<ShopDoc, 'code' | 'token'>) => `${BASE()}/api/shop/doc/${encodeURIComponent(d.code)}?t=${d.token}`
// One-tap "Confirm & send": a separate key (the customer's PDF link can't confirm anything).
export const sendKey = (d: Pick<ShopDoc, 'code' | 'token'>) =>
  createHmac('sha256', process.env.TELEGRAM_WEBHOOK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'yuan').update(`send:${d.code}:${d.token}`).digest('base64url').slice(0, 32)
export const sendUrl = (d: Pick<ShopDoc, 'code' | 'token'>) => `${BASE()}/api/shop/doc/${encodeURIComponent(d.code)}/send?s=${sendKey(d)}`

const rmTxt = (n: number) => 'RM ' + n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const prettyDate = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })

// Driving km from the anchor to a typed address (for the delivery fee).
export async function kmToAddress(anchor: string, address: string): Promise<number | null> {
  if (!mapsReady()) return null
  try {
    const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': (process.env.GOOGLE_MAPS_API_KEY || '').trim(), 'X-Goog-FieldMask': 'routes.distanceMeters' },
      body: JSON.stringify({ origin: { address: anchor }, destination: { address }, travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE' }),
      cache: 'no-store',
    })
    if (!r.ok) return null
    const m = (await r.json()).routes?.[0]?.distanceMeters
    return typeof m === 'number' ? Math.round(m / 100) / 10 : null
  } catch { return null }
}

async function nextCode(kind: DocKind): Promise<string> {
  const year = myToday().slice(0, 4)
  const prefix = `${kind === 'quote' ? 'Q' : 'INV'}-${year}-`
  const { data } = await supabase.from('shop_docs').select('code').like('code', prefix + '%').order('code', { ascending: false }).limit(1)
  const last = Number(String(data?.[0]?.code || '').slice(prefix.length)) || 0
  return prefix + String(last + 1).padStart(3, '0')
}

// ---------------------------------------------------------- customers ----
// "quote for Amy" → look her up in the customer list (Customers tab). One match:
// her phone + address fill in (and the delivery fee is worked out from it).
// Several: Apple asks which. None: a new customer (added to the list once sent).
export type CustomerHit = { id: number; name: string; phone: string | null; address: string | null; area: string | null }
const nmKey = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const phKey = (s: unknown) => String(s ?? '').replace(/\D/g, '').replace(/^60/, '0')

export async function findCustomers(q: { name?: string | null; phone?: string | null; similar?: boolean }): Promise<CustomerHit[]> {
  const { data } = await supabase.from('records').select('id,title,meta').eq('category', 'customer').neq('status', 'archived').limit(5000)
  const rows = (data ?? []).filter(r => !r.meta?.merged_into && !r.meta?.removed_by_owner)
  const toHit = (r: any): CustomerHit => ({
    id: r.id,
    name: String(r.meta?.contact_name || r.title || r.meta?.customer || '').trim(),
    phone: (r.meta?.phone || r.meta?.phone2 || null) && String(r.meta?.phone || r.meta?.phone2),
    address: [r.meta?.address, r.meta?.address2].map(x => String(x ?? '').trim()).filter(Boolean).join(', ') || null,
    area: r.meta?.area ? String(r.meta.area) : null,
  })
  const ph = phKey(q.phone)
  if (ph.length >= 9) {
    const h = rows.filter(r => [r.meta?.phone, r.meta?.phone2].some(p => phKey(p) === ph))
    if (h.length) return h.map(toHit)
  }
  const n = nmKey(q.name)
  if (!n) return []
  const names = (r: any) => [r.title, r.meta?.customer, r.meta?.contact_name].map(nmKey).filter(Boolean)
  const exact = rows.filter(r => names(r).includes(n))
  if (exact.length && !q.similar) return exact.slice(0, 8).map(toHit)
  const toks = n.split(' ')
  return rows.filter(r => names(r).some(x => { const w = x.split(' '); return toks.every(t => w.some(y => y.startsWith(t))) }))
    .slice(0, 8).map(toHit)
}
const hitLabel = (h: CustomerHit) => [h.name, h.area || (h.address ? h.address.slice(0, 40) : ''), h.phone].filter(Boolean).join(' · ')

export type DraftInput = {
  kind: DocKind
  customer: string; company?: string; phone?: string; address?: string
  items: { product: string; qty: number }[]
  delivery_fee?: number | null            // owner's own number; else worked out from the address
  extra_discount_pct?: number             // ONLY if the owner asked for it
  notes?: string
  from_doc_id?: number
  new_customer?: boolean                  // owner said it's someone new — skip the lookup
  customer_id?: number | null             // already known (invoice from quote / amend)
}
export type DraftResult =
  | { ok: true; doc: ShopDoc }
  | { ok: false; error: string; candidates?: string[] }

type Built = { row: Record<string, any> }

// Shared by draft + amend: lines at menu prices, customer lookup, discounts, delivery.
async function buildDoc(input: DraftInput, keepKm?: number | null): Promise<{ ok: true; built: Built } | { ok: false; error: string; candidates?: string[] }> {
  let customer = String(input.customer || '').trim().slice(0, 80)
  if (!customer) return { ok: false, error: 'I need the customer (or company) name.' }
  if (!Array.isArray(input.items) || !input.items.length) return { ok: false, error: 'Which products and how many?' }

  const products = await getProducts(true)
  const lines: DocLine[] = []
  for (const it of input.items) {
    const qty = Math.floor(Number(it.qty))
    if (!Number.isFinite(qty) || qty < 1 || qty > 10000) return { ok: false, error: `Check the quantity for "${it.product}".` }
    const hits = findProduct(products, String(it.product || ''))
    if (!hits.length) return { ok: false, error: `No product like "${it.product}".`, candidates: products.map(p => p.name) }
    if (hits.length > 1) return { ok: false, error: `Which "${it.product}"?`, candidates: hits.map(p => p.name) }
    const p = hits[0]
    const same = lines.find(l => l.id === p.id)
    if (same) { same.qty += qty; same.line_total = round2(same.price * same.qty); continue }
    lines.push({ id: p.id, name: p.name, unit: p.unit, qty, price: p.price, line_total: round2(p.price * qty) })
  }

  let phone = String(input.phone || '').trim().slice(0, 30) || null
  let address = String(input.address || '').trim().slice(0, 300) || null
  let customerId: number | null = input.customer_id ?? null
  if (!customerId && !input.new_customer) {
    let hits = await findCustomers({ name: customer, phone })
    if (!hits.length && input.company) hits = await findCustomers({ name: input.company })
    if (hits.length > 1) {
      return { ok: false, error: `I found ${hits.length} customers like "${customer}" in your list — which one? (Call draft_quote again with their phone number, or new_customer=true if it's someone new.)`, candidates: hits.map(hitLabel) }
    }
    if (hits.length === 1) {
      const h = hits[0]
      customerId = h.id
      phone = phone || h.phone
      address = address || h.address
      if (h.name && nmKey(h.name).length > nmKey(customer).length && nmKey(h.name).startsWith(nmKey(customer))) customer = h.name.slice(0, 80)
    }
  }

  const settings = await getSettings()
  const subtotal = round2(lines.reduce((s, l) => s + l.line_total, 0))
  const bp = bulkPct(subtotal, settings.discount_tiers)
  const bulk = round2(subtotal * bp / 100)
  const xp = Math.min(Math.max(Number(input.extra_discount_pct) || 0, 0), 50)
  const extra = round2((subtotal - bulk) * xp / 100)

  let fee: number | null = null, km: number | null = null
  if (typeof input.delivery_fee === 'number' && input.delivery_fee >= 0) { fee = round2(input.delivery_fee); km = keepKm ?? null }
  else if (address) {
    km = await kmToAddress(settings.delivery.anchor, address)
    if (km !== null) fee = offerFee(km, round2(subtotal - bulk - extra), settings.delivery)?.fee ?? null
  }
  const pricing: DocPricing = {
    subtotal, bulk_pct: bp, bulk, extra_pct: xp, extra,
    delivery_fee: fee, delivery_km: km,
    total: round2(subtotal - bulk - extra + (fee ?? 0)),
  }
  return { ok: true, built: { row: {
    customer, company: String(input.company || '').trim().slice(0, 120) || null,
    phone, address, customer_id: customerId,
    items: lines, pricing, notes: String(input.notes || '').trim().slice(0, 500) || null,
  } } }
}

export async function draftDoc(input: DraftInput): Promise<DraftResult> {
  const b = await buildDoc(input)
  if (!b.ok) return b
  return insertDraft(input.kind, b.built.row, input.from_doc_id ?? null)
}

async function insertDraft(kind: DocKind, row: Record<string, any>, fromDocId: number | null): Promise<DraftResult> {
  const input = { kind, from_doc_id: fromDocId }
  const today = myToday()
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = await nextCode(input.kind)
    const { data, error } = await supabase.from('shop_docs').insert({
      ...row, code, kind: input.kind, token: randomBytes(18).toString('base64url'), status: 'draft',
      issue_date: today, valid_until: plusDays(today, input.kind === 'quote' ? QUOTE_DAYS : INVOICE_DAYS),
      from_doc_id: input.from_doc_id ?? null,
    }).select('*').single()
    if (!error) return { ok: true, doc: normalize(data) }
    if (!/duplicate key/i.test(error.message)) { console.error('[DOCS] insert:', error.message); return { ok: false, error: 'Could not save the draft.' } }
  }
  return { ok: false, error: 'Could not save the draft.' }
}

// ✏️ Amend. Items are CHANGES: { product, qty } sets that product's qty (0 = remove,
// new product = add). A draft is changed in place (same code); an approved quote
// gets a fresh draft and the old one is marked replaced.
export type AmendInput = Partial<Omit<DraftInput, 'kind' | 'items' | 'from_doc_id' | 'customer_id'>> & { items?: { product: string; qty: number }[] }
export async function amendDoc(code: string, ch: AmendInput): Promise<DraftResult> {
  const d = await getDoc(String(code || '').trim())
  if (!d) return { ok: false, error: `No quote or invoice ${code}.` }
  if (d.status === 'rejected') return { ok: false, error: `${d.code} was discarded — make a new one instead.` }
  if (d.status === 'approved' && d.kind === 'invoice') return { ok: false, error: `${d.code} is already approved and in Cash In — tell the owner to cancel it in the app first.` }

  const products = await getProducts(true)
  const qty = new Map(d.items.map(l => [l.id, l.qty]))
  for (const it of ch.items ?? []) {
    const hits = findProduct(products, String(it.product || ''))
    if (hits.length !== 1) return { ok: false, error: hits.length ? `Which "${it.product}"?` : `No product like "${it.product}".`, candidates: (hits.length ? hits : products).map(p => p.name) }
    const n = Math.floor(Number(it.qty))
    if (!Number.isFinite(n) || n < 0) return { ok: false, error: `Check the quantity for "${it.product}".` }
    if (n === 0) qty.delete(hits[0].id); else qty.set(hits[0].id, n)
  }
  if (!qty.size) return { ok: false, error: 'That would leave no items — discard it instead?' }

  const who = ch.customer?.trim() || ch.phone?.trim()
  const addrChanged = typeof ch.address === 'string' && ch.address.trim() !== (d.address || '')
  const input: DraftInput = {
    kind: d.kind,
    customer: ch.customer?.trim() || d.customer,
    company: ch.company ?? d.company ?? undefined,
    phone: ch.phone ?? (ch.customer ? undefined : d.phone ?? undefined),
    address: ch.address ?? (ch.customer ? undefined : d.address ?? undefined),
    items: [...qty].map(([product, q]) => ({ product, qty: q })),
    delivery_fee: typeof ch.delivery_fee === 'number' ? ch.delivery_fee : (addrChanged || who ? undefined : d.pricing.delivery_fee),
    extra_discount_pct: ch.extra_discount_pct ?? d.pricing.extra_pct,
    notes: ch.notes ?? d.notes ?? undefined,
    new_customer: ch.new_customer,
    customer_id: who ? null : d.customer_id ?? null,
  }
  const b = await buildDoc(input, typeof ch.delivery_fee === 'number' || addrChanged || who ? null : d.pricing.delivery_km)
  if (!b.ok) return b

  if (d.status === 'draft') {
    const { data, error } = await supabase.from('shop_docs').update(b.built.row).eq('id', d.id).eq('status', 'draft').select('*').maybeSingle()
    if (error || !data) return { ok: false, error: 'Could not update the draft (was it just approved?).' }
    return { ok: true, doc: normalize(data) }
  }
  const r = await insertDraft(d.kind, b.built.row, d.from_doc_id ?? null)
  if (r.ok) await supabase.from('shop_docs').update({ status: 'rejected', decided_by: `replaced by ${r.doc.code}` }).eq('id', d.id)
  return r
}

const normalize = (d: any): ShopDoc => ({ ...d, items: Array.isArray(d.items) ? d.items : [] })

export async function getDoc(code: string): Promise<ShopDoc | null> {
  const { data } = await supabase.from('shop_docs').select('*').eq('code', code.toUpperCase()).maybeSingle()
  return data ? normalize(data) : null
}
export async function getDocById(id: number): Promise<ShopDoc | null> {
  const { data } = await supabase.from('shop_docs').select('*').eq('id', id).maybeSingle()
  return data ? normalize(data) : null
}

// Owner tapped ✅. An invoice also goes into Cash In as unpaid.
export async function approveDoc(id: number, by: string): Promise<ShopDoc | null> {
  const { data } = await supabase.from('shop_docs')
    .update({ status: 'approved', approved_at: new Date().toISOString(), decided_by: by })
    .eq('id', id).eq('status', 'draft').select('*').maybeSingle()
  if (!data) return null
  const doc = normalize(data)
  if (doc.kind === 'invoice') {
    const who = doc.company || doc.customer
    const { data: ci } = await supabase.from('records').insert({
      category: 'cash_in', status: 'unpaid', amount: doc.pricing.total, due_date: doc.valid_until,
      title: `Invoice ${doc.code} — ${who}`,
      notes: doc.items.map(l => `${l.qty}× ${l.name}`).join(', '),
      meta: { customer: who, invoice_code: doc.code, source: 'invoice', phone: doc.phone || undefined, line: orderLine(doc.items.map(l => ({ id: l.id, name: l.name, variant: null, qty: l.qty, units: l.qty, line_total: l.line_total }))) },
    }).select('id').single()
    if (ci?.id) { await supabase.from('shop_docs').update({ cash_in_id: ci.id }).eq('id', doc.id); doc.cash_in_id = ci.id }
  }
  if (!doc.customer_id && doc.phone) {
    const hit = (await findCustomers({ phone: doc.phone }))[0]
    let cid = hit?.id ?? null
    if (!cid) {
      const { data: c } = await supabase.from('records').insert({
        category: 'customer', status: 'active', amount: 0, title: doc.customer,
        meta: { contact_name: doc.customer, customer: doc.company || undefined, phone: doc.phone, address: doc.address || undefined, source: `${doc.kind} ${doc.code}` },
      }).select('id').single()
      cid = c?.id ?? null
    }
    if (cid) { await supabase.from('shop_docs').update({ customer_id: cid }).eq('id', doc.id); doc.customer_id = cid }
  }
  await supabase.from('activity_log').insert({
    username: 'system', action: `doc.${doc.kind}.approved`, summary: `${KIND_LABEL[doc.kind]} ${doc.code} — ${rmTxt(doc.pricing.total)} (${by})`, detail: { code: doc.code, by },
  })
  return doc
}

export async function rejectDoc(id: number, by: string): Promise<ShopDoc | null> {
  const { data } = await supabase.from('shop_docs').update({ status: 'rejected', decided_by: by })
    .eq('id', id).eq('status', 'draft').select('*').maybeSingle()
  return data ? normalize(data) : null
}

// Approved quote → a new invoice DRAFT with the same lines and prices (asks again).
export async function invoiceFromQuote(id: number): Promise<DraftResult> {
  const q = await getDocById(id)
  if (!q || q.kind !== 'quote') return { ok: false, error: 'Quote not found.' }
  const { data: existing } = await supabase.from('shop_docs').select('code,status').eq('from_doc_id', id).neq('status', 'rejected').maybeSingle()
  if (existing) return { ok: false, error: `Invoice ${existing.code} already made from this quote.` }
  return draftDoc({
    kind: 'invoice', customer: q.customer, company: q.company ?? undefined, phone: q.phone ?? undefined, address: q.address ?? undefined,
    items: q.items.map(l => ({ product: l.id, qty: l.qty })),
    delivery_fee: q.pricing.delivery_fee, extra_discount_pct: q.pricing.extra_pct, customer_id: q.customer_id,
    notes: [q.notes, `Ref: quotation ${q.code}`].filter(Boolean).join(' · '), from_doc_id: q.id,
  })
}

// Summary rows (for Telegram + the PDF).
export function docRows(p: DocPricing): { label: string; amount: number | null }[] {
  const rows: { label: string; amount: number | null }[] = [{ label: 'Subtotal', amount: p.subtotal }]
  if (p.bulk > 0) rows.push({ label: `Order discount (${p.bulk_pct}%)`, amount: -p.bulk })
  if (p.extra > 0) rows.push({ label: `Special discount (${p.extra_pct}%)`, amount: -p.extra })
  rows.push({ label: p.delivery_km !== null ? `Delivery (${p.delivery_km} km)` : 'Delivery', amount: p.delivery_fee })
  return rows
}

export function waMessage(d: ShopDoc): string {
  const first = d.customer.trim()
  const what = d.kind === 'quote'
    ? `here's your quotation ${d.code} from The Yuán Family for ${rmTxt(d.pricing.total)}${d.valid_until ? ` (valid until ${prettyDate(d.valid_until)})` : ''}`
    : `here's your invoice ${d.code} from The Yuán Family for ${rmTxt(d.pricing.total)}${d.valid_until ? `, due ${prettyDate(d.valid_until)}` : ''}. You can pay by DuitNow QR — details are in the PDF`
  return `Hi ${first}, ${what}:\n${docUrl(d)}\n\nThank you! 🙏`
}
export function waUrl(d: ShopDoc): string | null {
  const n = String(d.phone || '').replace(/\D/g, '').replace(/^0/, '60')
  if (n.length < 9) return null
  return `https://wa.me/${n}?text=${encodeURIComponent(waMessage(d))}`
}

// ------------------------------------------------------------------ PDF ----
const GREEN = rgb(0.17, 0.33, 0.21)
const GOLD = rgb(0.78, 0.62, 0.25)
const INK = rgb(0.13, 0.13, 0.13)
const MUTED = rgb(0.42, 0.42, 0.42)
const LINE = rgb(0.86, 0.84, 0.78)
const CREAM = rgb(0.98, 0.96, 0.9)

// Standard PDF fonts only cover Latin-1 (+ a few marks) — drop anything else (emoji).
const safe = (s: unknown) => String(s ?? '').replace(/[^\x20-\x7E\xA0-\xFF—–’‘“”•…]/g, '').replace(/\s+/g, ' ').trim()

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = []
  for (const para of safe(text).split(/\n/)) {
    let line = ''
    for (const w of para.split(' ')) {
      const t = line ? line + ' ' + w : w
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w } else line = t
    }
    if (line) out.push(line)
  }
  return out
}

export async function renderDocPdf(d: ShopDoc): Promise<Uint8Array> {
  const settings = await getSettings()
  const pdf = await PDFDocument.create()
  pdf.setTitle(`${KIND_LABEL[d.kind]} ${d.code} — The Yuán Family`)
  pdf.setAuthor('The Yuán Family')
  const page: PDFPage = pdf.addPage([595.28, 841.89])
  const reg = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const serif = await pdf.embedFont(StandardFonts.TimesRomanBold)
  const W = 595.28, M = 48
  const text = (s: string, x: number, y: number, size = 10, font = reg, color = INK) => page.drawText(safe(s), { x, y, size, font, color })
  const right = (s: string, xr: number, y: number, size = 10, font = reg, color = INK) => text(s, xr - font.widthOfTextAtSize(safe(s), size), y, size, font, color)

  // Header band
  page.drawRectangle({ x: 0, y: 841.89 - 118, width: W, height: 118, color: GREEN })
  page.drawRectangle({ x: 0, y: 841.89 - 122, width: W, height: 4, color: GOLD })
  text('THE YUÁN FAMILY', M, 770, 24, serif, rgb(1, 1, 1))
  text('DURYUÁN · Durian from our family orchard', M, 750, 10, reg, rgb(0.93, 0.89, 0.75))
  text('Cheras, Selangor · Instagram @theyuanfamily', M, 736, 9, reg, rgb(0.85, 0.85, 0.8))
  right(KIND_LABEL[d.kind].toUpperCase(), W - M, 768, 22, bold, rgb(1, 1, 1))
  right(d.code, W - M, 748, 11, bold, GOLD)

  if (d.status !== 'approved') {
    page.drawText(d.status === 'rejected' ? 'CANCELLED' : 'DRAFT', { x: 150, y: 330, size: 110, font: bold, color: rgb(0.85, 0.2, 0.2), opacity: 0.12, rotate: degrees(35) })
  }

  // Bill to + dates
  let y = 690
  text(d.kind === 'quote' ? 'PREPARED FOR' : 'BILL TO', M, y, 8, bold, MUTED)
  text(d.company || d.customer, M, y - 16, 12, bold)
  let by = y - 31
  if (d.company) { text(`Attn: ${d.customer}`, M, by, 10); by -= 14 }
  if (d.phone) { text(d.phone, M, by, 10); by -= 14 }
  for (const l of wrap(d.address || '', reg, 10, 260).slice(0, 3)) { text(l, M, by, 10, reg, MUTED); by -= 13 }

  const dx = 360
  const dateRow = (k: string, v: string, yy: number) => { text(k, dx, yy, 9, reg, MUTED); right(v, W - M, yy, 10, bold) }
  dateRow('Date', prettyDate(d.issue_date), y - 2)
  if (d.valid_until) dateRow(d.kind === 'quote' ? 'Valid until' : 'Due date', prettyDate(d.valid_until), y - 18)
  dateRow(d.kind === 'quote' ? 'Quotation no.' : 'Invoice no.', d.code, y - 34)

  // Items table
  y = Math.min(by, y - 50) - 22
  page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 22, color: CREAM })
  const cQty = 330, cPrice = 430, cAmt = W - M - 8
  text('ITEM', M + 8, y + 1, 8, bold, MUTED)
  right('QTY', cQty, y + 1, 8, bold, MUTED)
  right('UNIT PRICE', cPrice, y + 1, 8, bold, MUTED)
  right('AMOUNT', cAmt, y + 1, 8, bold, MUTED)
  y -= 26
  for (const l of d.items) {
    text(l.name, M + 8, y, 11, bold)
    if (l.unit) text(l.unit, M + 8, y - 13, 9, reg, MUTED)
    right(String(l.qty), cQty, y, 11)
    right(rmTxt(l.price), cPrice, y, 11)
    right(rmTxt(l.line_total), cAmt, y, 11, bold)
    y -= 32
    page.drawLine({ start: { x: M, y: y + 12 }, end: { x: W - M, y: y + 12 }, thickness: 0.6, color: LINE })
  }

  // Totals
  y -= 6
  const tx = 330
  for (const r of docRows(d.pricing)) {
    text(r.label, tx, y, 10, reg, r.amount !== null && r.amount < 0 ? GREEN : INK)
    right(r.amount === null ? 'To be confirmed' : (r.amount < 0 ? '- ' : '') + rmTxt(Math.abs(r.amount)), cAmt, y, 10, reg, r.amount !== null && r.amount < 0 ? GREEN : INK)
    y -= 17
  }
  y -= 12
  page.drawRectangle({ x: tx - 10, y: y - 10, width: W - M - tx + 10, height: 28, color: GREEN })
  text(d.pricing.delivery_fee === null ? 'TOTAL (excl. delivery)' : 'TOTAL', tx, y, 11, bold, rgb(1, 1, 1))
  right(rmTxt(d.pricing.total), cAmt, y, 13, bold, rgb(1, 1, 1))
  y -= 44

  // Notes
  const notes = [
    d.notes || '',
    d.kind === 'quote' ? `Prices follow our ${myToday().slice(0, 4)} season menu. Fresh durian is subject to harvest — we'll confirm your delivery date when you order.` : '',
  ].filter(Boolean)
  if (notes.length) {
    text('NOTES', M, y, 8, bold, MUTED); y -= 14
    for (const n of notes) for (const l of wrap(n, reg, 9.5, W - 2 * M)) { text(l, M, y, 9.5, reg, MUTED); y -= 13 }
    y -= 8
  }

  // Payment (invoice) / how to confirm (quote)
  const boxTop = Math.min(y, 250)
  const boxBottom = d.kind === 'invoice' ? 60 : boxTop - 80
  page.drawRectangle({ x: M, y: boxBottom, width: W - 2 * M, height: boxTop - boxBottom, borderColor: LINE, borderWidth: 1, color: rgb(1, 1, 1) })
  let py = boxTop - 22
  if (d.kind === 'invoice') {
    text('HOW TO PAY', M + 16, py, 9, bold, GREEN); py -= 18
    text('Scan the DuitNow QR with any banking or e-wallet app.', M + 16, py, 10); py -= 15
    if (settings.payee_name) { text(`Account name: ${settings.payee_name}`, M + 16, py, 10, bold); py -= 15 }
    text(`Reference: ${d.code}`, M + 16, py, 10, bold); py -= 15
    text(`Amount: ${rmTxt(d.pricing.total)}`, M + 16, py, 10); py -= 15
    text('Please WhatsApp us the receipt after paying. Thank you!', M + 16, py, 9.5, reg, MUTED)
    if (settings.qr_path) {
      try {
        const dl = await supabase.storage.from('shop').download(settings.qr_path)
        if (dl.data) {
          const bytes = new Uint8Array(await dl.data.arrayBuffer())
          const img = /\.png$/i.test(settings.qr_path) || (bytes[0] === 0x89 && bytes[1] === 0x50) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes)
          const h = Math.min(boxTop - 60 - 20, 170)
          const w = img.width * (h / img.height)
          page.drawImage(img, { x: W - M - 12 - w, y: 70, width: w, height: h })
        }
      } catch (e) { console.error('[DOCS] QR embed:', e) }
    }
  } else {
    text('TO CONFIRM', M + 16, py, 9, bold, GREEN); py -= 18
    for (const l of wrap(`Reply "confirm ${d.code}" on WhatsApp and we'll send your invoice with DuitNow QR payment details. Prices are held until ${d.valid_until ? prettyDate(d.valid_until) : 'the date above'}.`, reg, 10, W - 2 * M - 32)) { text(l, M + 16, py, 10); py -= 15 }
  }

  text('Thank you for supporting our family orchard.', M, 38, 9, reg, MUTED)
  right('theyuanfamily', W - M, 38, 9, bold, GOLD)
  return pdf.save()
}

// ------------------------------------------------------------- Telegram ----
const escH = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))

export function docSummary(d: ShopDoc): string {
  const who = d.company ? `${escH(d.company)} (attn ${escH(d.customer)})` : escH(d.customer)
  const lines = d.items.map(l => `• ${l.qty}× ${escH(l.name)} @ ${rmTxt(l.price)} = ${rmTxt(l.line_total)}`).join('\n')
  const rows = docRows(d.pricing).map(r => `${escH(r.label)}: ${r.amount === null ? 'to be confirmed' : (r.amount < 0 ? '−' : '') + rmTxt(Math.abs(r.amount))}`).join('\n')
  return `<b>${KIND_LABEL[d.kind]} ${d.code}</b> — ${who}${d.phone ? ` · ${escH(d.phone)}` : ''}\n${lines}\n${rows}\n<b>Total ${rmTxt(d.pricing.total)}</b>` +
    (d.valid_until ? `\n${d.kind === 'quote' ? 'Valid until' : 'Due'} ${prettyDate(d.valid_until)}` : '')
}

// 🟡 The ask: a draft goes to the owner. One tap on "✅ Confirm & send" approves it
// AND opens WhatsApp to the customer with the message + PDF link ready (owner presses send).
export async function sendDocForApproval(d: ShopDoc, opts: { amended?: boolean } = {}): Promise<void> {
  const { notifyOwner } = await import('./shop')
  const info = [
    d.customer_id ? `👤 From your customer list${d.address ? ' — address filled in' : ''}${d.pricing.delivery_km !== null ? `, delivery worked out (${d.pricing.delivery_km} km)` : ''}.` : '🆕 New customer — I’ll add them to your list once sent.',
    d.pricing.extra > 0 ? `⚠️ Includes a special ${d.pricing.extra_pct}% discount you asked for.` : '',
    d.pricing.delivery_fee === null ? `🚚 Delivery fee not set${d.address ? ' (couldn’t find that address)' : ' — no address on file'} — it will show “to be confirmed”. Tap ✏️ Amend to add one.` : '',
    !d.phone ? '📵 No phone number — tap ✏️ Amend and tell me the number so I can open WhatsApp for you.' : '',
  ].filter(Boolean).join('\n')
  const what = KIND_LABEL[d.kind].toLowerCase()
  const first = d.phone
    ? [{ text: `✅ Confirm & send to ${d.customer.trim().slice(0, 20)}`, url: sendUrl(d) } as any]
    : [{ text: '✅ Confirm — make PDF', callback_data: `qd:ok:${d.id}` }]
  await notifyOwner(
    `🟡 <b>${opts.amended ? 'Updated' : 'Draft'} ${what} — please check</b>\n${docSummary(d)}${d.address ? `\n📍 ${escH(d.address)}` : ''}\n\n${info}\n\n` +
    (d.phone ? `✅ opens WhatsApp with the ${what} ready — you just press send.` : `Menu prices + standard order discounts only.`),
    [
      first,
      [{ text: '✏️ Amend', callback_data: `qd:amd:${d.id}` }, { text: '❌ Discard', callback_data: `qd:no:${d.id}` }],
      [{ text: '👀 Preview PDF', url: docUrl(d) } as any],
    ],
  )
}

// After ✅: the final PDF link + the WhatsApp message ready for the OWNER to send.
export function approvedButtons(d: ShopDoc): any[][] {
  const rows: any[][] = [[{ text: `📄 Open ${KIND_LABEL[d.kind].toLowerCase()} PDF`, url: docUrl(d) }]]
  const wa = waUrl(d)
  if (wa) rows.push([{ text: `💬 Send to ${d.customer.trim().slice(0, 24)} on WhatsApp`, url: wa }])
  if (d.kind === 'quote') rows.push([{ text: '🧾 Customer confirmed — make invoice', callback_data: `qd:inv:${d.id}` }])
  return rows
}
