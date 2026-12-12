import { NextResponse } from 'next/server'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { verifyPassword } from '@/lib/users'
import { COOKIE, signSession, cookieOptions } from '@/lib/session'
import { homeHref } from '@/lib/perms'

// 🔒 Username + password → signed login cookie.
// Safety: same timing whether or not the username exists; after 8 wrong tries the
// account pauses for 15 minutes; the cookie is signed and never contains the password.
export const runtime = 'nodejs'

const MAX_TRIES = 8
const LOCK_MIN = 15

export async function POST(req: Request) {
  if (!supabaseConfigured) return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503 })

  const body = await req.json().catch(() => null)
  const username = String(body?.username ?? '').trim().toLowerCase()
  const password = String(body?.password ?? '')
  if (!username || !password) return NextResponse.json({ ok: false, reason: 'missing' }, { status: 400 })

  const { data: u } = await supabase
    .from('app_users')
    .select('id, username, role, extra_tabs, removed_tabs, password_hash, active, session_version, failed_logins, locked_until')
    .eq('username', username)
    .maybeSingle()

  if (u?.locked_until && Date.parse(u.locked_until) > Date.now()) {
    return NextResponse.json({ ok: false, reason: 'locked' }, { status: 429 })
  }

  const ok = await verifyPassword(password, u?.password_hash ?? null)
  if (!u || !ok || !u.active) {
    if (u && !ok) {
      const tries = (u.failed_logins ?? 0) + 1
      await supabase
        .from('app_users')
        .update(tries >= MAX_TRIES
          ? { failed_logins: 0, locked_until: new Date(Date.now() + LOCK_MIN * 60_000).toISOString() }
          : { failed_logins: tries })
        .eq('id', u.id)
    }
    const reason = u && ok && !u.active ? 'switched_off' : 'wrong'
    return NextResponse.json({ ok: false, reason }, { status: 401 })
  }

  await supabase
    .from('app_users')
    .update({ failed_logins: 0, locked_until: null, last_seen_at: new Date().toISOString() })
    .eq('id', u.id)

  const { token, maxAge } = await signSession(u.id, u.session_version)
  const res = NextResponse.json({ ok: true, home: homeHref(u) })
  res.cookies.set(COOKIE, token, cookieOptions(maxAge))
  res.cookies.delete('cfo_session') // retire the old shared-passcode cookie
  return res
}
