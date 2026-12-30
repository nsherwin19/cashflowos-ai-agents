// Split one day's drop-offs into trips. Pure maths, no server code.
// Each trip starts at the depot (AEON Cheras Selatan), is one way (no drive back) and
// lasts at most `limit` minutes, counting `perStop` minutes at every door.
// Fewest trips first, then the least total time.

export const TRIP_LIMIT_MIN = 90
export const STOP_MIN = 5

// drive[i][j] = minutes from point i to point j; point 0 is the depot, 1..n the stops.
// Returns trips as lists of stop indexes (0-based) in driving order.
export function splitTrips(drive: number[][], limit = TRIP_LIMIT_MIN, perStop = STOP_MIN): { stops: number[]; minutes: number }[] {
  const n = drive.length - 1
  if (n <= 0) return []
  const trips = n <= 10 ? exact(drive, n, limit, perStop) : greedy(drive, n, limit, perStop)
  return trips.map(stops => ({ stops, minutes: cost(drive, stops, perStop) })).sort((a, b) => b.stops.length - a.stops.length)
}

export function cost(drive: number[][], stops: number[], perStop = STOP_MIN): number {
  let at = 0, t = 0
  for (const s of stops) { t += drive[at][s + 1] + perStop; at = s + 1 }
  return t
}

// Up to 10 stops: the true best answer (tries every grouping and order).
function exact(drive: number[][], n: number, limit: number, perStop: number): number[][] {
  const size = 1 << n
  const best = Array.from({ length: size }, () => new Float64Array(n).fill(Infinity))
  const prev = Array.from({ length: size }, () => new Int8Array(n).fill(-1))
  for (let i = 0; i < n; i++) best[1 << i][i] = drive[0][i + 1] + perStop
  for (let m = 1; m < size; m++) for (let i = 0; i < n; i++) {
    if (best[m][i] === Infinity) continue
    for (let j = 0; j < n; j++) {
      if (m & (1 << j)) continue
      const c = best[m][i] + drive[i + 1][j + 1] + perStop, k = m | (1 << j)
      if (c < best[k][j]) { best[k][j] = c; prev[k][j] = i }
    }
  }
  const tour = new Float64Array(size).fill(Infinity), end = new Int8Array(size)
  for (let m = 1; m < size; m++) for (let i = 0; i < n; i++) if (best[m][i] < tour[m]) { tour[m] = best[m][i]; end[m] = i }
  // One stop that is too far for the limit still gets a trip of its own.
  const ok = (m: number) => tour[m] <= limit || (m & (m - 1)) === 0
  const count = new Float64Array(size).fill(Infinity), time = new Float64Array(size).fill(Infinity), pick = new Int32Array(size)
  count[0] = 0; time[0] = 0
  for (let m = 1; m < size; m++) {
    const low = m & -m
    for (let s = m; s; s = (s - 1) & m) {
      if (!(s & low) || !ok(s)) continue
      const c = count[m ^ s] + 1, t = time[m ^ s] + tour[s]
      if (c < count[m] || (c === count[m] && t < time[m])) { count[m] = c; time[m] = t; pick[m] = s }
    }
  }
  const out: number[][] = []
  for (let m = size - 1; m; m ^= pick[m]) {
    const path: number[] = []
    let s = pick[m], i = end[s]
    while (i >= 0) { path.unshift(i); const p = prev[s][i]; s ^= 1 << i; i = p }
    out.push(path)
  }
  return out
}

// More stops: start each trip at the farthest stop left, then keep adding the
// stop that costs the least extra time while it still fits.
function greedy(drive: number[][], n: number, limit: number, perStop: number): number[][] {
  const left = new Set(Array.from({ length: n }, (_, i) => i))
  const out: number[][] = []
  while (left.size) {
    const far = [...left].sort((a, b) => drive[0][b + 1] - drive[0][a + 1])[0]
    left.delete(far)
    let trip = [far]
    for (;;) {
      let bestTrip: number[] | null = null, bestCost = Infinity, who = -1
      const now = cost(drive, trip, perStop)
      for (const s of left) for (let p = 0; p <= trip.length; p++) {
        const t = [...trip.slice(0, p), s, ...trip.slice(p)], c = cost(drive, t, perStop)
        if (c <= limit && c - now < bestCost) { bestCost = c - now; bestTrip = t; who = s }
      }
      if (!bestTrip) break
      trip = bestTrip; left.delete(who)
    }
    for (let better = true; better;) { // untangle crossings
      better = false
      for (let i = 0; i < trip.length - 1; i++) for (let j = i + 1; j < trip.length; j++) {
        const t = [...trip.slice(0, i), ...trip.slice(i, j + 1).reverse(), ...trip.slice(j + 1)]
        if (cost(drive, t, perStop) < cost(drive, trip, perStop) - 1e-6) { trip = t; better = true }
      }
    }
    out.push(trip)
  }
  return out
}
