'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import ShareShop from './ShareShop'

// 👉 The desktop sidebar. It only shows the tabs this person is allowed to use
//    (worked out on the server from lib/perms.ts and passed in as `tabs`).
//    Adding a tab? Add it to TABS in lib/perms.ts and create app/<name>/page.tsx.
export type NavTab = { key: string; href: string; label: string; ico: string; group: string }

export default function Nav({ tabs, pendingCount }: { tabs: NavTab[]; pendingCount?: number }) {
  const path = usePathname()
  const groups: { label: string; tabs: NavTab[] }[] = []
  for (const t of tabs) {
    const g = groups.find(x => x.label === t.group)
    if (g) g.tabs.push(t)
    else groups.push({ label: t.group, tabs: [t] })
  }
  const isActive = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'))
  return (
    <nav className="nav">
      {groups.map(group => (
        <div className="nav-group" key={group.label}>
          <p className="nav-label">{group.label}</p>
          {group.tabs.map(t => (
            t.key === 'shop' ? (
              <div className="nav-row" key={t.href}>
              <Link href={t.href} className={isActive(t.href) ? 'active' : ''}>
                <span className="nav-ico" aria-hidden="true">{t.ico}</span>
                <span className="nav-text">{t.label}</span>
                {t.key === 'approvals' && pendingCount ? (
                  <span className="nav-badge" aria-label={`${pendingCount} pending`}>{pendingCount}</span>
                ) : null}
              </Link>
                <ShareShop />
              </div>
            ) : (
              <Link key={t.href} href={t.href} className={isActive(t.href) ? 'active' : ''}>
                <span className="nav-ico" aria-hidden="true">{t.ico}</span>
                <span className="nav-text">{t.label}</span>
                {t.key === 'approvals' && pendingCount ? (
                  <span className="nav-badge" aria-label={`${pendingCount} pending`}>{pendingCount}</span>
                ) : null}
              </Link>
            )
          ))}
        </div>
      ))}
    </nav>
  )
}
