import 'server-only'
import { randomUUID } from 'crypto'
import type { Rec } from './records'
import { rm } from './records'
import { isExpenseType, typeInfo } from './expense-types'
import { isIsoDate, myToday } from './shop-dates'
import { runAutopilot, proposeAndNotify } from './actions'
import { draftLead, createLead, leadButtons, mytToday } from './leads'
import { sendWithButtons } from './telegram'

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))

// 🔒 Don't edit — this keeps your robot safe.
// The Jarvis bot's WRITE hands (V2). Where lib/bot-tools.ts only READS, these
// tools ACT — but every one of them goes through the SAME approval engine the
// photo pipeline uses (lib/actions.ts), so the autonomy dial applies exactly:
//   🟢 small + reversible (add a task/lead, a small expense) → autopilot: it runs
//      once, then tells you, with a /undo escape hatch.
//   🟡 money / pipeline truth (log income, mark an invoice paid, move a lead,
//      a big expense) → propose: Approve/Reject buttons go to Telegram; nothing
//      happens until you tap ✅.
//   🔴 message a customer / move money / delete → NOT a tool. It does not exist.
// Nothing here writes a row directly — it all funnels through runAutopilot /
// proposeAndNotify, which is the only once-only execution path.

// The tool schemas handed to Claude alongside the read tools. Claude picks one
// when the owner asks to add/log/mark/update something.
export const BOT_ACTION_TOOLS = [
  {
    name: 'log_expense',
    description:
      'Record a business expense (cash out) from what the owner typed (no photo). At or under the ' +
      'auto-file threshold it files itself (🟢, undoable); over it, it asks the owner to approve (🟡). ' +
      'Use for "log RM45 Grab", "I spent 1200 on Facebook ads".',
    input_schema: {
      type: 'object' as const,
      properties: {
        merchant: { type: 'string', description: 'Short: what it was for and/or who was paid, e.g. "Lalamove to Cheras", "Bubble wrap, Shopee".' },
        amount: { type: 'number', description: 'Amount in RM.' },
        category: {
          type: 'string', enum: ['packaging', 'delivery', 'other'],
          description: 'packaging = boxes, containers, tape, stickers, labels, gloves, ice packs, bags. delivery = Lalamove, Grab, courier, petrol, toll, parking. other = everything else (buying fruit, ads, food, tools).',
        },
        date: { type: 'string', description: 'YYYY-MM-DD it was paid. Leave out for today.' },
        line: { type: 'string', enum: ['duryuan', 'passionfruit', 'honey', 'goldenbox', 'none'], description: 'Leave out for the durian season. Set only if the owner says it was for another product, or "none" if it has nothing to do with the durian business.' },
      },
      required: ['merchant', 'amount', 'category'],
    },
  },
  {
    name: 'add_task',
    description:
      'Add an open task/to-do. Reversible, so it just does it (🟢) and gives an /undo. ' +
      'Use for "add task: chase supplier Friday", "remind me to call the printer".',
    input_schema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string', description: 'What the task is.' },
        due_date: { type: 'string', description: 'Optional YYYY-MM-DD deadline.' },
        owner: { type: 'string', description: 'Optional person responsible.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_lead',
    description:
      'Add a new lead / follow-up to the pipeline. Reversible, so it just does it (🟢) with an /undo, and sends ' +
      '[✅ Done] [⏰ Tomorrow] [🗓 Next week] buttons; it also appears in the 8am brief on its follow-up date. ' +
      'Use for "add lead Angela, RM8000, ig", "new lead: Koperasi ABC", "follow up with Mei Ling 012-3456789 next week about Royale".',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Lead / person / company name.' },
        value: { type: 'number', description: 'Optional deal value in RM.' },
        stage: {
          type: 'string',
          enum: ['new', 'contacted', 'appointment', 'closed', 'nurture'],
          description: 'Optional starting stage. Default new.',
        },
        source: { type: 'string', description: 'Optional where it came from (ig, referral, ad).' },
        phone: { type: 'string', description: 'Optional phone number exactly as given.' },
        note: { type: 'string', description: 'Optional what it is about, e.g. "wants 2 Royale boxes for CNY".' },
        follow_up: { type: 'string', description: 'Optional YYYY-MM-DD follow-up date. Default tomorrow (Malaysia time).' },
      },
      required: ['name'],
    },
  },
  {
    name: 'save_customer',
    description:
      'Save a customer to the master customer list (Customers tab): adds a NEW customer, or UPDATES an ' +
      'existing one (matched by phone number or exact name) with any new phone / address / area / ' +
      'postcode / notes. Reversible, so it just does it (🟢) and gives an /undo. Use when the owner ' +
      'forwards or types customer details, e.g. "new customer: Mei Ling 012-3456789, 8 Jalan SS2/24 PJ", ' +
      '"Jacey moved to 5 Jalan Ampang", "save this order: Ali, 019-..., deliver to ...". Pull out only ' +
      'the customer fields; ignore the order items. If it returns "possible_match", ask the owner ' +
      'whether it is one of those customers (then call again with customer_id) or a new person (call ' +
      'again with create_new: true).',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Customer name as the owner wrote it. May be left out when only a phone number identifies an existing customer.' },
        phone: { type: 'string', description: 'Phone number exactly as given, e.g. 012-345 6789.' },
        address: { type: 'string', description: 'Full delivery address as given (include area + postcode if given).' },
        area: { type: 'string', description: 'Optional area / town, e.g. Sierramas, Subang.' },
        postcode: { type: 'string', description: 'Optional 5-digit postcode.' },
        notes: { type: 'string', description: 'Optional note about the customer (preferences, who referred them).' },
        customer_id: { type: 'number', description: 'Only when the owner confirmed which existing customer to update.' },
        create_new: { type: 'boolean', description: 'Only when the owner confirmed this is a NEW person despite a similar name.' },
      },
      required: [],
    },
  },
  {
    name: 'log_cash_in',
    description:
      'Record money coming IN / an invoice raised. Because it changes the money picture it always ' +
      'asks first (🟡 Approve). Use for "log RM5000 from Koochester", "invoice ABC 3200".',
    input_schema: {
      type: 'object' as const,
      properties: {
        source: { type: 'string', description: 'Who it is from / what it is for.' },
        amount: { type: 'number', description: 'Amount in RM.' },
        customer: { type: 'string', description: 'Optional customer name.' },
      },
      required: ['source', 'amount'],
    },
  },
  {
    name: 'mark_invoice_paid',
    description:
      'Mark an existing unpaid invoice (cash_in) as PAID. Money truth → asks first (🟡 Approve). ' +
      'Give the customer name or invoice title; if it is unclear which one, I will list the matches. ' +
      'Use for "mark Angela\'s invoice paid", "the ABC invoice is settled".',
    input_schema: {
      type: 'object' as const,
      properties: {
        invoice: { type: 'string', description: 'Customer name or invoice title to match.' },
      },
      required: ['invoice'],
    },
  },
  {
    name: 'update_lead_status',
    description:
      'Move a lead to a new pipeline stage. Pipeline truth → asks first (🟡 Approve). ' +
      'Use for "move Angela to appointment", "mark Koochester closed".',
    input_schema: {
      type: 'object' as const,
      properties: {
        lead: { type: 'string', description: 'Lead / customer name to match.' },
        stage: {
          type: 'string',
          enum: ['new', 'contacted', 'appointment', 'closed', 'nurture'],
          description: 'The stage to move them to.',
        },
      },
      required: ['lead', 'stage'],
    },
  },
]

