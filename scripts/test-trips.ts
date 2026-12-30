// Checks lib/trips.ts: npx tsx scripts/test-trips.ts
import assert from 'node:assert'
import { splitTrips, cost } from '../lib/trips'
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const make = (n: number, spread: number) => { const p = [[0, 0], ...Array.from({ length: n }, () => [rnd() * spread - spread / 2, rnd() * spread - spread / 2])]; return p.map(a => p.map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))) }
const perms = (a: number[]): number[][] => a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]))
// brute force: every order, cut greedily at the limit
function brute(d: number[][], n: number) {
  let best = [Infinity, Infinity]
  const cuts = 1 << (n - 1)
  for (const p of perms([...Array(n).keys()])) for (let c = 0; c < cuts; c++) {
    const t: number[][] = [[]]; p.forEach((s, i) => { t[t.length - 1].push(s); if (i < n - 1 && c & (1 << i)) t.push([]) })
    if (t.some(x => x.length > 1 && cost(d, x) > 90)) continue
    const tot = t.reduce((s, x) => s + cost(d, x), 0)
    if (t.length < best[0] || (t.length === best[0] && tot < best[1])) best = [t.length, tot]
  }
  return best
}
for (let k = 0; k < 40; k++) {
  const n = 1 + (k % 6), d = make(n, 40 + (k % 5) * 25), r = splitTrips(d)
  assert.deepEqual(r.flatMap(t => t.stops).sort((a, b) => a - b), [...Array(n).keys()])
  const [c, t] = brute(d, n)
  assert.equal(r.length, c); assert.ok(Math.abs(r.reduce((s, x) => s + x.minutes, 0) - t) < 1e-6)
}
for (const n of [10, 11, 18, 24]) {
  const t0 = Date.now(), r = splitTrips(make(n, 60))
  assert.deepEqual(r.flatMap(t => t.stops).sort((a, b) => a - b), [...Array(n).keys()])
  assert.ok(r.every(t => t.minutes <= 90 || t.stops.length === 1))
  console.log(n, 'stops →', r.length, 'trips,', Date.now() - t0, 'ms')
}
console.log('trips OK')
