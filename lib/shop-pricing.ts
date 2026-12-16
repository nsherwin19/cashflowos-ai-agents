// Order totals — used by BOTH the order page (to show the customer) and the
// server (which decides what they actually pay). Keep it free of server-only code.
//
// subtotal → bulk discount (whole order, e.g. 5% above RM250) → promo code
// (extra % on what's left) → + delivery fee. The delivery fee comes from the
// distance band, lowered by a delivery offer when the order (after discounts) is big
// enough, e.g. above RM200: free within 10 km, RM10 off further out.

export type DiscountTier = { over: number; pct: number }
export type Promo = { code: string; pct: number; active: boolean }
export type DeliveryBand = { upto: number; fee: number }
// Delivery offer: orders above `over` pay fees[i] for band i (bands sorted by distance).
export type DeliveryOffer = { over: number; fees: number[] }
export type DeliverySettings = { anchor: string; bands: DeliveryBand[]; offers?: DeliveryOffer[] }

export type Pricing = {
  subtotal: number
  bulk_pct: number; bulk: number
  promo_code: string | null; promo_pct: number; promo: number
  delivery_fee: number | null; delivery_km: number | null
  delivery_base?: number | null  // the band's normal fee, when an offer lowered it
  delivery_offer?: number | null // the offer's 'above RM…'
  total: number
}

export const round2 = (n: number) => Math.round(n * 100) / 100

export function bulkPct(subtotal: number, tiers: DiscountTier[]): number {
  let pct = 0
  for (const t of tiers) if (subtotal > t.over && t.pct > pct) pct = t.pct
  return pct
}

export function promoMatches(input: string | null | undefined, promo: Promo | null): boolean {
  if (!promo?.active || !promo.code || !input) return false
  return input.trim().toUpperCase() === promo.code.trim().toUpperCase()
}

// Several secret codes can be live at once (e.g. one for returning customers, one for a
// partner group). Returns the active code the customer typed, or null.
export function findPromo(input: string | null | undefined, promos: Promo[]): Promo | null {
  return promos.find(p => promoMatches(input, p)) ?? null
}

// Fee for a driving distance. null = outside the delivery area.
export function deliveryFee(km: number, bands: DeliveryBand[]): number | null {
  const sorted = [...bands].sort((a, b) => a.upto - b.upto)
  for (const b of sorted) if (km <= b.upto) return b.fee
  return null
}
export const maxKm = (bands: DeliveryBand[]) => Math.max(0, ...bands.map(b => b.upto))

// Fee after the best delivery offer for an order of `goods` (after discounts).
export function offerFee(km: number, goods: number, d: { bands: DeliveryBand[]; offers?: DeliveryOffer[] }): { fee: number; base: number; over: number | null } | null {
  const sorted = [...d.bands].sort((a, b) => a.upto - b.upto)
  const i = sorted.findIndex(b => km <= b.upto)
  if (i < 0) return null
  const base = sorted[i].fee
  let fee = base, over: number | null = null
  for (const o of d.offers ?? []) {
    const f = o.fees[i]
    if (goods > o.over && typeof f === 'number' && f < fee) { fee = f; over = o.over }
  }
  return { fee, base, over }
}

// The next offer that would lower this fee: "add RM x more for …".
export function nextOffer(km: number, goods: number, d: { bands: DeliveryBand[]; offers?: DeliveryOffer[] }): { over: number; fee: number } | null {
  const now = offerFee(km, goods, d)
  if (!now || now.fee === 0) return null
  const sorted = [...d.bands].sort((a, b) => a.upto - b.upto)
  const i = sorted.findIndex(b => km <= b.upto)
  const better = (d.offers ?? []).filter(o => o.over >= goods && typeof o.fees[i] === 'number' && o.fees[i] < now.fee).sort((a, b) => a.over - b.over)[0]
  return better ? { over: better.over, fee: better.fees[i] } : null
}

export function priceOrder(subtotal: number, tiers: DiscountTier[], promo: Promo | null, promoInput: string | null,
  delivery: { fee: number | null; km: number | null }, rules?: { bands: DeliveryBand[]; offers?: DeliveryOffer[] }): Pricing {
  const sub = round2(subtotal)
  const bp = bulkPct(sub, tiers)
  const bulk = round2(sub * bp / 100)
  const usePromo = promoMatches(promoInput, promo)
  const pp = usePromo ? promo!.pct : 0
  const promoAmt = round2((sub - bulk) * pp / 100)
  let fee = delivery.fee, base: number | null = null, over: number | null = null
  if (fee !== null && delivery.km !== null && rules) {
    const o = offerFee(delivery.km, round2(sub - bulk - promoAmt), rules)
    if (o) { fee = o.fee; if (o.fee < o.base) { base = o.base; over = o.over } }
  }
  return {
    subtotal: sub, bulk_pct: bp, bulk,
    promo_code: usePromo ? promo!.code.toUpperCase() : null, promo_pct: pp, promo: promoAmt,
    delivery_fee: fee, delivery_km: delivery.km, delivery_base: base, delivery_offer: over,
    total: round2(sub - bulk - promoAmt + (fee ?? 0)),
  }
}

// Rows for a receipt-style summary (discounts negative).
export function pricingRows(p: Pricing): { label: string; amount: number }[] {
  const rows: { label: string; amount: number }[] = []
  if (p.bulk) rows.push({ label: `Bulk discount ${p.bulk_pct}%`, amount: -p.bulk })
  if (p.promo) rows.push({ label: `Promo ${p.promo_code} ${p.promo_pct}%`, amount: -p.promo })
  if (p.delivery_fee !== null) {
    const km = p.delivery_km !== null ? ` (${p.delivery_km.toFixed(1)} km)` : ''
    const deal = p.delivery_base != null && p.delivery_base > p.delivery_fee
      ? ` — ${p.delivery_fee === 0 ? 'FREE' : `RM${round2(p.delivery_base - p.delivery_fee)} off`}, order above RM${p.delivery_offer}` : ''
    rows.push({ label: `Delivery${km}${deal}`, amount: p.delivery_fee })
  }
  return rows
}
