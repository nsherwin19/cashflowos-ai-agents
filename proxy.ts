import { NextResponse, type NextRequest } from 'next/server'
import { COOKIE, verifySession, fetchSessionUser, touchLastSeen } from '@/lib/session'
import { accessSet, homeHref, tabForPath } from '@/lib/perms'

// 🔒 The door. Runs on every page and API call (except the exclusions below).
//
//  1. No valid signed login cookie            → go to /login
//  2. Person switched off, or logged out       → go to /login
//     everywhere (session_version changed)
//  3. Person not allowed on this tab           → go to their first allowed tab
//
// Permissions are read fresh from the database on each request, so switching
// someone off or removing a tab in Admin takes effect immediately.
export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname
  const isApi = path.startsWith('/api/')

  // The public shop: the order page and its own small API. Matched EXACTLY so the
  // staff-only /orders tab still needs a login.
  if (path === '/order' || path.startsWith('/order/') || path.startsWith('/api/shop/')) {
    return NextResponse.next()
  }

  const toLogin = () => {
    if (isApi) return NextResponse.json({ ok: false, reason: 'login_required' }, { status: 401 })
    const url = req.nextUrl.clone()
    url.pathname = '/login'
    url.search = ''
    const res = NextResponse.redirect(url)
    res.cookies.delete(COOKIE)
    return res
  }

  const s = await verifySession(req.cookies.get(COOKIE)?.value)
  if (!s) {
    // Customers visiting the bare domain go straight to the shop.
    // Staff can still log in at /login.
    if (path === '/') {
      const url = req.nextUrl.clone()
      url.pathname = '/order'
      return NextResponse.redirect(url)
    }
    return toLogin()
  }

  const u = await fetchSessionUser(s.uid)
  if (u === 'down') {
    return new NextResponse("Can't reach the database right now — please try again in a minute.", { status: 503 })
  }
  if (!u || !u.active || u.session_version !== s.version) return toLogin()

  // /home = the staff link for a phone's home screen: dashboard when logged in,
  // the login page when not (the bare domain sends logged-out visitors to the shop).
  if (path === '/home') {
    const url = req.nextUrl.clone()
    url.pathname = homeHref(u)
    url.search = ''
    return NextResponse.redirect(url)
  }

  const tab = tabForPath(path)
  if (tab && !accessSet(u).has(tab)) {
    if (isApi) return NextResponse.json({ ok: false, reason: 'no_access' }, { status: 403 })
    const url = req.nextUrl.clone()
    url.pathname = homeHref(u)
    url.search = ''
    return NextResponse.redirect(url)
  }

  // "Last seen" for the Admin tab — at most once every 5 minutes per person.
  if (!u.last_seen_at || Date.now() - Date.parse(u.last_seen_at) > 5 * 60_000) await touchLastSeen(u.id)

  return NextResponse.next()
}

// Reachable WITHOUT logging in:
//   • /login, /api/login, /api/logout   — you can't log in through a locked door
//   • /setup, /api/setup                — the one-time set-password link
//   • /api/telegram                     — Telegram's webhook (own secret-header guard)
//   • /api/cron-daily                   — the daily cron (own Bearer guard)
//   • /order, /order/*, /api/shop/*     — the public shop (let through at the top of proxy())
//   • /manifest.webmanifest, /manifest.json, /icons/*, /favicon.ico,
//     /apple-touch-icon*, /fruit/*, /_next/* — what the home-screen install + pages need
// A single missed exclusion here = a locked webhook, so keep this list tested.
export const config = {
  matcher: [
    '/((?!login|api/login|api/logout|setup|api/setup|api/telegram|api/cron-daily|manifest\\.webmanifest|manifest\\.json|icons|fruit|_next|favicon\\.ico|apple-touch-icon).*)',
  ],
}
