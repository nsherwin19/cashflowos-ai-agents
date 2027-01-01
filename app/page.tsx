import Link from 'next/link'
import { getRecords, getFunnel, rm, type Rec } from '@/lib/records'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/users'
import { canSeeMoney, canUse } from '@/lib/perms'
import FunnelBar from '@/app/_components/FunnelBar'
import Stat from '@/app/_components/Stat'
import OrchardWorld from '@/app/_components/world/OrchardWorld'
import type { WorldSign } from '@/app/_components/world/World'
import { SeasonSplit } from '@/app/expenses/SeasonSplit'
import { money as spentMoney, seasonTotals } from '@/lib/expense-types'
import LineFilter from '@/app/_components/LineFilter'
import { ALL_LINES, filterByLine, getLine, inPeriod, isLive, lineInfo, parseLine, parsePeriod, withParams, type LineOrOther } from '@/lib/lines'

export const dynamic = 'force-dynamic'

// Count of proposals still waiting on a human YES — the 🙋 number. Guarded so an
// unconfigured/placeholder Supabase returns 0 instantly instead of hanging.
async function proposedCount(): Promise<number> {
  if (!supabaseConfigured) return 0
  const { count, error } = await supabase
    .from('agent_actions')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'proposed')
  if (error) return 0
  return count ?? 0
}

// The record's money date: meta.date if set, else when it was saved.
const monthOf = (r: Rec) => String(r.meta?.date || r.due_date || r.created_at || '').slice(0, 7)

