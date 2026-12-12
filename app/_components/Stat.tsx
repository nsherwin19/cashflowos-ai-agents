import Link from 'next/link'
import Fruit, { type FruitKind } from './Fruits'

// A stat card in the pastel style: a coloured block with a white icon on the left,
// the big number + label on the right. Colours rotate lavender → pink → mint along
// a row (see .grid in globals.css). `yes` = needs attention; `href` = clickable.
const AUTO_ICO: [RegExp, string][] = [
  [/needs your yes|approv/i, '🙋'],
  [/owes|waiting/i, '📌'],
  [/cash in|paid|total tracked/i, '💰'],
  [/cash out|total out|this month/i, '🧾'],
  [/net/i, '⚖️'],
  [/overdue/i, '⏰'],
  [/open/i, '📋'],
  [/done|posted/i, '✅'],
  [/draft/i, '✏️'],
  [/scheduled/i, '📅'],
  [/auto-filed/i, '🤖'],
]

export default function Stat({
  label,
  value,
  yes,
  href,
  ico,
  fruit,
}: {
  label: string
  value: string | number
  yes?: boolean
  href?: string
  ico?: string
  fruit?: FruitKind
}) {
  const clean = label.replace(/^[^\p{L}\p{N}]+/u, '') // drop a leading emoji from the label
  const icon = ico ?? AUTO_ICO.find(([re]) => re.test(label))?.[1] ?? '📊'
  const card = (
    <div className={`stat${yes ? ' yes' : ''}`}>
      <div className={`stat-ico${fruit ? ' has-fruit' : ''}`} aria-hidden="true">
        {fruit ? <Fruit kind={fruit} blinkDelay={label.length % 4} /> : <span>{icon}</span>}
      </div>
      <div className="stat-body">
        <p className="v">{value}</p>
        <p className="l">{clean}</p>
      </div>
    </div>
  )
  if (href) {
    return (
      <Link href={href} style={{ textDecoration: 'none', color: 'inherit' }}>
        {card}
      </Link>
    )
  }
  return card
}
