import Link from 'next/link'
import { getRecords, type Rec } from '@/lib/records'
import { getCurrentUser } from '@/lib/users'
import { canSeeMoney } from '@/lib/perms'
import Empty from '@/app/_components/Empty'
import Stat from '@/app/_components/Stat'
import CustomerTable, { type CustRow } from './CustomerTable'

export const dynamic = 'force-dynamic'

// The Customers tab = your saved customer book (records with category='customer').
// Phone + delivery address live in meta. Staff can add/edit; the Owes column only
// shows for people allowed to see money.
function owes(r: Rec): number {
  return Number(r.meta?.owes ?? r.amount ?? 0)
}
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim())

export default async function Customers() {
  const [rows, me] = await Promise.all([getRecords(), getCurrentUser()])
  const money = !!me && canSeeMoney(me)
  const customers = rows.filter(r => r.category === 'customer' && (r.status || '') !== 'archived')
  customers.sort((a, b) => (money ? owes(b) - owes(a) : 0) || a.title.localeCompare(b.title))

  const list: CustRow[] = customers.map(r => ({
    id: r.id,
    name: r.title,
    notes: text(r.notes),
    phone: text(r.meta?.phone),
    address: text(r.meta?.address),
    address2: text(r.meta?.address2),
    next: text(r.meta?.next),
    owes: money ? owes(r) : null,
  }))
  const withPhone = list.filter(c => c.phone).length
  const withAddr = list.filter(c => c.address).length

  return (
    <>
      <div className="ph-row">
        <div>
          <h1 className="ph">Customers</h1>
          <p className="cap">Your customer book — tap a number to call or WhatsApp, an address to open Maps.</p>
        </div>
        <Link className="btn" href="/customers/new">+ Add customer</Link>
      </div>

      <div className="grid">
        <Stat label="Customers" value={list.length} ico="👥" />
        <Stat label="With phone" value={withPhone} ico="📞" />
        <Stat label="With address" value={withAddr} ico="📍" />
      </div>

      {list.length === 0 ? <Empty label="customers" /> : <CustomerTable rows={list} showMoney={money} />}
    </>
  )
}
