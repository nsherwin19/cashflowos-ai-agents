'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'

export type CustRow = {
  id: number
  name: string
  notes: string
  phone: string
  address: string
  address2: string
  next: string
  owes: number | null // null = this person may not see money
}

const rm = (n: number) => 'RM ' + Number(n || 0).toLocaleString('en-MY')
const digits = (s: string) => s.replace(/\D/g, '')

// Malaysian numbers: "012-345 6789" → "60123456789" for WhatsApp links.
function waNumber(phone: string): string {
  let d = digits(phone)
  if (d.startsWith('0')) d = '6' + d
  return d
}
const maps = (a: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.replace(/^[A-Za-z ]+:\s*/, ''))}`

export default function CustomerTable({ rows, showMoney }: { rows: CustRow[]; showMoney: boolean }) {
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return rows
    const sd = digits(s)
    return rows.filter(r =>
      r.name.toLowerCase().includes(s) ||
      r.notes.toLowerCase().includes(s) ||
      r.address.toLowerCase().includes(s) ||
      r.address2.toLowerCase().includes(s) ||
      (sd.length >= 3 && digits(r.phone).includes(sd)),
    )
  }, [q, rows])

  return (
    <>
      <div className="searchbar">
        <span aria-hidden="true">🔍</span>
        <input
          type="search"
          placeholder="Search name, phone, area or notes…"
          value={q}
          onChange={e => setQ(e.target.value)}
        />
        {q ? <span className="sb-count">{shown.length} found</span> : null}
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>Customer</th>
            <th>Phone</th>
            <th>Address</th>
            {showMoney ? <th>Owes</th> : null}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {shown.slice(0, 300).map(r => (
            <tr key={r.id}>
              <td data-label="Customer">
                <b>{r.name}</b>
                {r.notes ? <div className="cap tight">{r.notes}</div> : null}
              </td>
              <td data-label="Phone">
                {r.phone ? (
                  <span className="phone">
                    <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}>{r.phone}</a>
                    <a className="wa" href={`https://wa.me/${waNumber(r.phone)}`} target="_blank" rel="noreferrer">WhatsApp</a>
                  </span>
                ) : '—'}
              </td>
              <td data-label="Address">
                {r.address ? <a href={maps(r.address)} target="_blank" rel="noreferrer">{r.address}</a> : '—'}
                {r.address2 ? <div><a className="cap tight" href={maps(r.address2)} target="_blank" rel="noreferrer">{r.address2}</a></div> : null}
              </td>
              {showMoney ? (
                <td data-label="Owes">
                  {(r.owes ?? 0) > 0 ? <span className="pill overdue">{rm(r.owes ?? 0)}</span> : <span className="pill paid">Nothing</span>}
                </td>
              ) : null}
              <td data-label="">
                <Link className="btn sm ghost" href={`/customers/${r.id}`}>Edit</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length > 300 ? <p className="cap" style={{ marginTop: 10 }}>Showing the first 300 — search to find anyone else.</p> : null}
      {shown.length === 0 ? <p className="cap" style={{ marginTop: 10 }}>No customer matches “{q}”.</p> : null}
    </>
  )
}
