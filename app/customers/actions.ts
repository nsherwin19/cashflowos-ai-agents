'use server'

// Add / edit a customer from the app. Anyone with the Customers tab may do this
// (staff included); nobody can delete from here. Every save lands in the Admin
// tab's "who changed what" history.
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { requireUser, logActivity, Forbidden } from '@/lib/users'

export type SaveResult = { ok: boolean; message: string; id?: number }

const clean = (v: FormDataEntryValue | null) => String(v ?? '').trim().replace(/\s{2,}/g, ' ')
const digits = (p: string) => { let d = p.replace(/\D/g, ''); if (d.startsWith('60')) d = '0' + d.slice(2); return d }

// Tidy a Malaysian mobile into 012-345 6789; leave anything unusual as typed.
function tidyPhone(p: string): string {
  let d = digits(p)
  if (!d) return ''
  if (!d.startsWith('0') || d.length < 9 || d.length > 11) return p.trim()
  return d.startsWith('01') ? `${d.slice(0, 3)}-${d.slice(3, -4)} ${d.slice(-4)}` : `${d.slice(0, 2)}-${d.slice(2, -4)} ${d.slice(-4)}`
}

export async function saveCustomer(_prev: SaveResult | null, form: FormData): Promise<SaveResult> {
  let me
  try { me = await requireUser('customers') } catch (e) { return { ok: false, message: e instanceof Forbidden ? e.message : 'Please log in again.' } }

  const id = Number(form.get('id') || 0) || null
  const name = clean(form.get('name'))
  const phone = tidyPhone(clean(form.get('phone')))
  const fields: Record<string, string> = {
    phone,
    address: clean(form.get('address')),
    address2: clean(form.get('address2')),
    area: clean(form.get('area')),
    postcode: clean(form.get('postcode')),
  }
  const notes = clean(form.get('notes'))
  if (!name) return { ok: false, message: 'Please enter the customer’s name.' }

  // Same phone number already saved on someone else? Stop and say who.
  if (phone && digits(phone).length >= 9) {
    const { data: others } = await supabase
      .from('records')
      .select('id, title, meta')
      .eq('category', 'customer')
      .neq('status', 'archived')
      .not('meta->>phone', 'is', null)
    const clash = (others ?? []).find(o => o.id !== id && digits(String(o.meta?.phone ?? '')) === digits(phone))
    if (clash) return { ok: false, message: `That number is already saved for “${clash.title}”. Edit that customer instead.` }
  }

  if (id) {
    const { data: cur } = await supabase.from('records').select('*').eq('id', id).eq('category', 'customer').maybeSingle()
    if (!cur) return { ok: false, message: 'That customer no longer exists.' }
    const meta = { ...(cur.meta ?? {}) }
    const changed: string[] = []
    for (const [k, v] of Object.entries(fields)) {
      if ((meta[k] ?? '') !== v) { changed.push(k); if (v) meta[k] = v; else delete meta[k] }
    }
    if (cur.title !== name) { changed.push('name'); meta.customer = name }
    if ((cur.notes ?? '') !== notes) changed.push('notes')
    if (!changed.length) return { ok: true, message: 'Nothing changed.', id }
    meta.updated_by = me.username
    const { error } = await supabase.from('records').update({ title: name, notes: notes || null, meta }).eq('id', id)
    if (error) return { ok: false, message: 'Could not save — please try again.' }
    await logActivity(me, 'customer.edit', `Updated customer ${name} (${changed.join(', ')})`, { record_id: id, changed, before: { title: cur.title, notes: cur.notes, meta: cur.meta } })
    revalidatePath('/customers')
    return { ok: true, message: `Saved ${name}.`, id }
  }

  const meta: Record<string, string> = { customer: name, source: 'app', added_by: me.username }
  for (const [k, v] of Object.entries(fields)) if (v) meta[k] = v
  const { data, error } = await supabase
    .from('records')
    .insert({ title: name, category: 'customer', status: 'active', amount: 0, notes: notes || null, meta })
    .select('id')
    .single()
  if (error || !data) return { ok: false, message: 'Could not add the customer — please try again.' }
  await logActivity(me, 'customer.add', `Added customer ${name}${phone ? ` (${phone})` : ''}`, { record_id: data.id })
  revalidatePath('/customers')
  return { ok: true, message: `Added ${name}.`, id: data.id }
}
