// The Expenses tab: what this durian season costs, split into packaging, delivery
// and others. Rows are ordinary Cash Out rows (see lib/expense-types.ts).
import Link from 'next/link'
import { getRecords } from '@/lib/records'
import { supabase } from '@/lib/supabase'
import { dateOf, sp } from '@/lib/lines'
import { dayLabel, myToday } from '@/lib/shop-dates'
import { EXPENSE_TYPES, expenseType, isExpenseType, money, SEASON, seasonTotals } from '@/lib/expense-types'
import { AddExpense, ExpenseList } from './ExpensesClient'
import { SeasonSplit } from './SeasonSplit'

export const dynamic = 'force-dynamic'

export default async function Expenses({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [all, q] = await Promise.all([getRecords(), searchParams])
  const { rows, by, total } = seasonTotals(all)
  const want = sp(q.type)
  const type = isExpenseType(want) ? want : null
  const list = rows.filter(r => !type || expenseType(r) === type).sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || b.id - a.id)

  // Private screenshots: links that work for one hour.
  const paths = [...new Set(list.map(r => r.meta.storage_path).filter((p): p is string => typeof p === 'string'))]
  const { data: signed } = paths.length ? await supabase.storage.from('vault').createSignedUrls(paths, 3600) : { data: [] }
  const url = new Map((signed ?? []).map(s => [s.path, s.signedUrl]))

  return (
    <>
      <h1 className="ph">Expenses 📦</h1>
      <p className="cap">{SEASON.label}, counted from {dayLabel(SEASON.start)}. Everything here is also in Cash Out.</p>

      <AddExpense today={myToday()} />

      <section className="panel exp-sum">
        <p className="exp-total"><span>Spent this season</span><b>{money(total)}</b></p>
        <SeasonSplit by={by} total={total} />
      </section>

      <nav className="ord-filters" aria-label="Category">
        <Link href="/expenses" className={type ? '' : 'on'} scroll={false}>All</Link>
        {EXPENSE_TYPES.map(t => <Link key={t.key} href={`/expenses?type=${t.key}`} className={type === t.key ? 'on' : ''} scroll={false}>{t.ico} {t.label}</Link>)}
      </nav>

      <ExpenseList today={myToday()} empty={type ? 'Nothing in this category yet.' : 'No expenses yet. Add a screenshot above, or send one to Apple on Telegram.'}
        rows={list.map(r => ({
          id: r.id, when: dayLabel(dateOf(r)), image: url.get(r.meta.storage_path) ?? null,
          d: { title: r.title, amount: Number(r.amount), date: dateOf(r), type: expenseType(r), sure: true },
        }))} />
    </>
  )
}
