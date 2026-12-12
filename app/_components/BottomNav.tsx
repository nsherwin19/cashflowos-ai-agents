'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import MoreSheet from './MoreSheet'
import type { NavTab } from './Nav'

// 👉 The phone bottom bar (≤768px). The first four tabs this person may use go on
//    the bar; the rest live in the "More" sheet. Built from the same `tabs` list as
//    the sidebar, so phone and desktop always match.
export default function BottomNav({ tabs }: { tabs: NavTab[] }) {
  const path = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const primary = tabs.length <= 5 ? tabs : tabs.slice(0, 4)
  const more = tabs.length <= 5 ? [] : tabs.slice(4)
  const isActive = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'))
  const moreActive = more.some(t => isActive(t.href))
  return (
    <>
      <nav className="bottomnav">
        {primary.map(t => (
          <Link key={t.href} href={t.href} className={isActive(t.href) ? 'active' : ''} onClick={() => setMoreOpen(false)}>
            <span className="ico" aria-hidden="true">{t.ico}</span>
            {t.label}
          </Link>
        ))}
        {more.length ? (
          <button
            type="button"
            className={`bn-more${moreActive ? ' active' : ''}`}
            onClick={() => setMoreOpen(v => !v)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
          >
            <span className="ico" aria-hidden="true">⋯</span>
            More
          </button>
        ) : null}
      </nav>
      <MoreSheet tabs={more} open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  )
}
