// Order totals — used by BOTH the order page (to show the customer) and the
// server (which decides what they actually pay). Keep it free of server-only code.
//
// subtotal → bulk discount (whole order, e.g. 5% above RM250) → promo code
// (extra % on what's left) → + delivery fee (never discounted).

export type DiscountTier = { over: number; pct: number }
export type Promo = { code: string; pct: number; active: boolean }
export type DeliveryBand = { upto: number; fee: number }
export type DeliverySettings = { anchor: string; bands: DeliveryBand[] }

export type Pricing = {
  subtotal: number
  bulk_pct: number; bulk: number
  promo_code: string | null; promo_pct: number; promo: number
  delivery_fee: number | null; delivery_km: number | null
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

export function priceOrder(subtotal: number, tiers: DiscountTier[], promo: Promo | null, promoInput: string | null,
  delivery: { fee: number | null; km: number | null }): Pricing {
  const sub = round2(subtotal)
  const bp = bulkPct(sub, tiers)
  const bulk = round2(sub * bp / 100)
  const usePromo = promoMatches(promoInput, promo)
  const pp = usePromo ? promo!.pct : 0
  const promoAmt = round2((sub - bulk) * pp / 100)
  const fee = delivery.fee
  return {
    subtotal: sub, bulk_pct: bp, bulk,
    promo_code: usePromo ? promo!.code.toUpperCase() : null, promo_pct: pp, promo: promoAmt,
    delivery_fee: fee, delivery_km: delivery.km,
    total: round2(sub - bulk - promoAmt + (fee ?? 0)),
  }
}

// Rows for a receipt-style summary (discounts negative).
export function pricingRows(p: Pricing): { label: string; amount: number }[] {
  const rows: { label: string; amount: number }[] = []
  if (p.bulk) rows.push({ label: `Bulk discount ${p.bulk_pct}%`, amount: -p.bulk })
  if (p.promo) rows.push({ label: `Promo ${p.promo_code} ${p.promo_pct}%`, amount: -p.promo })
  if (p.delivery_fee !== null) rows.push({ label: `Delivery${p.delivery_km !== null ? ` (${p.delivery_km.toFixed(1)} km)` : ''}`, amount: p.delivery_fee })
  return rows
}
