// 🔒 Signed login cookie. Used by proxy.ts (the door) and the server code.
// Web Crypto only, so it runs anywhere. No secrets ever reach the browser:
// the cookie is httpOnly and only says "user #12, login #3, valid until …",
// signed with a server key so it can't be forged or edited.

export const COOKIE = 'yuan_session'
export const SESSION_DAYS = 30

function secret(): string {
  // SESSION_SECRET if you set one; otherwise derived from the server-only Supabase key
  // (rotating that key logs everyone out, which is what you'd want anyway).
  const s = (process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  return 'yuan-session-v1:' + s
}

const enc = new TextEncoder()

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data))
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let x = 0
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return x === 0
}

export async function signSession(uid: number, version: number): Promise<{ token: string; maxAge: number }> {
  const maxAge = SESSION_DAYS * 24 * 3600
  const exp = Math.floor(Date.now() / 1000) + maxAge
  const body = `${uid}.${version}.${exp}`
  return { token: `${body}.${await hmac(body)}`, maxAge }
}

export async function verifySession(token: string | undefined | null): Promise<{ uid: number; version: number } | null> {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 4) return null
  const [uid, version, exp, sig] = parts
  if (!/^\d+$/.test(uid) || !/^\d+$/.test(version) || !/^\d+$/.test(exp)) return null
  if (Number(exp) < Date.now() / 1000) return null
  if (!safeEqual(sig, await hmac(`${uid}.${version}.${exp}`))) return null
  return { uid: Number(uid), version: Number(version) }
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
})

// The proxy can't use the Supabase client, so it reads the user over plain REST.
export type SessionUser = {
  id: number
  role: string
  extra_tabs: string[] | null
  removed_tabs: string[] | null
  active: boolean
  session_version: number
  last_seen_at: string | null
}

function restBase() {
  const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '').replace(/\/rest\/v\d+$/i, '')
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  return { url, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } }
}

export async function fetchSessionUser(uid: number): Promise<SessionUser | null | 'down'> {
  const { url, headers } = restBase()
  try {
    const res = await fetch(
      `${url}/rest/v1/app_users?id=eq.${uid}&select=id,role,extra_tabs,removed_tabs,active,session_version,last_seen_at`,
      { headers, signal: AbortSignal.timeout(4000), cache: 'no-store' },
    )
    if (!res.ok) return 'down'
    const rows = (await res.json()) as SessionUser[]
    return rows[0] ?? null
  } catch {
    return 'down'
  }
}

export async function touchLastSeen(uid: number): Promise<void> {
  const { url, headers } = restBase()
  try {
    await fetch(`${url}/rest/v1/app_users?id=eq.${uid}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ last_seen_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(3000),
    })
  } catch { /* best effort */ }
}
