import { getRecords, getFunnel, rm, type Rec } from '@/lib/records'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/users'
import { canSeeMoney, canUse } from '@/lib/perms'
import FunnelBar from '@/app/_components/FunnelBar'
import Stat from '@/app/_components/Stat'
import OrchardWorld from '@/app/_components/world/OrchardWorld'
import type { WorldSign } from '@/app/_components/world/World'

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

export default async function Dashboard() {
  const [rows, waiting, me] = await Promise.all([getRecords(), proposedCount(), getCurrentUser()])
  const money = !!me && canSeeMoney(me)
  const approvals = !!me && canUse(me, 'approvals')
  const funnel = getFunnel(rows)

  // ── The Money row ───────────────────────────────────────────────
  const sum = (cat: string, statuses?: string[]) =>
    rows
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
    const tot = (cat: string) => rows.filter(r => r.category === cat && monthOf(r) === key).reduce((s, r) => s + Number(r.amount || 0), 0)
    return { key, label: d.toLocaleString('en-MY', { month: 'short' }), in: tot('cash_in'), out: tot('cash_out') }
  })
  const peak = Math.max(1, ...months.flatMap(m => [m.in, m.out]))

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
    can('customers') ? { key: 'customers', title: 'Customers', value: String(customers.length), href: '/customers', ico: '🏡' } : null,
    can('tasks') ? { key: 'tasks', title: 'Tasks', value: `${openTasks} open`, href: '/tasks', ico: '🌀' } : null,
    approvals ? { key: 'approvals', title: 'Needs your YES', value: String(waiting), href: '/approvals', ico: '📮', alert: waiting > 0 } : null,
  ] as (WorldSign | null)[]).filter((x): x is WorldSign => !!x)

  return (
    <div className="dash">
      <OrchardWorld
        signs={signs}
        name={nickname}
        hello={`${hello}${first ? `, ${first}` : ''}!`}
        sub={money ? 'Welcome to your orchard — tap a building to open it.' : 'Here’s how the orchard business is moving.'}
      />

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
            <div className="panel-head lav"><span>Cash In vs Cash Out · last 6 months</span></div>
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

      {money ? <FunnelBar funnel={funnel} /> : null}
    </div>
  )
}
