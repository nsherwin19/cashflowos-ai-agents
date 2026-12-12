import { getRecords, getFunnel, rm, type Rec } from '@/lib/records'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { getCurrentUser } from '@/lib/users'
import { canSeeMoney, canUse } from '@/lib/perms'
import FunnelBar from '@/app/_components/FunnelBar'
import Stat from '@/app/_components/Stat'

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

  return (
    <div className="dash">
      {/* Soft orchard backdrop — fruit peeking from the edges, behind the cards. */}
      <div className="orchard" aria-hidden="true">
        <img src="/fruit/passionfruit-half.svg" className="o1" alt="" />
        <img src="/fruit/mangosteen.svg" className="o2" alt="" />
        <img src="/fruit/leaf.svg" className="o3" alt="" />
        <img src="/fruit/durian.svg" className="o4" alt="" />
        <img src="/fruit/mangosteen-open.svg" className="o5" alt="" />
        <img src="/fruit/leaf.svg" className="o6" alt="" />
        <img src="/fruit/passionfruit.svg" className="o7" alt="" />
      </div>

      <section className="hero">
        <div className="hero-text">
          <p className="hero-tag">🌱 From our orchard to your table</p>
          <h1 className="hero-h">{hello}{first ? `, ${first}` : ''}!</h1>
          <p className="hero-sub">{money ? 'Here’s the money, the river, and what needs your YES.' : 'Here’s how the orchard business is moving.'}</p>
        </div>
        <div className="hero-fruit" aria-hidden="true">
          <img src="/fruit/durian.svg" className="hf-durian" alt="" />
          <img src="/fruit/passionfruit.svg" className="hf-passion" alt="" />
          <img src="/fruit/mangosteen.svg" className="hf-mangosteen" alt="" />
          <img src="/fruit/leaf.svg" className="hf-leaf" alt="" />
        </div>
      </section>

      <div className="grid">
        {money ? <Stat label="Cash In" value={rm(cashIn)} /> : null}
        {money ? <Stat label="Cash Out" value={rm(cashOut)} /> : null}
        {money ? <Stat label="Net" value={rm(net)} /> : null}
        {money ? <Stat label="Who Owes Me" value={rm(owed)} /> : null}
        {!money ? <Stat label="Customers" value={customers.length} ico="👥" /> : null}
        {!money ? <Stat label="Open tasks" value={openTasks} /> : null}
        {approvals ? <Stat label="🙋 Needs your YES" value={waiting} yes={waiting > 0} href="/approvals" /> : null}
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
