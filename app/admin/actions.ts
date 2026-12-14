'use server'

// 🔒 Admin tab actions. Every one re-checks on the server that the caller is the
// owner (requireOwner) — hiding the buttons is not enough on its own.
import { revalidatePath } from 'next/cache'
import { supabase } from '@/lib/supabase'
import { requireOwner, logActivity, newSetupToken, baseUrl, USERNAME_RE, Forbidden, type AppUser } from '@/lib/users'
import { tweaksFromChecked, GRANTABLE } from '@/lib/perms'
import { sendWithButtons } from '@/lib/telegram'
import { loadBriefData, sendBrief, ownerChatId, esc } from '@/lib/brief'

export type AdminResult = { ok: boolean; message: string; link?: string }

const fail = (e: unknown): AdminResult => ({
  ok: false,
  message: e instanceof Forbidden ? e.message : 'Something went wrong — please try again.',
})

async function getUser(id: number): Promise<AppUser | null> {
  const { data } = await supabase.from('app_users').select('*').eq('id', id).maybeSingle()
  return data as AppUser | null
}

async function issueLink(id: number): Promise<string> {
  const t = newSetupToken()
  const { error } = await supabase.from('app_users').update({ setup_token_hash: t.hash, setup_expires_at: t.expires }).eq('id', id)
  if (error) throw new Error(error.message)
  return `${await baseUrl()}/setup?token=${t.token}`
}

export async function createPerson(input: { display_name: string; username: string; role: string; checked?: string[] }): Promise<AdminResult> {
  try {
    const me = await requireOwner()
    const display_name = input.display_name.trim()
    const username = input.username.trim().toLowerCase()
    const role = input.role === 'owner' ? 'owner' : 'staff'
    if (!display_name) return { ok: false, message: 'Please enter their name.' }
    if (!USERNAME_RE.test(username)) return { ok: false, message: 'Username: 3–30 lowercase letters, numbers, dots, dashes or underscores (no spaces).' }
    const { data: taken } = await supabase.from('app_users').select('id').eq('username', username).maybeSingle()
    if (taken) return { ok: false, message: `The username "${username}" is already taken.` }

    const tweaks = role === 'staff' && input.checked ? tweaksFromChecked(input.checked) : { extra_tabs: [], removed_tabs: [] }
    const { data, error } = await supabase
      .from('app_users')
      .insert({ display_name, username, role, ...tweaks, active: true })
      .select('id')
      .single()
    if (error || !data) return { ok: false, message: 'Could not create the account.' }

    const link = await issueLink(data.id)
    // Ask the owner on Telegram whether this person should get the 9am brief.
    const owner = ownerChatId()
    if (owner) {
      await sendWithButtons(owner, `👋 You added <b>${esc(display_name)}</b>. Send the 9am brief to ${esc(display_name)} too?\n<i>(Team members get deliveries + leads only — no money.)</i>`, [[
        { text: 'Yes', callback_data: `bri:y:${data.id}` },
        { text: 'No', callback_data: `bri:n:${data.id}` },
      ]]).catch(() => null)
    }
    await logActivity(me, 'user.create', `Added ${display_name} (${username}) as ${role === 'owner' ? 'Owner' : 'Staff'}`, { user_id: data.id })
    revalidatePath('/admin')
    return { ok: true, message: `${display_name} added. Send them this link to choose their password (valid 72 hours):`, link }
  } catch (e) { return fail(e) }
}

export async function updateAccess(id: number, input: { display_name: string; role: string; checked: string[] }): Promise<AdminResult> {
  try {
    const me = await requireOwner()
    const u = await getUser(id)
    if (!u) return { ok: false, message: 'That person no longer exists.' }
    const role = input.role === 'owner' ? 'owner' : 'staff'
    if (u.id === me.id && role !== 'owner') return { ok: false, message: "You can't take away your own Owner role." }
    const display_name = input.display_name.trim() || u.display_name
    const tweaks = role === 'staff' ? tweaksFromChecked(input.checked) : { extra_tabs: [], removed_tabs: [] }
    const { error } = await supabase.from('app_users').update({ display_name, role, ...tweaks }).eq('id', id)
    if (error) return { ok: false, message: 'Could not save the changes.' }

    const labels = (keys: string[]) => keys.map(k => GRANTABLE.find(g => g.key === k)?.label ?? k).join(', ')
    const bits = [
      role !== u.role ? `role → ${role === 'owner' ? 'Owner' : 'Staff'}` : '',
      tweaks.extra_tabs.length ? `extra: ${labels(tweaks.extra_tabs)}` : '',
      tweaks.removed_tabs.length ? `removed: ${labels(tweaks.removed_tabs)}` : '',
      display_name !== u.display_name ? `renamed to ${display_name}` : '',
    ].filter(Boolean)
    await logActivity(me, 'user.access', `Changed access for ${display_name}${bits.length ? ` (${bits.join('; ')})` : ''}`, { user_id: id, role, ...tweaks })
    revalidatePath('/admin')
    return { ok: true, message: 'Saved. It takes effect on their next tap.' }
  } catch (e) { return fail(e) }
}

