'use client'
import { useState } from 'react'

// The login screen: username + password. Accounts are created by the owner in the
// Admin tab; each person sets their own password from a one-time link.
export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.ok) {
        window.location.href = body.home || '/'
        return
      }
      setError(
        body.reason === 'locked' ? 'Too many wrong tries. Please wait 15 minutes and try again.'
        : body.reason === 'switched_off' ? 'Your account is switched off. Ask the owner to switch it back on.'
        : body.reason === 'not_configured' ? 'The app isn’t connected to its database yet.'
        : 'Wrong username or password.',
      )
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
        <h1 className="ph" style={{ fontSize: 18 }}>Log in</h1>
        <p className="cap" style={{ margin: '4px 0 16px' }}>Use the username the owner gave you.</p>
        <label className="fld">
          <span>Username</span>
          <input
            className="login-input"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            value={username}
            onChange={e => setUsername(e.target.value)}
            autoFocus
          />
        </label>
        <label className="fld">
          <span>Password</span>
          <input
            className="login-input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
        </label>
        {error ? <p className="login-error">{error}</p> : null}
        <button className="btn" type="submit" disabled={busy || !username || !password} style={{ width: '100%', marginTop: 14 }}>
          {busy ? 'Checking…' : 'Log in'}
        </button>
        <p className="cap" style={{ margin: '14px 0 0', fontSize: 12 }}>
          Forgot your password? Ask the owner for a new set-password link.
        </p>
      </form>
    </div>
  )
}
