import { notFound } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import CustomerForm from '../CustomerForm'

export const dynamic = 'force-dynamic'

const s = (v: unknown) => (v === undefined || v === null ? '' : String(v))

export default async function EditCustomer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) notFound()
  const { data: r } = await supabase.from('records').select('*').eq('id', Number(id)).eq('category', 'customer').maybeSingle()
  if (!r || r.status === 'archived') notFound()
  const m = r.meta ?? {}
  return (
    <>
      <h1 className="ph">{r.title}</h1>
      <p className="cap">Update their details. Every change is recorded in the history.</p>
      <CustomerForm
        init={{
          id: r.id,
          name: r.title,
          phone: s(m.phone),
          address: s(m.address),
          address2: s(m.address2),
          area: s(m.area),
          postcode: s(m.postcode),
          notes: s(r.notes),
        }}
      />
    </>
  )
}
