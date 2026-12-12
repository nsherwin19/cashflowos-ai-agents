'use server'

// Tick a task done (or reopen it). Anyone with the Tasks tab may do this; it's
// recorded in the Admin tab's history.
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { requireUser, logActivity } from '@/lib/users'

export async function toggleTask(id: number): Promise<{ ok: boolean; status?: string; message?: string }> {
  let me
  try { me = await requireUser('tasks') } catch { return { ok: false, message: 'Please log in again.' } }
  const { data: t } = await supabase.from('records').select('id, title, status').eq('id', id).eq('category', 'task').maybeSingle()
  if (!t) return { ok: false, message: 'That task no longer exists.' }
  const done = (t.status || '').toLowerCase() === 'done'
  const status = done ? 'open' : 'done'
  const { error } = await supabase.from('records').update({ status }).eq('id', id)
  if (error) return { ok: false, message: 'Could not save — try again.' }
  await logActivity(me, done ? 'task.reopen' : 'task.done', `${done ? 'Reopened' : 'Ticked off'} task “${t.title}”`, { record_id: id })
  revalidatePath('/tasks')
  return { ok: true, status }
}
