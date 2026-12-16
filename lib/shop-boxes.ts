// Daily stock pools for delivery days. Client-safe: the order page uses it to
// fade out days a basket won't fit in.
//   royale     — Royale and Taster share it: 1 Royale = 1 box, 1 Taster = ½ box
//   blackthorn — Black Thorn on its own: 1 box each
export const POOLS: Record<string, { label: string; weights: Record<string, number> }> = {
  royale: { label: 'Royale / Taster', weights: { royale: 1, taster: 0.5 } },
  blackthorn: { label: 'Black Thorn', weights: { blackthorn: 1 } },
}
export type Need = Record<string, number>

// How much of each pool a basket / order uses.
export function needOf(items: { id: string; qty: number }[]): Need {
  const out: Need = {}
  for (const [pool, { weights }] of Object.entries(POOLS)) {
    const n = items.reduce((s, l) => s + (weights[l.id] ?? 0) * (Number(l.qty) || 0), 0)
    if (n) out[pool] = n
  }
  return out
}

// "2½ boxes"
export function boxes(n: number): string {
  const whole = Math.floor(n), half = n - whole >= 0.5
  const txt = whole === 0 && half ? '½' : `${whole}${half ? '½' : ''}`
  return `${txt} box${n > 1 ? 'es' : ''}${n === 0.5 ? ' (1 Taster)' : ''}`
}

// Does a basket fit in what's left on a day? (left = per pool, only pools with a limit)
export function fits(need: Need, left: Record<string, number> | undefined): boolean {
  if (!left) return true
  return Object.entries(need).every(([p, n]) => left[p] === undefined || n <= left[p])
}
