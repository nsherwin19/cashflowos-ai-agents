'use client'
import { useState, useTransition } from 'react'
import { createPerson, updateAccess, setActive, newPasswordLink, setBriefPrefs, sendTestBrief, checkBotAddress, pointBotHere, type AdminResult } from './actions'

export type PersonView = {
  id: number
  display_name: string
  username: string
  role: 'owner' | 'staff'
  active: boolean
  isMe: boolean
  checked: string[]
  summary: string
  status: 'active' | 'invited' | 'off'
  lastSeen: string
  briefOptIn: boolean
  telegramId: string
}
type G = { key: string; label: string }

const STAFF_DEFAULT = ['customers', 'tasks', 'vault']

// The set-password link box: copy it, or send it straight to WhatsApp.
function LinkBox({ r, name }: { r: AdminResult; name?: string }) {
  const [copied, setCopied] = useState(false)
  if (!r.link) return <p className={r.ok ? 'note ok' : 'note err'}>{r.message}</p>
  const msg = `Hi${name ? ' ' + name : ''}! Here's your link to set your password for the Yuan app: ${r.link}`
  return (
    <div className="note ok">
      <p style={{ margin: '0 0 8px' }}>{r.message}</p>
      <div className="linkbox">
        <input readOnly value={r.link} onFocus={e => e.currentTarget.select()} />
        <button
          type="button"
          className="btn sm"
          onClick={async () => { await navigator.clipboard.writeText(r.link!); setCopied(true) }}
        >
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
        <a className="btn sm ghost" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">
          WhatsApp
        </a>
      </div>
    </div>
  )
}

function AccessBoxes({ grantable, checked, setChecked, disabled }: { grantable: G[]; checked: string[]; setChecked: (v: string[]) => void; disabled?: boolean }) {
  return (
    <div className="checks">
      {grantable.map(g => (
        <label key={g.key} className={`chk${g.key === 'money' ? ' money' : ''}`}>
          <input
            type="checkbox"
            disabled={disabled}
            checked={disabled || checked.includes(g.key)}
            onChange={e => setChecked(e.target.checked ? [...checked, g.key] : checked.filter(k => k !== g.key))}
          />
          <span>{g.label}</span>
        </label>
      ))}
    </div>
  )
}