export const ACTION_TOOL_NAMES = new Set(BOT_ACTION_TOOLS.map(t => t.name))

export type BotActionCtx = { chatId: number; thresholdRM: number; rows: Rec[] }

// Find at most a few candidate rows by fuzzy name/title match within a category.
function matchRows(rows: Rec[], category: string, q: string, unpaidOnly = false): Rec[] {
  const needle = q.toLowerCase().trim()
  return rows.filter(r => {
    if (r.category !== category) return false
    if (unpaidOnly && ['paid', 'done', 'closed', 'reversed'].includes((r.status || '').toLowerCase())) return false
    const hay = `${r.title} ${r.meta?.customer || ''} ${r.meta?.company || ''}`.toLowerCase()
    return needle ? hay.includes(needle) : false
  })
}

// ------------------------------------------------------------
// runBotAction — execute ONE action tool. Returns a compact JSON string the loop
// feeds back to Claude (so Claude can phrase the final reply, including any /undo
// id or "tap Approve above"). Every write goes through the CAS engine; a duplicate
// or lost race degrades to a calm status. Never throws.
// ------------------------------------------------------------
export async function runBotAction(name: string, input: any, ctx: BotActionCtx): Promise<string> {
  const { chatId, thresholdRM, rows } = ctx
  try {
    // ---- 🟢/🟡 log_expense — mirrors the photo pipeline's dial, text-first. ----
    if (name === 'log_expense') {
      const amount = Number(input?.amount)
      const merchant = String(input?.merchant || '').trim()
      if (!Number.isFinite(amount) || amount <= 0) return JSON.stringify({ status: 'error', message: 'I need a positive amount to log.' })
      const type = isExpenseType(input?.category) ? input.category : 'other'
      const given = input?.date && isIsoDate(input.date) ? input.date : myToday()
      const date = given > myToday() ? myToday() : given
      const payload = {
        kind: 'receipt', amount, merchant, type, date,
        line: input?.line || 'duryuan',
        category: typeInfo(type).label,
        note: 'Logged via Jarvis (typed, no photo)',
        idempotencyKey: randomUUID(),
      }
      if (amount <= thresholdRM) {
        const done = await runAutopilot('expense', { ...payload, auto: true })
        if (!done) return JSON.stringify({ status: 'noop', message: 'That looked already handled — nothing double-filed.' })
        return JSON.stringify({
          status: 'filed', zone: 'green', record_id: done.row.id,
          filed: `${rm(done.result.amount)} · ${done.result.category || 'expense'}${merchant ? ' · ' + merchant : ''}`,
          date, undo: `/undo-${done.row.id}`,
          tell_user: 'Filed. Say the category, amount and date, and offer the /undo id.',
        })
      }
      const row = await proposeAndNotify({
        agentKey: 'expense', idempotencyKey: payload.idempotencyKey, payload, chatId,
        text: `${typeInfo(type).ico} Add <b>${rm(amount)}</b>${merchant ? ` · ${esc(merchant)}` : ''} to ${typeInfo(type).label} (${date})? That is over your RM${thresholdRM} auto-file limit.`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, tell_user: `Proposed a ${rm(amount)} expense — Approve/Reject buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already waiting on your YES for this one.' },
      )
    }

    // ---- 🟢 add_task — reversible → autopilot. ----
    if (name === 'add_task') {
      const title = String(input?.title || '').trim()
      if (!title) return JSON.stringify({ status: 'error', message: 'What is the task?' })
      const done = await runAutopilot('add-task', {
        op: 'insert', category: 'task', title, status: 'open',
        due_date: input?.due_date || null,
        meta: { owner: input?.owner || undefined },
        idempotencyKey: randomUUID(),
      })
      if (!done) return JSON.stringify({ status: 'noop', message: 'Already added.' })
      return JSON.stringify({
        status: 'added', zone: 'green', record_id: done.row.id, task: title,
        due_date: input?.due_date || null, undo: `/undo-${done.row.id}`,
        tell_user: 'Added it (autopilot, reversible). Offer the /undo id.',
      })
    }

    // ---- 🟢 add_lead — reversible → autopilot, with follow-up buttons. ----
    if (name === 'add_lead') {
      const nm = String(input?.name || '').trim()
      if (!nm) return JSON.stringify({ status: 'error', message: 'What is the lead name?' })
      const value = Number(input?.value)
      const note = String(input?.note || '').trim()
      const d = draftLead(note ? `${nm} — ${note}` : nm, rows.filter(r => r.category === 'customer'), mytToday(), {
        name: nm, phone: input?.phone ? String(input.phone) : undefined, follow_up: input?.follow_up,
      })
      if (!d) return JSON.stringify({ status: 'error', message: 'What is the lead name?' })
      const saved = await createLead(d, {
        amount: Number.isFinite(value) && value > 0 ? value : 0,
        status: input?.stage && input.stage !== 'new' ? String(input.stage) : 'open',
        source: input?.source ? String(input.source) : 'telegram',
      })
      if (!saved) return JSON.stringify({ status: 'noop', message: 'Already added.' })
      await sendWithButtons(chatId, `🎯 <b>${esc(d.customer)}</b> — follow up ${d.follow_up}`, [leadButtons(saved.recordId)])
      return JSON.stringify({
        status: 'added', zone: 'green', record_id: saved.recordId, lead: d.customer,
        value: Number.isFinite(value) && value > 0 ? rm(value) : null, follow_up: d.follow_up,
        matched_saved_customer: !!d.customer_id,
        undo: `/undo-${saved.undoId}`,
        tell_user: 'Added the lead (autopilot); Done/Tomorrow/Next week buttons were sent. Offer the /undo id.',
      })
    }

    // ---- 🟢 save_customer — add or update the customer book → autopilot (undoable). ----
    if (name === 'save_customer') {
      const nm = String(input?.name || '').trim()
      if (!nm && !String(input?.phone || '').trim() && input?.customer_id == null) {
        return JSON.stringify({ status: 'error', message: 'I need the customer\'s name or phone number.' })
      }
      const clean = (v: unknown) => String(v ?? '').trim()
      const fields: Record<string, string> = {}
      for (const k of ['phone', 'address', 'area', 'postcode'] as const) if (clean(input?.[k])) fields[k] = clean(input[k])
      const notes = clean(input?.notes)

      const customers = rows.filter(r => r.category === 'customer' && (r.status || '') !== 'archived')
      const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '').replace(/^60/, '0')
      const lc = nm.toLowerCase()

      let target: Rec | undefined
      if (input?.customer_id != null) {
        target = customers.find(r => r.id === Number(input.customer_id))
        if (!target) return JSON.stringify({ status: 'not_found', message: `No customer #${input.customer_id}.` })
      } else if (!input?.create_new) {
        const ph = digits(fields.phone)
        if (ph.length >= 9) target = customers.find(r => digits(r.meta?.phone) === ph)
        if (!target && lc) target = customers.find(r => r.title.toLowerCase().trim() === lc)
        if (!target && !lc) {
          return JSON.stringify({ status: 'not_found', message: `No saved customer has phone ${fields.phone}. Ask the owner for the customer's name so I can add them.` })
        }
        if (!target) {
          const close = customers.filter(r => {
            const t = r.title.toLowerCase()
            return t.includes(lc) || lc.includes(t.split(' (')[0].trim())
          })
          if (close.length) {
            return JSON.stringify({
              status: 'possible_match',
              message: 'Similar customer(s) already saved — ask the owner: update one of these, or add as new?',
              candidates: close.slice(0, 5).map(r => ({ customer_id: r.id, name: r.title, phone: r.meta?.phone || null, address: r.meta?.address || null })),
            })
          }
        }
      }

      if (target) {
        const changed = Object.entries(fields).filter(([k, v]) => String(target!.meta?.[k] ?? '') !== v)
        if (!changed.length && (!notes || notes === target.notes)) {
          return JSON.stringify({ status: 'noop', customer: target.title, message: 'Already saved with these exact details — nothing changed.', phone: target.meta?.phone || null, address: target.meta?.address || null })
        }
        const done = await runAutopilot('save-customer', {
          op: 'update', record_id: target.id,
          meta_patch: Object.fromEntries(changed),
          notes: notes || undefined,
          idempotencyKey: randomUUID(),
        })
        if (!done) return JSON.stringify({ status: 'error', message: 'Could not update the customer — try again.' })
        return JSON.stringify({
          status: 'updated', zone: 'green', customer: target.title,
          changed: Object.fromEntries(changed.map(([k, v]) => [k, { from: target!.meta?.[k] ?? null, to: v }])),
          undo: `/undo-${done.row.id}`,
          tell_user: 'Updated the existing customer (autopilot). Say what changed and offer the /undo id.',
        })
      }

      const done = await runAutopilot('save-customer', {
        op: 'insert', title: nm, notes: notes || undefined,
        meta: { ...fields, customer: nm },
        idempotencyKey: randomUUID(),
      })
      if (!done) return JSON.stringify({ status: 'error', message: 'Could not add the customer — try again.' })
      return JSON.stringify({
        status: 'added', zone: 'green', customer: nm, ...fields,
        undo: `/undo-${done.row.id}`,
        tell_user: 'Added a new customer to the Customers tab (autopilot). Offer the /undo id.',
      })
    }

    // ---- 🟡 log_cash_in — money → ask first. ----
    if (name === 'log_cash_in') {
      const amount = Number(input?.amount)
      const source = String(input?.source || '').trim()
      if (!Number.isFinite(amount) || amount <= 0) return JSON.stringify({ status: 'error', message: 'I need a positive amount.' })
      const row = await proposeAndNotify({
        agentKey: 'log-cash-in',
        idempotencyKey: randomUUID(),
        payload: { op: 'insert', category: 'cash_in', title: source || 'Income', amount, status: 'pending', meta: { customer: input?.customer || undefined } },
        chatId,
        text: `💰 Log income <b>${rm(amount)}</b>${source ? ` from ${source}` : ''}? (Approve to add to Cash In.)`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, tell_user: `Proposed ${rm(amount)} income — buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already proposed.' },
      )
    }

    // ---- 🟡 mark_invoice_paid — resolve, then ask first. ----
    if (name === 'mark_invoice_paid') {
      const matches = matchRows(rows, 'cash_in', String(input?.invoice || ''), true)
      if (matches.length === 0) return JSON.stringify({ status: 'not_found', message: `No unpaid invoice matching "${input?.invoice}".` })
      if (matches.length > 1) {
        return JSON.stringify({ status: 'ambiguous', message: 'Which one?', candidates: matches.slice(0, 5).map(r => ({ id: r.id, title: r.title, who: r.meta?.customer || null, amount: rm(r.amount) })) })
      }
      const inv = matches[0]
      const row = await proposeAndNotify({
        agentKey: 'mark-paid',
        idempotencyKey: randomUUID(),
        payload: { op: 'update', record_id: inv.id, status: 'paid' },
        chatId,
        text: `💰 Mark <b>${inv.title}</b> (${rm(inv.amount)}) as <b>PAID</b>? (Approve to confirm.)`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, record_id: inv.id, tell_user: `Proposed marking "${inv.title}" paid — buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already proposed.' },
      )
    }

    // ---- 🟡 update_lead_status — resolve, then ask first. ----
    if (name === 'update_lead_status') {
      const stage = String(input?.stage || '').toLowerCase()
      const valid = ['new', 'contacted', 'appointment', 'closed', 'nurture']
      if (!valid.includes(stage)) return JSON.stringify({ status: 'error', message: `Stage must be one of ${valid.join(', ')}.` })
      const matches = matchRows(rows, 'lead', String(input?.lead || ''))
      if (matches.length === 0) return JSON.stringify({ status: 'not_found', message: `No lead matching "${input?.lead}".` })
      if (matches.length > 1) {
        return JSON.stringify({ status: 'ambiguous', message: 'Which lead?', candidates: matches.slice(0, 5).map(r => ({ id: r.id, name: r.meta?.customer || r.title, stage: r.status })) })
      }
      const lead = matches[0]
      const row = await proposeAndNotify({
        agentKey: 'lead-status',
        idempotencyKey: randomUUID(),
        payload: { op: 'update', record_id: lead.id, status: stage },
        chatId,
        text: `🎯 Move <b>${lead.meta?.customer || lead.title}</b> to <b>${stage}</b>? (Approve to update the pipeline.)`,
      })
      return JSON.stringify(
        row
          ? { status: 'proposed', zone: 'yellow', sent_buttons: true, record_id: lead.id, tell_user: `Proposed moving "${lead.meta?.customer || lead.title}" to ${stage} — buttons sent. Tell them to tap ✅.` }
          : { status: 'noop', message: 'Already proposed.' },
      )
    }

    return JSON.stringify({ status: 'error', message: `unknown action "${name}"` })
  } catch (e: any) {
    console.error('[CFO] bot action failed:', e)
    return JSON.stringify({ status: 'error', message: 'that action failed — try again or do it in the app' })
  }
}
