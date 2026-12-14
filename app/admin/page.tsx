import { supabase } from '@/lib/supabase'
import { requireOwner, type AppUser } from '@/lib/users'
import { accessSet, GRANTABLE } from '@/lib/perms'
import Stat from '@/app/_components/Stat'
import { AddPerson, PersonCard, TestBriefButton, BotAddress, type PersonView } from './AdminClient'

export const dynamic = 'force-dynamic'

type LogRow = { id: number; user_id: number | null; username: string | null; action: string; summary: string; created_at: string }

const when = (iso: string | null) => {
  if (!iso) return 'never'
  const d = new Date(iso)
  const mins = Math.round((Date.now() - d.getTime()) / 60000)
  if (mins < 2) return 'just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`
  return d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short' })
}

const time = (iso: string) =>
  new Date(iso).toLocaleString('en-MY', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' })

// The Admin tab (owner only — proxy.ts blocks everyone else, and requireOwner()
// double-checks here). People, what they can use, and who changed what.
export default async function Admin({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const me = await requireOwner()
  const { who } = await searchParams
  const whoId = who && /^\d+$/.test(who) ? Number(who) : null

  const [{ data: users }, logRes, { count: todayCount }] = await Promise.all([
    supabase.from('app_users').select('*').order('created_at', { ascending: true }),
    (whoId
      ? supabase.from('activity_log').select('*').eq('user_id', whoId)
      : supabase.from('activity_log').select('*').neq('action', 'user.login')
    ).order('created_at', { ascending: false }).limit(100),
    supabase.from('activity_log').select('id', { count: 'exact', head: true })
      .gte('created_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()),
  ])
  const people = (users ?? []) as AppUser[]
  const log = (logRes.data ?? []) as LogRow[]

  const views: PersonView[] = people.map(u => {
    const set = accessSet(u)
    return {
      id: u.id,
      display_name: u.display_name,
      username: u.username,
      role: u.role,
      active: u.active,
      isMe: u.id === me.id,
      checked: GRANTABLE.map(g => g.key as string).filter(k => set.has(k)),
      summary: u.role === 'owner' ? 'Everything' : GRANTABLE.filter(g => set.has(g.key)).map(g => g.label.replace(' (RM)', '')).join(', ') || 'Nothing yet',
      status: !u.active ? 'off' : u.password_hash ? 'active' : 'invited',
      lastSeen: when(u.last_seen_at),
      briefOptIn: !!u.brief_opt_in,
      telegramId: u.telegram_user_id ? String(u.telegram_user_id) : '',
    }
  })

  const active = people.filter(u => u.active && u.password_hash).length
  const invited = people.filter(u => u.active && !u.password_hash).length
  const off = people.filter(u => !u.active).length
  const filterName = whoId ? people.find(p => p.id === whoId)?.display_name : null

  return (
    <>
      <h1 className="ph">Admin</h1>
      <p className="cap">Who can log in, what each person can use, and who changed what.</p>
      {me.role === 'owner' ? <TestBriefButton /> : null}
      {me.role === 'owner' ? <BotAddress /> : null}

      <div className="grid">
        <Stat label="People" value={people.length} ico="👥" />
        <Stat label="Active" value={active} ico="✅" />
        <Stat label="Waiting to set password" value={invited} ico="✉️" />
        <Stat label="Switched off" value={off} ico="⛔" />
        <Stat label="Changes today" value={todayCount ?? 0} ico="📝" />
      </div>

      <div className="admin-cols">
        <section className="panel">
          <div className="panel-head lav">
            <span>People</span>
          </div>
          <div className="panel-body">
            <AddPerson grantable={GRANTABLE.map(g => ({ key: g.key as string, label: g.label }))} />
            {views.map(v => (
              <PersonCard key={v.id} p={v} grantable={GRANTABLE.map(g => ({ key: g.key as string, label: g.label }))} />
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head pink">
            <span>Who changed what{filterName ? ` · ${filterName}` : ''}</span>
            {whoId ? <a href="/admin" className="panel-link">Show everyone</a> : null}
          </div>
          <div className="panel-body">
            {log.length === 0 ? (
              <p className="cap" style={{ margin: 0 }}>Nothing yet. Changes people make (customers added, tasks ticked, receipts uploaded, access changed) show up here.</p>
            ) : (
              <ul className="activity">
                {log.map(l => {
                  const person = people.find(p => p.id === l.user_id)
                  return (
                    <li key={l.id}>
                      <span className="avatar xs" aria-hidden="true">{(person?.display_name || l.username || '?').charAt(0).toUpperCase()}</span>
                      <div>
                        <p className="act-sum">
                          {person ? <a href={`/admin?who=${person.id}`}><b>{person.display_name}</b></a> : <b>{l.username}</b>} · {l.summary}
                        </p>
                        <p className="act-time">{time(l.created_at)}</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
