import './globals.css'
import type { Metadata, Viewport } from 'next'
import Nav from './_components/Nav'
import BottomNav from './_components/BottomNav'
import ConnStatus from './_components/ConnStatus'
import { getPendingCount } from '@/lib/records'
import { getCurrentUser } from '@/lib/users'
import { visibleTabs } from '@/lib/perms'

export const metadata: Metadata = {
  title: 'Yuan',
  description: 'Your Money Robot — one AI HQ for the whole business.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Yuan', statusBarStyle: 'default' },
  icons: {
    icon: '/icons/favicon-32.png',
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '1024x1024', type: 'image/png' }],
  },
}

// theme-color drives the phone status-bar tint when installed to the home screen.
export const viewport: Viewport = {
  themeColor: '#F4F4F8',
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()

  // Not logged in (login / set-password pages): no menus, just the page.
  if (!user) {
    return (
      <html lang="en">
        <body className="bare">{children}</body>
      </html>
    )
  }

  const tabs = visibleTabs(user).map(({ key, href, label, ico, group }) => ({ key, href, label, ico, group }))
  const pending = tabs.some(t => t.key === 'approvals') ? await getPendingCount() : 0
  const initial = (user.display_name || user.username).trim().charAt(0).toUpperCase()

  return (
    <html lang="en">
      <body>
        <div className="app">
          {/* Desktop sidebar — hidden on phones (BottomNav takes over ≤768px). */}
          <aside className="side">
            <div className="brand">
              <img className="logo-img" src="/icons/logo-mark.png" alt="" aria-hidden="true" />
              <span>Yuan</span>
            </div>
            <div className="side-user">
              <span className="avatar" aria-hidden="true">{initial}</span>
              <div>
                <p className="su-name">{user.display_name}</p>
                <p className="su-role">{user.role === 'owner' ? 'Owner' : 'Staff'}</p>
              </div>
            </div>
            <Nav tabs={tabs} pendingCount={pending} />
          </aside>
          <main className="main">
            <header className="topbar">
              <div className="tb-brand">
                <img src="/icons/logo-mark.png" alt="" aria-hidden="true" />
                <span>Yuan</span>
              </div>
              <div className="tb-user">
                <span className="avatar sm" aria-hidden="true">{initial}</span>
                <span className="tb-name">{user.display_name}</span>
                <form action="/api/logout" method="post">
                  <button className="tb-logout" type="submit">Log out</button>
                </form>
              </div>
            </header>
            <ConnStatus />
            {children}
          </main>
        </div>
        {/* Phone bottom bar — hidden on desktop. */}
        <BottomNav tabs={tabs} />
      </body>
    </html>
  )
}
