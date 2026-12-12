import 'server-only'
import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { randomBytes, scrypt as _scrypt, timingSafeEqual, createHash } from 'crypto'
import { promisify } from 'util'
import { supabase, supabaseConfigured } from './supabase'
import { COOKIE, verifySession } from './session'
import { accessSet, canSeeMoney, type TabKey } from './perms'

// 🔒 People, passwords and the "who changed what" history. Server only.

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>

export type AppUser = {
  id: number
  username: string
  display_name: string
  role: 'owner' | 'staff'
  extra_tabs: string[]
  removed_tabs: string[]
  active: boolean
  session_version: number
  password_hash: string | null
  setup_expires_at: string | null
  telegram_user_id: number | null
  brief_opt_in?: boolean           // supabase/brief.sql — gets the 8am brief
  last_seen_at: string | null
  created_at: string
}

// ---------- passwords ----------
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scrypt(pw, salt, 64)
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  // Always do the same work, even for unknown users, so timing doesn't leak who exists.
  const [algo, saltB64, keyB64] = (stored || 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$').split('$')
  if (algo !== 'scrypt') return false
  const key = await scrypt(pw, Buffer.from(saltB64, 'base64'), 64)
  const want = Buffer.from(keyB64 || '', 'base64')
  return want.length === key.length && timingSafeEqual(want, key) && !!stored
}

export const PASSWORD_MIN = 8
export const USERNAME_RE = /^[a-z0-9._-]{3,30}$/

// ---------- one-time set-password links ----------
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
export const SETUP_HOURS = 72

export function newSetupToken(): { token: string; hash: string; expires: string } {
  const token = randomBytes(24).toString('base64url')
  return { token, hash: sha256(token), expires: new Date(Date.now() + SETUP_HOURS * 3600_000).toISOString() }
}

export async function baseUrl(): Promise<string> {
  const h = await headers()
  const host = h.get('x-forwarded-host') || h.get('host') || 'localhost:3000'
  const proto = h.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}

// ---------- who is logged in ----------
export const getCurrentUser = cache(async (): Promise<AppUser | null> => {
  if (!supabaseConfigured) return null
  const s = await verifySession((await cookies()).get(COOKIE)?.value)
  if (!s) return null
  const { data } = await supabase.from('app_users').select('*').eq('id', s.uid).maybeSingle()
  const u = data as AppUser | null
  if (!u || !u.active || u.session_version !== s.version) return null
  return u
})

export class Forbidden extends Error {}

// Use at the top of every server action: throws if not logged in / not allowed.
export async function requireUser(tab?: TabKey): Promise<AppUser> {
  const u = await getCurrentUser()
  if (!u) throw new Forbidden('Please log in again.')
  if (tab && !accessSet(u).has(tab)) throw new Forbidden("You don't have access to that.")
  return u
}
export const requireOwner = () => requireUser('admin')
export const userSeesMoney = async () => { const u = await getCurrentUser(); return !!u && canSeeMoney(u) }

// ---------- who changed what ----------
export async function logActivity(
  user: Pick<AppUser, 'id' | 'username'> | null,
  action: string,
  summary: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  if (!supabaseConfigured) return
  const { error } = await supabase.from('activity_log').insert({
    user_id: user?.id ?? null,
    username: user?.username ?? 'system',
    action,
    summary,
    detail,
  })
  if (error) console.error('[YUAN] activity log failed:', error.message)
}
