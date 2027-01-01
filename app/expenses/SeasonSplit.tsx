import Link from 'next/link'
import { EXPENSE_TYPES, money, type ExpenseType } from '@/lib/expense-types'

// The three groups with their share of the total. Used here and on the dashboard.
export function SeasonSplit({ by, total }: { by: Record<ExpenseType, number>; total: number }) {
  return (
    <div className="exp-split">
      {EXPENSE_TYPES.map(t => (
        <Link key={t.key} href={`/expenses?type=${t.key}`}>
          <span>{t.ico} {t.label}</span>
          <b>{money(by[t.key])}</b>
          <i aria-hidden="true"><u style={{ width: `${total > 0 ? (by[t.key] / total) * 100 : 0}%`, background: t.color }} /></i>
        </Link>
      ))}
    </div>
  )
}
