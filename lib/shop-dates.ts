// Delivery dates for the order page — shared by the page, the server and Apple.
// Customers pick ASAP (within 3 days) or one of the next 14 days (Malaysia time).
// Days the owner marks full (via Apple or the Orders tab) show a sold-out sticker.

export const ASAP = 'asap'
export const DAYS_AHEAD = 14
// ASAP only looks this far ahead for the nearest day with room (it promises ~3 days).
export const ASAP_SEARCH_DAYS = 7
export const ASAP_DAYS = 3
// ASAP is ALWAYS available — it can never be marked full.
export const ASAP_LABEL = 'ASAP - just feed me ❤️🔥'
const ISO = /^\d{4}-\d{2}-\d{2}$/

export const isIsoDate = (s: unknown): s is string => typeof s === 'string' && ISO.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s)

// Today's date in Malaysia, YYYY-MM-DD.
export function myToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function plusDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// First day of deliveries this season. Before it, customers can only pick
// this day onwards; from then on it's the usual tomorrow … 14 days.
export const SEASON_START = '2026-12-29'

// The earliest day a customer can get a delivery: tomorrow, but never before SEASON_START.
export function firstDay(today: string): string {
  const t = plusDays(today, 1)
  return t > SEASON_START ? t : SEASON_START
}

// True while we're still waiting for the season's first delivery day.
export const beforeSeason = (today: string) => firstDay(today) > plusDays(today, 1)

// The dates a customer can choose: 14 days starting from firstDay().
export function deliveryWindow(today: string, n = DAYS_AHEAD): string[] {
  const start = firstDay(today)
  return Array.from({ length: n }, (_, i) => plusDays(start, i))
}

// "Sat 19 Dec"
export function dayLabel(iso: string): string {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
}

// What gets saved on the order (and shown to the owner / in the 9am brief).
export function deliveryText(choice: string, today?: string): string {
  if (choice !== ASAP) return `${choice} (${dayLabel(choice)})`
  return today && beforeSeason(today)
    ? `ASAP - just feed me (within ${ASAP_DAYS} days from ${dayLabel(firstDay(today))})`
    : `ASAP - just feed me (within ${ASAP_DAYS} days)`
}

// Clean list of full days: valid dates from today on. ASAP is never full, so it's dropped.
export function cleanFull(list: unknown, today: string): string[] {
  if (!Array.isArray(list)) return []
  const out = new Set<string>()
  for (const v of list) {
    const s = String(v).trim().toLowerCase()
    if (isIsoDate(s) && s >= today) out.add(s)
  }
  return [...out].sort()
}