type SP = Promise<Record<string, string | string[] | undefined>>

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const [rows, waiting, me, q] = await Promise.all([getRecords(), proposedCount(), getCurrentUser(), searchParams])
  const money = !!me && canSeeMoney(me)
  // ?line= narrows every money figure on this page; ?period= drives the Performance card.
  const line = parseLine(q.line)
  const thisYear = String(new Date().getFullYear())
  const lastYear = String(new Date().getFullYear() - 1)
  const period = parsePeriod(q.period, 'all')
  const params = { line: line === 'all' ? undefined : line, period: period === 'all' ? undefined : period }
  // Live money rows (archived = taken back) of the chosen line.
  const moneyRows = filterByLine(rows.filter(r => (r.category === 'cash_in' || r.category === 'cash_out') && isLive(r)), line)
  const approvals = !!me && canUse(me, 'approvals')
  const funnel = getFunnel(rows)
  const spent = seasonTotals(rows) // durian season costs: packaging, delivery, others

  // ── The Money row ───────────────────────────────────────────────
  const sum = (cat: string, statuses?: string[]) =>
    moneyRows
      .filter(r => r.category === cat && (!statuses || statuses.includes((r.status || '').toLowerCase())))
      .reduce((s, r) => s + Number(r.amount || 0), 0)
  const cashIn = sum('cash_in')
  const cashOut = sum('cash_out')
  const net = cashIn - cashOut
  // "Who owes me" = money-in that hasn't landed yet (waiting / overdue / unpaid).
  const owed = sum('cash_in', ['waiting', 'overdue', 'unpaid', 'pending'])

  // ── Last 6 months, Cash In vs Cash Out ─────────────────────────
  const now = new Date()
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const tot = (cat: string) => moneyRows.filter(r => r.category === cat && monthOf(r) === key).reduce((s, r) => s + Number(r.amount || 0), 0)
    return { key, label: d.toLocaleString('en-MY', { month: 'short' }), in: tot('cash_in'), out: tot('cash_out') }
  })
  const peak = Math.max(1, ...months.flatMap(m => [m.in, m.out]))

  // ── Performance by line (period-aware, all lines side by side) ─────────
  const perf = ALL_LINES.map(l => {
    const mine = rows.filter(r => isLive(r) && inPeriod(r, period) && getLine(r) === l.key)
    const sales = mine.filter(r => r.category === 'cash_in')
    const costs = mine.filter(r => r.category === 'cash_out').reduce((s, r) => s + Number(r.amount || 0), 0)
    const salesSum = sales.reduce((s, r) => s + Number(r.amount || 0), 0)
    return { line: l, sales: salesSum, costs, profit: salesSum - costs, orders: sales.length }
  }).filter(p => p.line.key !== 'other' || p.sales || p.costs || p.orders)
  const perfTotal = perf.reduce(
    (t, p) => ({ sales: t.sales + p.sales, costs: t.costs + p.costs, profit: t.profit + p.profit, orders: t.orders + p.orders }),
    { sales: 0, costs: 0, profit: 0, orders: 0 },
  )
  const perfPeak = Math.max(1, ...perf.map(p => p.sales))
  const periods = [
    { key: thisYear, label: 'This year' },
    { key: lastYear, label: lastYear },
    { key: 'all', label: 'All time' },
  ]
  const periodLabel = period === 'all' ? 'all time' : period === thisYear ? 'this year' : period

  // ── Customer book ring ─────────────────────────────────────────
  const customers = rows.filter(r => r.category === 'customer' && r.status !== 'archived')
  const withAddr = customers.filter(r => String(r.meta?.address ?? '').trim()).length
  const pct = customers.length ? Math.round((withAddr / customers.length) * 100) : 0
  const openTasks = rows.filter(r => r.category === 'task' && (r.status || '').toLowerCase() !== 'done').length

  // Friendly hello in Malaysia time.
  const hour = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kuala_Lumpur' }))
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const first = (me?.display_name || '').split(' ')[0]
  // What the mascot calls each person (username → nickname). Others get their first name.
  const NICKNAMES: Record<string, string> = { nsherwin: 'Win' }
  const nickname = (me && NICKNAMES[me.username]) || first || 'there'

  // Signs over the orchard buildings — only for tabs this person may open;
  // money amounts only for people allowed to see money.
  const can = (k: Parameters<typeof canUse>[1]) => !!me && canUse(me, k)
  const signs = ([
    can('cash-in') ? { key: 'cash-in', title: 'Cash In', value: money ? rm(cashIn) : undefined, href: '/cash-in', ico: '💰' } : null,
    can('cash-out') ? { key: 'cash-out', title: 'Cash Out', value: money ? rm(cashOut) : undefined, href: '/cash-out', ico: '🚜' } : null,
    can('customers') ? { key: 'customers', title: 'Customers', href: '/customers', ico: '🏡' } : null,
    can('tasks') ? { key: 'tasks', title: 'Tasks', value: `${openTasks} open`, href: '/tasks', ico: '🌀' } : null,
    approvals ? { key: 'approvals', title: 'Needs your YES', value: String(waiting), href: '/approvals', ico: '📮', alert: waiting > 0 } : null,
  ] as (WorldSign | null)[]).filter((x): x is WorldSign => !!x)

  return (
    <div className="dash">
      <OrchardWorld
        signs={signs}
        name={nickname}
        hello={`${hello}${first ? `, ${first}` : ''}!`}
        sub={money ? 'Welcome to your orchard — tap an icon to peek at your numbers.' : 'Here’s how the orchard business is moving.'}
      />

      {money ? <LineFilter path="/" line={line} params={params} /> : null}

      <div className="grid">
        {money ? <Stat label="Cash In" value={rm(cashIn)} fruit="passion" /> : null}
        {money ? <Stat label="Cash Out" value={rm(cashOut)} fruit="mangosteen" /> : null}
        {money ? <Stat label="Net" value={rm(net)} fruit="durian" /> : null}
        {money ? <Stat label="Who Owes Me" value={rm(owed)} fruit="rambutan" /> : null}
        {!money ? <Stat label="Customers" value={customers.length} fruit="rambutan" /> : null}
        {!money ? <Stat label="Open tasks" value={openTasks} fruit="passion" /> : null}
        {approvals ? <Stat label="🙋 Needs your YES" value={waiting} yes={waiting > 0} href="/approvals" fruit="mangosteen" /> : null}
      </div>

      <div className="dash-cols">
        {money ? (
          <section className="panel">
            <div className="panel-head lav"><span>Cash In vs Cash Out · last 6 months{line !== 'all' ? ` · ${lineInfo(line).short}` : ''}</span></div>
            <div className="panel-body">
              <div className="bars" role="img" aria-label="Cash in and cash out for the last six months">
                {months.map(m => (
                  <div className="bar-grp" key={m.key} title={`${m.label}: in ${rm(m.in)} · out ${rm(m.out)}`}>
                    <div className="bar-pair">
                      <div className="bar-track"><div className="bar-fill in" style={{ height: `${(m.in / peak) * 100}%` }} /></div>
                      <div className="bar-track"><div className="bar-fill out" style={{ height: `${(m.out / peak) * 100}%` }} /></div>
                    </div>
                    <span className="bar-lbl">{m.label}</span>
                  </div>
                ))}
              </div>
              <div className="legend">
                <span><i style={{ background: 'var(--lav-deep)' }} />Cash In</span>
                <span><i style={{ background: 'var(--pink-deep)' }} />Cash Out</span>
              </div>
            </div>
          </section>
        ) : (
          <FunnelBar funnel={funnel} />
        )}

        <section className="panel">
          <div className="panel-head mint"><span>Customer book</span></div>
          <div className="panel-body" style={{ textAlign: 'center' }}>
            <div className="ring" style={{ background: `conic-gradient(var(--mint-deep) ${pct * 3.6}deg, var(--soft) 0)` }}>
              <div className="ring-in"><div><b>{customers.length}</b><span>customers</span></div></div>
            </div>
            <p className="cap tight">{withAddr} have a delivery address ({pct}%)</p>
          </div>
        </section>
      </div>

      {money && can('expenses') ? (
        <section className="panel">
          <div className="panel-head mint"><span>📦 Expenses · {spent.total ? spentMoney(spent.total) : 'none yet'}</span><Link href="/expenses" className="panel-link" style={{ whiteSpace: 'nowrap' }}>See all →</Link></div>
          <div className="panel-body"><SeasonSplit by={spent.by} total={spent.total} /></div>
        </section>
      ) : null}

      {money ? (
        <section className="panel perf">
          <div className="panel-head pink">
            <span>Performance by line · {periodLabel}</span>
            <nav className="perf-periods" aria-label="Period">
              {periods.map(p => (
                <Link
                  key={p.key}
                  href={withParams('/', params, { period: p.key === 'all' ? null : p.key })}
                  className={period === p.key ? 'on' : ''}
                  scroll={false}
                >
                  {p.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="panel-body perf-body">
            {perfTotal.orders === 0 && perfTotal.sales === 0 && perfTotal.costs === 0 ? (
              <p className="cap tight perf-empty">No sales or costs recorded for {periodLabel} yet — they’ll show here per line once imported.</p>
            ) : null}
            <table className="tbl perf-tbl">
              <thead>
                <tr>
                  <th>Line</th>
                  <th>Sales</th>
                  <th>Costs</th>
                  <th>Profit</th>
                  <th>Orders</th>
                </tr>
              </thead>
              <tbody>
                {perf.map(p => (
                  <tr key={p.line.key} className={line !== 'all' && line !== p.line.key ? 'dim' : line === p.line.key ? 'sel' : ''}>
                    <td data-label="Line">
                      <Link href={withParams('/', params, { line: p.line.key as LineOrOther })} className="perf-line" scroll={false}>
                        <i style={{ background: p.line.color }} aria-hidden="true" />
                        {p.line.label}
                      </Link>
                      <div className="perf-track" aria-hidden="true">
                        <div style={{ width: `${(p.sales / perfPeak) * 100}%`, background: p.line.color }} />
                      </div>
                    </td>
                    <td data-label="Sales">{rm(p.sales)}</td>
                    <td data-label="Costs">{rm(p.costs)}</td>
                    <td data-label="Profit" className={p.profit < 0 ? 'neg' : ''}>{rm(p.profit)}</td>
                    <td data-label="Orders">{p.orders}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td data-label="Total">All lines</td>
                  <td data-label="Sales">{rm(perfTotal.sales)}</td>
                  <td data-label="Costs">{rm(perfTotal.costs)}</td>
                  <td data-label="Profit" className={perfTotal.profit < 0 ? 'neg' : ''}>{rm(perfTotal.profit)}</td>
                  <td data-label="Orders">{perfTotal.orders}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}

      {money ? <FunnelBar funnel={funnel} /> : null}
    </div>
  )
}
