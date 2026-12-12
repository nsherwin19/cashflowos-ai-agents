// 👉 Season prices — a read-only history of what each product cost, season by
// season. Reads records with category='product': title "<Product> — <season>",
// amount = unit price, notes = unit, status 'current' | 'past', meta.line + meta.season.
// Live stock and today's shop prices live in shop_products (edited in Orders) —
// this page never edits anything.
import Link from 'next/link'
import { getRecords, rm, type Rec } from '@/lib/records'
import { getCurrentUser } from '@/lib/users'
import { canSeeMoney } from '@/lib/perms'
import Stat from '@/app/_components/Stat'
import { ALL_LINES, getLine } from '@/lib/lines'

export const dynamic = 'force-dynamic'

const seasonOf = (r: Rec) => String(r.meta?.season ?? '').trim() || String(r.title.split(' — ')[1] ?? '').trim() || 'No season'
const productOf = (r: Rec) => r.title.split(' — ')[0].trim() || r.title
const isCurrent = (r: Rec) => (r.status || '').toLowerCase() === 'current'
// Newest season first: by the latest year mentioned in its name, then by when it was saved.
const yearOf = (s: string) => Math.max(0, ...(s.match(/\d{4}/g) ?? []).map(Number))

export default async function Prices() {
  const [rows, me] = await Promise.all([getRecords(), getCurrentUser()])
  const money = !!me && canSeeMoney(me)
  const products = rows.filter(r => r.category === 'product' && (r.status || '') !== 'archived')

  const lines = ALL_LINES.map(l => {
    const mine = products.filter(r => getLine(r) === l.key)
    const seasons: { name: string; rows: Rec[]; latest: string; current: boolean }[] = []
    for (const r of mine) {
      const name = seasonOf(r)
      let s = seasons.find(x => x.name === name)
      if (!s) seasons.push((s = { name, rows: [], latest: '', current: false }))
      s.rows.push(r)
      if (r.created_at > s.latest) s.latest = r.created_at
      if (isCurrent(r)) s.current = true
    }
    seasons.sort((a, b) => yearOf(b.name) - yearOf(a.name) || Number(b.current) - Number(a.current) || b.latest.localeCompare(a.latest))
    for (const s of seasons) s.rows.sort((a, b) => productOf(a).localeCompare(productOf(b)))
    return { line: l, seasons, count: mine.length }
  }).filter(x => x.count > 0)

  const currentCount = products.filter(isCurrent).length
  const seasonCount = new Set(products.map(seasonOf)).size

  return (
    <>
      <div className="ph-row">
        <div>
          <h1 className="ph">Season prices 🏷️</h1>
          <p className="cap">What each product sold for, season by season — grouped by business line. Read-only history.</p>
        </div>
        <Link className="btn ghost" href="/orders">Live stock &amp; shop prices → Orders</Link>
      </div>

      <div className="grid">
        <Stat label="Price entries" value={products.length} ico="🏷️" />
        <Stat label="Current prices" value={currentCount} ico="⭐" />
        <Stat label="Seasons" value={seasonCount} ico="📅" />
      </div>

      {!money ? (
        <div className="banner info">Prices are hidden — ask the owner to switch on “See money amounts (RM)” for you.</div>
      ) : null}

      {lines.length === 0 ? (
        <div className="empty">
          No season prices yet. Price history shows here once product rows (category <code>product</code>) are imported.
          <br />
          Today’s shop prices and stock are managed in <Link href="/orders">Orders</Link>.
        </div>
      ) : (
        lines.map(({ line, seasons }) => (
          <section className="panel price-line" key={line.key}>
            <div className="panel-head" style={{ background: line.tint }}>
              <span>{line.emoji} {line.label}</span>
              <span className="panel-link">{seasons.length} season{seasons.length === 1 ? '' : 's'}</span>
            </div>
            <div className="panel-body">
              {seasons.map(s => (
                <div className={`season${s.current ? ' current' : ''}`} key={s.name}>
                  <h3 className="season-name">
                    {s.name}
                    {s.current ? <span className="pill paid">current</span> : null}
                  </h3>
                  <ul className="price-list">
                    {s.rows.map(r => (
                      <li key={r.id} className={isCurrent(r) ? 'current' : ''}>
                        <span className="pl-name">{productOf(r)}</span>
                        <span className="pl-price">
                          {money ? rm(r.amount) : '—'}
                          {r.notes ? <small> / {r.notes}</small> : null}
                        </span>
                        <span className={`pill ${isCurrent(r) ? 'paid' : ''}`}>{r.status || '—'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </>
  )
}
