import { NextResponse } from 'next/server'
import { COOKIE } from '@/lib/session'

// Log out: drop the cookie and go back to the login page.
export async function POST(req: Request) {
  const res = NextResponse.redirect(new URL('/login', req.url), { status: 303 })
  res.cookies.delete(COOKIE)
  return res
}
