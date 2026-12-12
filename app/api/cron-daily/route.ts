import { getRecords, todayISO } from '@/lib/records'
import { sendMessage } from '@/lib/telegram'
import { propose, proposeAndNotify, runAutopilot } from '@/lib/actions'
import { SCHEDULED, type ProposalDraft } from '@/agents/registry'
import { mytToday } from '@/lib/leads'
import {
  loadBriefData, briefRecipients, sendBrief, claimBriefDay, finishBriefDay,
  claimSweep, logSuggestions, ownerChatId,
} from '@/lib/brief'

// 🔒 Don't edit — this keeps your robot safe.
// THE ONE daily cron. Two schedules call it:
//   • Supabase pg_cron at 00:00 UTC (= 8:00am Malaysia) — the main send, and
//   • Vercel Cron at 00:30 UTC — a BACKUP that is a no-op if today's brief went.
// It runs, at most once per Malaysia calendar day (guarded by the brief_log table):
//   ① the 8am brief (lib/brief.ts) — deliveries, leads, who to message, approvals,
//      plus the optional Jarvis note (only if ANTHROPIC_API_KEY is set), then
//   ② a sweep of every 'daily' scheduled agent — each only CREATES proposals
//      (still passes through the ASK zone; nothing executes here).
//
// AUTH FAILS CLOSED: this endpoint can spend credit + create proposals, so with no
// CRON_SECRET set it returns 401 to everyone. There is NO ?force / ?preview here —
// the owner's "Send test brief now" button in Admin is a logged-in server action.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  // ---- FAIL-CLOSED Bearer. Unset secret ⇒ 401 (never open). ----
  const secret = process.env.CRON_SECRET?.trim()
  const authed = !!secret && req.headers.get('authorization') === `Bearer ${secret}`
  if (!authed) return new Response('forbidden', { status: 401 })

  const day = mytToday()

  // ① THE BRIEF — once per Malaysia day.
  const { claim, delivered: already } = await claimBriefDay(day)
  let brief: Record<string, unknown> = { status: claim }
  if (claim === 'go' || claim === 'nolog') {
    const [data, to] = await Promise.all([loadBriefData(), briefRecipients()])
    const res = await sendBrief(data, to, { skip: already })
    const ok = res.failed.length === 0
    if (claim === 'go') await finishBriefDay(day, { delivered: res.delivered, total: to.length, ok })
    if (res.delivered.includes(ownerChatId())) await logSuggestions(day, data.suggestions)
    brief = { status: ok ? 'sent' : 'partial', sent: res.delivered.length, failed: res.failed.length, recipients: to.length }
  }

  // ② SWEEP the scheduled agents — once per day, CREATE proposals only.
  let created = 0
  let swept = false
  if (await claimSweep(day, claim !== 'nolog')) {
    swept = true
    created = await sweepAgents()
  }

  return Response.json({ ok: true, day, brief, swept, proposals_created: created })
}

async function sweepAgents(): Promise<number> {
  const rows = await getRecords()
  const today = todayISO()
  const owner = process.env.OWNER_CHAT_ID?.trim()
  let created = 0
  for (const agent of SCHEDULED) {
    let drafts: ProposalDraft[] = []
    try {
      drafts = agent.check(rows, today)
    } catch (e) {
      console.error(`[CFO] scheduled check "${agent.key}" threw:`, e)
      continue
    }
    for (const d of drafts) {
      // 🟢 GRADUATED (auto) — the owner has taught this one; run it once, then tell
      // them. Still the same claim-check funnel, still undoable, still audited.
      if (d.auto) {
        const done = await runAutopilot(agent.key, d.payload)
        if (done) {
          created++
          if (owner) {
            await sendMessage(
              owner,
              `🟢 <b>${agent.label}</b> handled this for you: ${d.text}\n` +
                `Reply <code>/undo-${done.row.id}</code> within 24h to reverse.`,
            )
          }
        }
        continue
      }
      // 🟡 ASK-FIRST (the default) — create the proposal and surface the buttons.
      const row = owner
        ? await proposeAndNotify({
            agentKey: agent.key,
            idempotencyKey: d.idempotencyKey,
            payload: d.payload,
            chatId: owner,
            text: d.text,
          })
        : await propose({ agentKey: agent.key, idempotencyKey: d.idempotencyKey, payload: d.payload })
      if (row) created++
    }
  }
  return created
}
