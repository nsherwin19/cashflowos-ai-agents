'use client'
import { useEffect, useState } from 'react'

// The one-time "set your password" page. The owner sends this link from the Admin
// tab; the person picks their own password here, so the owner never sees it.
export default function Setup() {
  const [token, setToken] = useState('')
  const [who, setWho] = useState<{ display_name: string; username: string } | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'invalid'>('loading')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token') ?? ''
    setToken(t)
    fetch(`/api/setup?token=${encodeURIComponent(t)}`)
      .then(r => r.json())
      .then(b => {
        if (b.ok) { setWho(b); setState('ready') } else setState('invalid')
      })
      .catch(() => setState('invalid'))
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (pw.length < 8) return setError('Use at least 8 characters.')
    if (pw !== pw2) return setError('The two passwords don’t match.')
    setBusy(true)
    try {
      const res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: pw }),
      })
      const b = await res.json().catch(() => ({}))
      if (res.ok && b.ok) { window.location.href = b.home || '/'; return }
      setError(b.reason === 'invalid' ? 'This link has expired or was already used. Ask the owner for a new one.' : 'Couldn’t save your password. Try again.')
    } catch {
      setError('Couldn’t reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          <img src="/icons/logo-mark.png" alt="" aria-hidden="true" />
          <span>Yuan</span>
        </div>
        {state === 'loading' ? <p className="cap">Checking your link…</p> : null}
        {state === 'invalid' ? (
          <>
            <h1 className="ph" style={{ fontSize: 18 }}>Link not valid</h1>
            <p className="cap">This link has expired or was already used. Ask the owner to send you a new one.</p>
          </>
        ) : null}
        {state === 'ready' && who ? (
          <>
            <h1 className="ph" style={{ fontSize: 18 }}>Hi {who.display_name} 👋</h1>
            <p className="cap" style={{ margin: '4px 0 16px' }}>
              Choose your password. You’ll log in with username <b>{who.username}</b>.
            </p>
            <label className="fld">
              <span>New password (8+ characters)</span>
              <input className="login-input" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} autoFocus />
            </label>
            <label className="fld">
              <span>Type it again</span>
              <input className="login-input" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} />
            </label>
            <input type="hidden" autoComplete="username" value={who.username} readOnly />
            {error ? <p className="login-error">{error}</p> : null}
            <button className="btn" type="submit" disabled={busy || !pw || !pw2} style={{ width: '100%', marginTop: 14 }}>
              {busy ? 'Saving…' : 'Save password & log in'}
            </button>
          </>
        ) : null}
      </form>
    </div>
  )
}
