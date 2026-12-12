import type { Rec } from './records'

// 👉 The business lines. Every money row (cash_in / cash_out) and every season
//    price (product) can carry meta.line = one of these keys. Rows without a
//    known line count as "Other / unassigned". Pure data + functions (no secrets),
//    so it is safe in server and client code.

export type LineKey = 'duryuan' | 'passionfruit' | 'honey' | 'goldenbox'
export type LineOrOther = LineKey | 'other'
export type LineFilter = LineOrOther | 'all'

export type Line = { key: LineOrOther; label: string; short: string; emoji: string; color: string; tint: string }

export const LINES: Line[] = [
  { key: 'duryuan', label: 'Duryuan 🍈', short: 'Duryuan', emoji: '🍈', color: 'var(--mint-deep)', tint: 'var(--mint)' },
  { key: 'passionfruit', label: 'Passionfruit', short: 'Passionfruit', emoji: '💜', color: 'var(--lav-deep)', tint: 'var(--lav)' },
  { key: 'honey', label: 'Honey / Jam', short: 'Honey', emoji: '🍯', color: 'var(--honey)', tint: '#FFE7A3' },
  { key: 'goldenbox', label: 'Golden Box / Mooncake', short: 'Golden Box', emoji: '🥮', color: 'var(--pink-deep)', tint: 'var(--pink)' },
]
export const OTHER_LINE: Line = { key: 'other', label: 'Other / unassigned', short: 'Other', emoji: '📦', color: 'var(--ink-faint)', tint: 'var(--soft)' }
// The real lines plus "Other", in display order.
export const ALL_LINES: Line[] = [...LINES, OTHER_LINE]

const KEYS = new Set<string>(LINES.map(l => l.key))
export const lineInfo = (k: LineOrOther): Line => ALL_LINES.find(l => l.key === k) ?? OTHER_LINE

// Shop orders (meta.source='shop') may not carry meta.line yet — guess it from
// what was bought. First matching rule wins.
const SHOP_RULES: [RegExp, LineKey][] = [
  [/durian|duryuan|royale|taster|mangosteen|pulasan|rambutan|musang/i, 'duryuan'],
  [/passion/i, 'passionfruit'],
  [/honey|\bjams?\b/i, 'honey'],
  [/mooncake|golden\s*box/i, 'goldenbox'],
]

// Which line a record belongs to.
export function getLine(r: Pick<Rec, 'title' | 'notes' | 'meta'>): LineOrOther {
  const raw = String(r.meta?.line ?? '').trim().toLowerCase()
  if (KEYS.has(raw)) return raw as LineKey
  if (!raw && r.meta?.source === 'shop') {
    let items = ''
    try { items = r.meta?.items ? JSON.stringify(r.meta.items) : '' } catch { items = '' }
    const text = `${r.title ?? ''} ${r.notes ?? ''} ${items}`
    for (const [re, key] of SHOP_RULES) if (re.test(text)) return key
  }
  return 'other'
}

// Read the ?line= search param. Anything unknown means "all".
export function parseLine(v: string | string[] | undefined): LineFilter {
  const s = String(Array.isArray(v) ? v[0] : v ?? '').toLowerCase()
  return s === 'other' || KEYS.has(s) ? (s as LineOrOther) : 'all'
}

// Keep only the rows of the chosen line ('all' keeps everything).
export function filterByLine<T extends Pick<Rec, 'title' | 'notes' | 'meta'>>(rows: T[], line: LineFilter): T[] {
  return line === 'all' ? rows : rows.filter(r => getLine(r) === line)
}

// Money rows that were taken back (e.g. a rejected shop order) are archived —
// they should not count towards any money figure.
export const isLive = (r: Pick<Rec, 'status'>) => (r.status || '').toLowerCase() !== 'archived'

// The date a row "happened": due_date, else when it was saved. YYYY-MM-DD.
export const dateOf = (r: Pick<Rec, 'due_date' | 'created_at'>) => String(r.due_date || r.created_at || '').slice(0, 10)

// ── ?period= for the Performance card: 'all' or a 4-digit year ──────────────
export type Period = 'all' | `${number}`
export function parsePeriod(v: string | string[] | undefined, fallback: Period = 'all'): Period {
  const s = String(Array.isArray(v) ? v[0] : v ?? '')
  if (s === 'all') return 'all'
  if (/^\d{4}$/.test(s)) return s as Period
  return fallback
}
export const inPeriod = (r: Pick<Rec, 'due_date' | 'created_at'>, p: Period) => p === 'all' || dateOf(r).startsWith(p)

// Build a link to the same page with some search params changed (null = remove).
// Default values are dropped so links stay short.
export function withParams(
  path: string,
  current: Record<string, string | undefined>,
  changes: Record<string, string | null>,
): string {
  const next: Record<string, string> = {}
  for (const [k, v] of Object.entries(current)) if (v) next[k] = v
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === '') delete next[k]
    else next[k] = v
  }
  const qs = new URLSearchParams(next).toString()
  return qs ? `${path}?${qs}` : path
}

// One-word param reader for Next's searchParams.
export const sp = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined
