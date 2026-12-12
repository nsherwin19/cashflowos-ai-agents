import Link from 'next/link'
import { ALL_LINES, withParams, type LineFilter as LF } from '@/lib/lines'

// 👉 The business-line chips (All / Duryuan / Passionfruit / Honey / Golden Box / Other).
//    Plain links that set ?line= on the current page, so the choice survives a
//    refresh and can be shared. Other params on the page (e.g. ?period=) are kept.
export default function LineFilter({
  path,
  line,
  params = {},
}: {
  path: string
  line: LF
  params?: Record<string, string | undefined>
}) {
  const chips = [{ key: 'all', label: 'All lines', emoji: '🌳' }, ...ALL_LINES.map(l => ({ key: l.key, label: l.short, emoji: l.emoji }))]
  return (
    <nav className="ord-filters line-filter" aria-label="Filter by business line">
      {chips.map(c => (
        <Link
          key={c.key}
          href={withParams(path, params, { line: c.key === 'all' ? null : c.key })}
          className={line === c.key ? 'on' : ''}
          aria-current={line === c.key ? 'true' : undefined}
          scroll={false}
        >
          <span aria-hidden="true">{c.emoji}</span> {c.label}
        </Link>
      ))}
    </nav>
  )
}

// A small coloured tag showing a row's line.
export function LineTag({ k }: { k: string }) {
  const l = ALL_LINES.find(x => x.key === k) ?? ALL_LINES[ALL_LINES.length - 1]
  return (
    <span className="pill line-tag" style={{ background: l.tint, color: 'var(--navy)' }}>
      {l.emoji} {l.short}
    </span>
  )
}
