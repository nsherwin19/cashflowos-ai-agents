'use client'
import { useActionState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { saveCustomer, type SaveResult } from './actions'

export type CustomerInit = {
  id?: number
  name?: string
  phone?: string
  address?: string
  address2?: string
  area?: string
  postcode?: string
  notes?: string
}

export default function CustomerForm({ init }: { init: CustomerInit }) {
  const [state, action, pending] = useActionState<SaveResult | null, FormData>(saveCustomer, null)
  const router = useRouter()
  useEffect(() => {
    if (state?.ok) { const t = setTimeout(() => router.push('/customers'), 700); return () => clearTimeout(t) }
  }, [state, router])

  return (
    <form action={action} className="panel form-panel">
      <div className="panel-head lav"><span>{init.id ? 'Edit customer' : 'New customer'}</span></div>
      <div className="panel-body">
        {init.id ? <input type="hidden" name="id" value={init.id} /> : null}
        <label className="fld"><span>Name *</span>
          <input className="login-input" name="name" defaultValue={init.name} required autoFocus={!init.id} />
        </label>
        <div className="frow">
          <label className="fld"><span>Phone</span>
            <input className="login-input" name="phone" defaultValue={init.phone} inputMode="tel" placeholder="012-345 6789" />
          </label>
          <label className="fld"><span>Area</span>
            <input className="login-input" name="area" defaultValue={init.area} placeholder="e.g. Cheras" />
          </label>
        </div>
        <label className="fld"><span>Delivery address</span>
          <textarea className="login-input" name="address" rows={2} defaultValue={init.address} />
        </label>
        <div className="frow">
          <label className="fld"><span>Second address (optional)</span>
            <input className="login-input" name="address2" defaultValue={init.address2} />
          </label>
          <label className="fld"><span>Postcode</span>
            <input className="login-input" name="postcode" defaultValue={init.postcode} inputMode="numeric" />
          </label>
        </div>
        <label className="fld"><span>Notes</span>
          <input className="login-input" name="notes" defaultValue={init.notes} placeholder="e.g. friend, Pav Hilltop, likes Musang King" />
        </label>
        {state ? <p className={`note ${state.ok ? 'ok' : 'err'}`}>{state.message}</p> : null}
        <div className="btnrow" style={{ marginTop: 12 }}>
          <button className="btn" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
          <Link className="btn ghost" href="/customers">Cancel</Link>
        </div>
      </div>
    </form>
  )
}