export function AddPerson({ grantable }: { grantable: G[] }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [role, setRole] = useState<'staff' | 'owner'>('staff')
  const [checked, setChecked] = useState<string[]>(STAFF_DEFAULT)
  const [result, setResult] = useState<AdminResult | null>(null)
  const [pending, start] = useTransition()

  const suggest = (n: string) => n.toLowerCase().trim().replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').slice(0, 30)

  if (!open) {
    return (
      <button className="btn" style={{ marginBottom: 14 }} onClick={() => { setOpen(true); setResult(null) }}>
        + Add a person
      </button>
    )
  }

  return (
    <div className="pcard editing">
      <p className="pc-title">Add a person</p>
      {result?.ok ? (
        <>
          <LinkBox r={result} name={name} />
          <button className="btn ghost sm" onClick={() => { setOpen(false); setName(''); setUsername(''); setChecked(STAFF_DEFAULT); setRole('staff'); setResult(null) }}>
            Done
          </button>
        </>
      ) : (
        <form
          onSubmit={e => {
            e.preventDefault()
            start(async () => setResult(await createPerson({ display_name: name, username, role, checked })))
          }}
        >
          <div className="frow">
            <label className="fld">
              <span>Name</span>
              <input className="login-input" value={name} onChange={e => { setName(e.target.value); if (!username || username === suggest(name)) setUsername(suggest(e.target.value)) }} placeholder="e.g. Mei Ling" autoFocus />
            </label>
            <label className="fld">
              <span>Username (what they log in with)</span>
              <input className="login-input" value={username} onChange={e => setUsername(e.target.value.toLowerCase())} placeholder="e.g. mei" autoCapitalize="none" />
            </label>
          </div>
          <label className="fld">
            <span>Role</span>
            <select className="login-input" value={role} onChange={e => setRole(e.target.value as 'staff' | 'owner')}>
              <option value="staff">Staff — only the tabs ticked below</option>
              <option value="owner">Owner — everything, including Admin</option>
            </select>
          </label>
          {role === 'staff' ? (
            <>
              <p className="fld-label">What they can use</p>
              <AccessBoxes grantable={grantable} checked={checked} setChecked={setChecked} />
            </>
          ) : null}
          {result && !result.ok ? <p className="note err">{result.message}</p> : null}
          <div className="btnrow" style={{ marginTop: 12 }}>
            <button className="btn" type="submit" disabled={pending || !name || !username}>{pending ? 'Adding…' : 'Add & get their link'}</button>
            <button className="btn ghost" type="button" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}

export function PersonCard({ p, grantable }: { p: PersonView; grantable: G[] }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(p.display_name)
  const [role, setRole] = useState(p.role)
  const [checked, setChecked] = useState(p.checked)
  const [result, setResult] = useState<AdminResult | null>(null)
  const [pending, start] = useTransition()

  const run = (fn: () => Promise<AdminResult>, close = false) =>
    start(async () => { const r = await fn(); setResult(r); if (r.ok && close) setEditing(false) })

  const statusPill = p.status === 'off' ? <span className="pill rejected">Switched off</span>
    : p.status === 'invited' ? <span className="pill pending">Waiting to set password</span>
    : <span className="pill done">Active</span>

  return (
    <div className={`pcard${p.active ? '' : ' off'}${editing ? ' editing' : ''}`}>
      <div className="pc-top">
        <span className="avatar" aria-hidden="true">{p.display_name.charAt(0).toUpperCase()}</span>
        <div className="pc-who">
          <p className="pc-title">
            {p.display_name}{p.isMe ? ' (you)' : ''} <span className={`role ${p.role}`}>{p.role === 'owner' ? 'Owner' : 'Staff'}</span>
          </p>
          <p className="pc-sub">@{p.username} · last seen {p.lastSeen}</p>
        </div>
        <div className="pc-status">{statusPill}</div>
      </div>

      {!editing ? (
        <>
          <p className="pc-access"><b>Can use:</b> {p.summary}</p>
          <div className="btnrow wrap">
            <button className="btn sm ghost" onClick={() => { setEditing(true); setResult(null) }}>Edit access</button>
            {p.active ? (
              <button className="btn sm ghost" disabled={pending} onClick={() => run(() => newPasswordLink(p.id))}>New password link</button>
            ) : null}
            {!p.isMe ? (
              p.active ? (
                <button className="btn sm danger" disabled={pending} onClick={() => { if (confirm(`Switch off ${p.display_name}? They'll be logged out straight away. Their history is kept.`)) run(() => setActive(p.id, false)) }}>
                  Switch off
                </button>
              ) : (
                <button className="btn sm" disabled={pending} onClick={() => run(() => setActive(p.id, true))}>Switch on</button>
              )
            ) : null}
            <a className="btn sm ghost" href={`/admin?who=${p.id}`}>Their changes</a>
          </div>
          {result ? <LinkBox r={result} name={p.display_name} /> : null}
          {!p.isMe && p.active ? <BriefPrefs p={p} /> : null}
        </>
      ) : (
        <form onSubmit={e => { e.preventDefault(); run(() => updateAccess(p.id, { display_name: name, role, checked }), true) }}>
          <div className="frow">
            <label className="fld">
              <span>Name</span>
              <input className="login-input" value={name} onChange={e => setName(e.target.value)} />
            </label>
            <label className="fld">
              <span>Role</span>
              <select className="login-input" value={role} disabled={p.isMe} onChange={e => setRole(e.target.value as 'staff' | 'owner')}>
                <option value="staff">Staff</option>
                <option value="owner">Owner</option>
              </select>
            </label>
          </div>
          <p className="fld-label">{role === 'owner' ? 'Owners can use everything.' : 'What they can use'}</p>
          <AccessBoxes grantable={grantable} checked={checked} setChecked={setChecked} disabled={role === 'owner'} />
          {result && !result.ok ? <p className="note err">{result.message}</p> : null}
          <div className="btnrow" style={{ marginTop: 12 }}>
            <button className="btn" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
            <button className="btn ghost" type="button" onClick={() => { setEditing(false); setName(p.display_name); setRole(p.role); setChecked(p.checked) }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}

// The per-person "gets the 9am brief" switch + the Telegram ID it goes to.
function BriefPrefs({ p }: { p: PersonView }) {
  const [on, setOn] = useState(p.briefOptIn)
  const [tg, setTg] = useState(p.telegramId)
  const [result, setResult] = useState<AdminResult | null>(null)
  const [pending, start] = useTransition()
  const dirty = on !== p.briefOptIn || tg !== p.telegramId
  return (
    <div style={{ marginTop: 10 }}>
      <div className="btnrow wrap" style={{ alignItems: 'center' }}>
        <label className="chk">
          <input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} />
          <span>☀️ Gets the 9am brief (deliveries + leads)</span>
        </label>
        <input
          className="login-input"
          style={{ maxWidth: 170 }}
          inputMode="numeric"
          placeholder="Telegram ID (digits)"
          value={tg}
          onChange={e => setTg(e.target.value.replace(/\D/g, ''))}
        />
        <button className="btn sm" disabled={pending || !dirty} onClick={() => start(async () => setResult(await setBriefPrefs(p.id, { opt_in: on, telegram_user_id: tg })))}>
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>
      {result ? <p className={result.ok ? 'note ok' : 'note err'}>{result.message}</p> : null}
    </div>
  )
}

// Owner-only: send today's brief to yourself right now, marked 🧪 TEST.
export function TestBriefButton() {
  const [result, setResult] = useState<AdminResult | null>(null)
  const [pending, start] = useTransition()
  return (
    <div style={{ margin: '0 0 14px' }}>
      <button className="btn" disabled={pending} onClick={() => start(async () => setResult(await sendTestBrief()))}>
        {pending ? 'Sending…' : '🧪 Send test brief now'}
      </button>
      {result ? <p className={result.ok ? 'note ok' : 'note err'}>{result.message}</p> : null}
    </div>
  )
}

// Owner-only: see where the Telegram bot sends messages, and move it to the
// address you're on right now (e.g. after renaming the app's web address).
export function BotAddress() {
  const [result, setResult] = useState<AdminResult | null>(null)
  const [pending, start] = useTransition()
  return (
    <div style={{ margin: '0 0 14px' }}>
      <button className="btn ghost" disabled={pending} onClick={() => start(async () => setResult(await checkBotAddress()))}>
        🤖 Check bot address
      </button>{' '}
      <button
        className="btn ghost"
        disabled={pending}
        onClick={() => {
          if (!confirm('Point the Telegram bot to the address you are on now?')) return
          start(async () => setResult(await pointBotHere()))
        }}
      >
        📍 Point bot to this address
      </button>
      {result ? <p className={result.ok ? 'note ok' : 'note err'}>{result.message}</p> : null}
    </div>
  )
}
