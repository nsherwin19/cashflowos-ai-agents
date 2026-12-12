import { NextResponse } from 'next/server'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import { sha256, hashPassword, logActivity, PASSWORD_MIN } from '@/lib/users'
import { COOKIE, signSession, cookieOptions } from '@/lib/session'
import { homeHref } from '@/lib/perms'

// 🔒 The one-time "set your password" link.
//   GET  ?token=…            → who the link is for (so the page can greet them)
//   POST {token, password}   → save the password, use up the link, log them in
export const runtime = 'nodejs'

async function findByToken(token: string) {
  if (!supabaseConfigured || !token) return null
  const { data } = await supabase
    .from('app_users')
    .select('id, username, display_name, role, extra_tabs, removed_tabs, active, session_version, setup_expires_at')
    .eq('setup_token_hash', sha256(token))
    .maybeSingle()
  if (!data || !data.active) return null
  if (!data.setup_expires_at || Date.parse(data.setup_expires_at) < Date.now()) return null
  return data
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') ?? ''
  const u = await findByToken(token)
  if (!u) return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 404 })
  return NextResponse.json({ ok: true, display_name: u.display_name, username: u.username })
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const token = String(body?.token ?? '')
  const password = String(body?.password ?? '')
  const u = await findByToken(token)
  if (!u) return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 404 })
  if (password.length < PASSWORD_MIN) return NextResponse.json({ ok: false, reason: 'short' }, { status: 400 })

  const version = (u.session_version ?? 1) + 1 // logs out any old sessions
  const { error } = await supabase
    .from('app_users')
    .update({
      password_hash: await hashPassword(password),
      setup_token_hash: null,
      setup_expires_at: null,
      session_version: version,
      failed_logins: 0,
      locked_until: null,
      last_seen_at: new Date().toISOString(),
    })
    .eq('id', u.id)
  if (error) return NextResponse.json({ ok: false, reason: 'save_failed' }, { status: 500 })

  await logActivity(u, 'user.password_set', `${u.display_name} set their password`)
  const { token: cookie, maxAge } = await signSession(u.id, version)
  const res = NextResponse.json({ ok: true, home: homeHref(u) })
  res.cookies.set(COOKIE, cookie, cookieOptions(maxAge))
  return res
}
