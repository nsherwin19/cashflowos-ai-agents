// 👉 This is your Cash Out tab — money going OUT, including receipts your robot
// files for you. Safe to edit the columns/labels. It reads the ONE `records`
// table, filtered to category='cash_out'. Rows with meta.auto_filed = the Vault
// agent filed them on autopilot (🟢) — we badge those so you can spot them.
// ?line= narrows everything to one business line; ?group=month groups by month.
import Link from 'next/link'
import { getRecords, rm, m, todayISO, type Rec } from '@/lib/records'
import Empty from '@/app/_components/Empty'
import Stat from '@/app/_components/Stat'
import LineFilter, { LineTag } from '@/app/_components/LineFilter'
import { dateOf, filterByLine, getLine, isLive, lineInfo, parseLine, sp, withParams } from '@/lib/lines'

export const dynamic = 'force-dynamic'

// meta.type on the monthly expense totals.
const TYPE_LABEL: Record<string, string> = { delivery: '🚚 Delivery', supply: '🌱 Supply', packaging: '📦 Packaging', refund: '↩️ Refund', other: '🧾 Other' }
const typeOf = (r: Rec) => String(r.meta?.type ?? '').toLowerCase()

// The month a spend belongs to: meta.month (YYYY-MM) if set, else its date.
const monthKey = (r: Rec) => (/^\d{4}-\d{2}$/.test(String(r.meta?.month ?? '')) ? String(r.meta.month) : dateOf(r).slice(0, 7))
const monthLabel = (k: string) => {
  if (!/^\d{4}-\d{2}$/.test(k)) return 'No date'
  const [y, mo] = k.split('-').map(Number)
  return new Date(y, mo - 1, 1).toLocaleString('en-MY', { month: 'long', year: 'numeric' })
}
const sumOf = (rs: Rec[]) => rs.reduce((s, r) => s + Number(r.amount || 0), 0)

export default async function CashOut({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [all, q] = await Promise.all([getRecords(), searchParams])
  const line = parseLine(q.line)
  const byMonth = sp(q.group) === 'month'
  const params = { line: line === 'all' ? undefined : line, group: byMonth ? 'month' : undefined }
  const rows = filterByLine(all.filter(r => r.category === 'cash_out' && isLive(r)), line)

  const total = sumOf(rows)
  // Spend so far this calendar month (by due_date / meta.month, the month the money moved).
  const monthPrefix = todayISO().slice(0, 7) // YYYY-MM
  const thisMonth = sumOf(rows.filter(r => monthKey(r) === monthPrefix))
  // How many the robot filed for you without asking (the autopilot count).
  const autoFiled = rows.filter(r => r.meta?.auto_filed).length

  // Newest spend first (most recent date at the top).
  const sorted = [...rows].sort((a, b) => dateOf(b).localeCompare(dateOf(a)))

  // Grouped view: one block per month, newest month first.
  const groups: { key: string; rows: Rec[] }[] = []
  for (const r of sorted) {
    const k = monthKey(r)
    const g = groups.find(x => x.key === k)
    if (g) g.rows.push(r)
    else groups.push({ key: k, rows: [r] })
  }
  groups.sort((a, b) => b.key.localeCompare(a.key))

  const table = (list: Rec[]) => (
    <table className="tbl">
      <thead>
        <tr>
          <th>What</th>
          <th>Type</th>
          <th>Line</th>
          <th>Status</th>
          <th>Date</th>
          <th>Amount</th>
        </tr>
      </thead>
      <tbody>
        {list.map(r => {
          const t = typeOf(r)
          return (
            <tr key={r.id}>
              <td data-label="What">
                {r.title}
                {r.meta?.auto_filed ? (
                  <span className="pill filed" style={{ marginLeft: 8 }}>🤖 auto-filed</span>
                ) : null}
              </td>
              <td data-label="Type">
                {t ? <span className="pill">{TYPE_LABEL[t] ?? t}</span> : m(r, 'category')}
              </td>
              <td data-label="Line"><LineTag k={getLine(r)} /></td>
              <td data-label="Status">
                <span className={`pill ${r.status || '—'}`}>{r.status || '—'}</span>
              </td>
              <td data-label="Date">{r.due_date || '—'}</td>
              <td data-label="Amount">{rm(r.amount)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )

  return (
    <>
      <h1 className="ph">Cash Out 🧾</h1>
      <p className="cap">
        Money going out — including receipts your robot files for you{line !== 'all' ? ` · ${lineInfo(line).label} only` : ''}.
      </p>

      <LineFilter path="/cash-out" line={line} params={params} />

      <div className="grid">
        <Stat label="Total out" value={rm(total)} />
        <Stat label="This month" value={rm(thisMonth)} />
        <Stat label="🤖 Auto-filed" value={autoFiled} />
      </div>

      {all.length === 0 ? (
        <Empty />
      ) : rows.length === 0 ? (
        line === 'all' ? <Empty label="money-out" /> : <div className="empty">No money-out for {lineInfo(line).label} yet.</div>
      ) : (
        <>
          <nav className="ord-filters view-toggle" aria-label="View">
            <Link href={withParams('/cash-out', params, { group: null })} className={byMonth ? '' : 'on'} scroll={false}>📋 List</Link>
            <Link href={withParams('/cash-out', params, { group: 'month' })} className={byMonth ? 'on' : ''} scroll={false}>📅 By month</Link>
          </nav>
          {byMonth
            ? groups.map(g => {
                // Small per-type breakdown for the month header.
                const types = Object.entries(
                  g.rows.reduce<Record<string, number>>((acc, r) => {
                    const t = typeOf(r) || 'other'
                    acc[t] = (acc[t] ?? 0) + Number(r.amount || 0)
                    return acc
                  }, {}),
                ).sort((a, b) => b[1] - a[1])
                return (
                  <section className="month-group" key={g.key}>
                    <div className="month-head">
                      <h2 className="ph2">{monthLabel(g.key)}</h2>
                      <span className="month-sum">{rm(sumOf(g.rows))}</span>
                    </div>
                    <p className="cap tight month-types">
                      {types.map(([t, v]) => `${TYPE_LABEL[t] ?? t} ${rm(v)}`).join(' · ')}
                    </p>
                    {table(g.rows)}
                  </section>
                )
              })
            : table(sorted)}
        </>
      )}
    </>
  )
}
