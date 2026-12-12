import { getRecords, rm, type Rec } from '@/lib/records'
import Empty from '@/app/_components/Empty'

export const dynamic = 'force-dynamic'

// The Customers tab = your saved customer book. Each is a `records` row with
// category='customer'. Contact details live in meta (phone, address) so that when
// a customer orders, their number and delivery address are one tap away. The table
// collapses to stacked cards on phones (the .tbl mobile rules + data-label attributes
// in globals.css).

// How much a customer owes: prefer meta.owes, else the amount on the row.
function owes(r: Rec): number {
  const o = r.meta?.owes
  return Number(o ?? r.amount ?? 0)
}

const text = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim())

// Malaysian numbers: "012-345 6789" → "60123456789" for WhatsApp links.
function waNumber(phone: string): string {
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('0')) d = '6' + d
  return d
}

export default async function Customers() {
  const rows = await getRecords()
  const customers = rows.filter(r => r.category === 'customer' && (r.status || '') !== 'archived')

  // Owing customers first (they need a nudge), then A→Z so names are easy to find.
  customers.sort((a, b) => owes(b) - owes(a) || a.title.localeCompare(b.title))

  return (
    <>
      <h1 className="ph">Customers 🤝</h1>
      <p className="cap">Your customer book — phone, delivery address, what they owe, next action.</p>

      {customers.length === 0 ? (
        <Empty label="customers" />
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Phone</th>
              <th>Address</th>
              <th>Owes</th>
              <th>Next action</th>
            </tr>
          </thead>
          <tbody>
            {customers.map(r => {
              const owed = owes(r)
              const phone = text(r.meta?.phone)
              const address = text(r.meta?.address)
              const next = text(r.meta?.next)
              return (
                <tr key={r.id}>
                  <td data-label="Customer">
                    {r.title}
                    {r.notes ? <div className="cap">{r.notes}</div> : null}
                  </td>
                  <td data-label="Phone">
                    {phone ? (
                      <>
                        <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</a>
                        {' · '}
                        <a href={`https://wa.me/${waNumber(phone)}`} target="_blank" rel="noreferrer">
                          WhatsApp
                        </a>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Address">
                    {address ? (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {address}
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Owes">
                    {owed > 0 ? (
                      <span className="pill overdue">{rm(owed)}</span>
                    ) : (
                      <span className="pill paid">Nothing</span>
                    )}
                  </td>
                  <td data-label="Next action">{next || '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </>
  )
}