export async function setActive(id: number, active: boolean): Promise<AdminResult> {
  try {
    const me = await requireOwner()
    if (id === me.id) return { ok: false, message: "You can't switch yourself off." }
    const u = await getUser(id)
    if (!u) return { ok: false, message: 'That person no longer exists.' }
    // Switching off also bumps the session version, so they're logged out everywhere at once.
    const { error } = await supabase
      .from('app_users')
      .update(active ? { active: true } : { active: false, session_version: u.session_version + 1, setup_token_hash: null })
      .eq('id', id)
    if (error) return { ok: false, message: 'Could not save the change.' }
    await logActivity(me, active ? 'user.switch_on' : 'user.switch_off', `${active ? 'Switched on' : 'Switched off'} ${u.display_name}`, { user_id: id })
    revalidatePath('/admin')
    return { ok: true, message: active ? `${u.display_name} can log in again.` : `${u.display_name} is switched off and logged out.` }
  } catch (e) { return fail(e) }
}

export async function newPasswordLink(id: number): Promise<AdminResult> {
  try {
    const me = await requireOwner()
    const u = await getUser(id)
    if (!u) return { ok: false, message: 'That person no longer exists.' }
    if (!u.active) return { ok: false, message: 'Switch them on first.' }
    const link = await issueLink(id)
    await logActivity(me, 'user.reset_link', `Sent a new set-password link to ${u.display_name}`, { user_id: id })
    revalidatePath('/admin')
    return { ok: true, message: `New link for ${u.display_name} (valid 72 hours). Their current password keeps working until they use it:`, link }
  } catch (e) { return fail(e) }
}

// 9am brief: per-person switch + the Telegram ID it is sent to (their numeric user
// id = their private chat id with the bot, once they've pressed Start).
export async function setBriefPrefs(id: number, input: { opt_in: boolean; telegram_user_id: string }): Promise<AdminResult> {
  try {
    const me = await requireOwner()
    const u = await getUser(id)
    if (!u) return { ok: false, message: 'That person no longer exists.' }
    const raw = input.telegram_user_id.trim()
    if (raw && !/^\d{5,15}$/.test(raw)) return { ok: false, message: 'Telegram ID is the number @userinfobot shows (digits only).' }
    if (input.opt_in && !raw) return { ok: false, message: 'Add their Telegram ID first, so the brief can reach them.' }
    const { error } = await supabase.from('app_users')
      .update({ brief_opt_in: input.opt_in, telegram_user_id: raw ? Number(raw) : null }).eq('id', id)
    if (error) return { ok: false, message: 'Could not save — has supabase/brief.sql been run?' }
    await logActivity(me, 'user.brief', `${input.opt_in ? 'Turned on' : 'Turned off'} the 9am brief for ${u.display_name}`, { user_id: id })
    revalidatePath('/admin')
    return { ok: true, message: input.opt_in ? `${u.display_name} will get the 9am brief (deliveries + leads). They must have pressed Start on the bot.` : `${u.display_name} won't get the 9am brief.` }
  } catch (e) { return fail(e) }
}

// "Send test brief now" — builds today's brief and sends it to the owner only,
// marked 🧪 TEST. Doesn't touch brief_log (the real 9am still goes), doesn't log
// suggestions, and doesn't run the agent sweep. No CRON_SECRET involved.
export async function sendTestBrief(): Promise<AdminResult> {
  try {
    const me = await requireOwner()
    if (me.role !== 'owner') return { ok: false, message: 'Owner only.' }
    const chat = ownerChatId()
    if (!chat) return { ok: false, message: 'OWNER_CHAT_ID is not set.' }
    const data = await loadBriefData()
    const res = await sendBrief(data, [{ chatId: chat, audience: 'owner', name: 'Yuan' }], { test: true })
    await logActivity(me, 'brief.test', 'Sent a test 9am brief to the owner')
    return res.delivered.length
      ? { ok: true, message: 'Sent 🧪 — check Telegram.' }
      : { ok: false, message: 'Telegram did not accept it — check the bot token / OWNER_CHAT_ID.' }
  } catch (e) { return fail(e) }
}

// 🤖 Telegram bot address — which web address Telegram delivers bot messages to.
// The bot token never leaves the server; only the address is shown.
export async function checkBotAddress(): Promise<AdminResult> {
  try {
    const me = await requireOwner()
    if (me.role !== 'owner') return { ok: false, message: 'Owner only.' }
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
    if (!token) return { ok: false, message: 'TELEGRAM_BOT_TOKEN is not set.' }
    const res = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`)
    const body = await res.json().catch(() => ({}))
    if (!body.ok) return { ok: false, message: `Telegram said no: ${body.description ?? res.status}` }
    const r = body.result ?? {}
    const here = `${await baseUrl()}/api/telegram`
    const url: string = r.url || '(not set)'
    const err = r.last_error_message ? ` Last error: ${r.last_error_message}.` : ''
    return { ok: true, message: `Bot points to: ${url}${url === here ? ' ✅ (this address)' : ` — not this address (${here}).`}${err}` }
  } catch (e) { return fail(e) }
}

export async function pointBotHere(): Promise<AdminResult> {
  try {
    const me = await requireOwner()
    if (me.role !== 'owner') return { ok: false, message: 'Owner only.' }
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
    if (!token || !secret) return { ok: false, message: 'TELEGRAM_BOT_TOKEN or TELEGRAM_WEBHOOK_SECRET is not set.' }
    const base = await baseUrl()
    if (!base.startsWith('https://')) return { ok: false, message: `Open the app on its live address first (this is ${base}).` }
    const url = `${base}/api/telegram`
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, secret_token: secret }),
    })
    const body = await res.json().catch(() => ({}))
    if (!body.ok) return { ok: false, message: `Telegram said no: ${body.description ?? res.status}` }
    await logActivity(me, 'bot.webhook', `Pointed the Telegram bot to ${url}`)
    return { ok: true, message: `Done — the bot now talks to ${url}. Send it a message to test.` }
  } catch (e) { return fail(e) }
}
