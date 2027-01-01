'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { shrink } from '@/app/_components/shrink'
import { EXPENSE_TYPES, money, typeInfo, type Draft } from '@/lib/expense-types'
import { addExpenses, changeExpense, removeExpense } from './actions'

type Form = Omit<Draft, 'amount'> & { amount: string; twin?: boolean }
// One screenshot (or one typed expense) waiting to be checked and saved.
type Card = { key: number; file: { sha: string; mime: string } | null; image: string | null; name: string; note: string; income?: boolean; items: Form[] }
const toForm = (d: Draft & { twin?: boolean }): Form => ({ ...d, amount: d.amount ? d.amount.toFixed(2) : '' })
const toDraft = (f: Form) => ({ title: f.title, amount: Number(f.amount), date: f.date, type: f.type })
const blank = (today: string): Form => ({ title: '', amount: '', date: today, type: 'delivery', sure: true })

function Fields({ f, today, onChange }: { f: Form; today: string; onChange: (f: Form) => void }) {
  return (
    <div className="exp-fields">
      <label className="w">What for<input value={f.title} maxLength={120} placeholder="e.g. Lalamove to Cheras" onChange={e => onChange({ ...f, title: e.target.value })} /></label>
      <label>Amount (RM)<input value={f.amount} type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" onChange={e => onChange({ ...f, amount: e.target.value })} /></label>
      <label>Date<input value={f.date} type="date" max={today} onChange={e => onChange({ ...f, date: e.target.value })} /></label>
      <div className="exp-types" role="group" aria-label="Category">
        {EXPENSE_TYPES.map(t => <button key={t.key} type="button" aria-pressed={f.type === t.key} onClick={() => onChange({ ...f, type: t.key })}>{t.ico} {t.label}</button>)}
      </div>
    </div>
  )
}

export function AddExpense({ today }: { today: string }) {
  const input = useRef<HTMLInputElement>(null)
  const nextKey = useRef(1)
  const [cards, setCards] = useState<Card[]>([])
  const [busy, setBusy] = useState('')
  const [msgs, setMsgs] = useState<{ ok: boolean; text: string }[]>([])
  const [saving, start] = useTransition()
  const router = useRouter()
  const unsaved = cards.length > 0
  useEffect(() => { // closing the page with unsaved screenshots asks first
    if (!unsaved) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [unsaved])

  const drop = (c: Card) => { if (c.image) URL.revokeObjectURL(c.image); setCards(cs => cs.filter(x => x.key !== c.key)) }
  const setItems = (key: number, fn: (items: Form[]) => Form[]) => setCards(cs => cs.map(c => (c.key === key ? { ...c, items: fn(c.items) } : c)))

  async function read(files: File[]) {
    setMsgs([])
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      setBusy(files.length > 1 ? `Reading ${i + 1} of ${files.length}…` : 'Reading…')
      const bad = (text: string) => setMsgs(m => [...m, { ok: false, text: files.length > 1 ? `Screenshot ${i + 1}: ${text}` : text }])
      try {
        const blob = await shrink(file)
        const fd = new FormData()
        fd.append('file', new File([blob], 'expense', { type: blob.type || file.type }))
        const b = await (await fetch('/api/expenses/read', { method: 'POST', body: fd })).json()
        if (!b.ok) { bad(b.message || 'could not be read. Please try again.'); continue }
        const note = b.kind === 'money_in' ? 'This looks like money coming in, such as a customer paying you. Skip it unless it really is an expense.'
          : !b.items.length ? 'I couldn’t read an amount. Please type it in.' : ''
        const card: Card = {
          key: nextKey.current++, file: { sha: b.sha, mime: b.mime }, name: file.name, note, income: b.kind === 'money_in',
          image: blob.type.startsWith('image/') ? URL.createObjectURL(blob) : null,
          items: b.items.length ? b.items.map(toForm) : [blank(today)],
        }
        setCards(cs => cs.some(c => c.file?.sha === b.sha) ? cs : [...cs, card])
      } catch { bad('could not be uploaded. Check your connection and try again.') }
    }
    setBusy('')
    if (input.current) input.current.value = ''
  }

  const save = (list: Card[]) => start(async () => {
    setMsgs([])
    let n = 0, sum = 0
    for (const c of list) {
      const r = await addExpenses(c.items.map(toDraft), c.file).catch(() => ({ ok: false, message: 'Could not save. Please try again.' }))
      if (r.ok) { n += c.items.length; sum += c.items.reduce((s, f) => s + Number(f.amount), 0); drop(c) }
      else setMsgs(m => [...m, { ok: false, text: r.message || 'Could not save.' }])
    }
    if (n) setMsgs(m => [{ ok: true, text: `Saved ${n} expense${n > 1 ? 's' : ''}, ${money(sum)}.` }, ...m])
    router.refresh()
  })

  // The same trip on two screenshots, or already saved earlier.
  const seen = new Map<string, number>()
  const same = (f: Form) => `${f.title.trim().toLowerCase()}|${Number(f.amount)}|${f.date}`
  for (const c of cards) for (const f of c.items) seen.set(same(f), (seen.get(same(f)) ?? 0) + 1)
  const all = cards.filter(c => !c.income) // money coming in is never part of "Save all"
  const count = all.reduce((s, c) => s + c.items.length, 0)

  return (
    <section aria-label="Add expenses">
      <div className="upload-card">
        <div>
          <p className="uc-title">Add expenses</p>
          <p className="cap tight">Choose one or more screenshots, photos or PDFs. I fill in the details and you check them.</p>
        </div>
        <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={e => { const f = [...(e.target.files ?? [])]; if (f.length) read(f) }} />
        <div className="exp-btns">
          <button type="button" className="btn" disabled={!!busy || saving} onClick={() => input.current?.click()}>{busy || '📸 Add screenshots'}</button>
          <button type="button" className="btn ghost" disabled={saving} onClick={() => setCards(cs => [...cs, { key: nextKey.current++, file: null, image: null, name: '', note: '', items: [blank(today)] }])}>Type it in</button>
        </div>
      </div>
      <div aria-live="polite">{msgs.map((m, i) => <p key={i} className={`note ${m.ok ? 'ok' : 'err'} exp-note`}>{m.text}</p>)}</div>

      {cards.map(c => (
        <div className="panel exp-card" key={c.key}>
          {c.image ? <a href={c.image} target="_blank" rel="noreferrer" className="exp-shot"><img src={c.image} alt="Your screenshot" /></a> : null}
          <div className="exp-items">
            {c.note ? <p className="exp-warn">{c.note}</p> : null}
            {c.items.map((f, i) => (
              <div className="exp-item" key={i}>
                <Fields f={f} today={today} onChange={n => setItems(c.key, xs => xs.map((x, j) => (j === i ? { ...n, twin: false } : x)))} />
                {!f.sure ? <p className="exp-warn">I’m not sure about this one. Please check the amount.</p> : null}
                {f.noDate ? <p className="exp-warn">I couldn’t find a date, so check this one.</p> : null}
                {f.twin || (f.title && seen.get(same(f))! > 1) ? <p className="exp-warn">This looks the same as another expense. Skip it if it’s a repeat.</p> : null}
                {c.items.length > 1 ? <button type="button" className="exp-link" onClick={() => setItems(c.key, xs => xs.filter((_, j) => j !== i))}>Skip this one</button> : null}
              </div>
            ))}
            <div className="exp-btns">
              <button type="button" className="btn sm" disabled={saving} onClick={() => save([c])}>{c.items.length > 1 ? `Save these ${c.items.length}` : 'Save'}</button>
              <button type="button" className="btn sm ghost" disabled={saving} onClick={() => drop(c)}>{c.file ? 'Skip' : 'Cancel'}</button>
            </div>
          </div>
        </div>
      ))}
      {all.length > 1 ? <p className="exp-all"><button type="button" className="btn" disabled={saving || !!busy} onClick={() => save(all)}>{saving ? 'Saving…' : `Save all ${count} expenses`}</button></p> : null}
    </section>
  )
}

export type RowData = { id: number; d: Draft; when: string; image: string | null }

// The list keeps the last removed expense, so Undo stays after the page refreshes.
export function ExpenseList({ rows, today, empty }: { rows: RowData[]; today: string; empty: string }) {
  const [gone, setGone] = useState<{ id: number; title: string } | null>(null)
  const [msg, setMsg] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  const back = (id: number) => start(async () => {
    const r = await removeExpense(id, false).catch(() => ({ ok: false, message: 'Could not put it back. Please try again.' }))
    if (r.ok) { setGone(null); setMsg(''); router.refresh() } else setMsg(r.message || 'Could not put it back.')
  })
  return (
    <>
      <div aria-live="polite">{gone ? <p className="note ok exp-note">Removed {gone.title}. <button type="button" className="btn sm ghost" disabled={pending} onClick={() => back(gone.id)}>↩ Undo</button> {msg}</p> : null}</div>
      {rows.length ? <ul className="panel exp-list">{rows.map(r => <ExpenseRow key={r.id} {...r} today={today} onGone={() => { setMsg(''); setGone({ id: r.id, title: r.d.title }) }} />)}</ul> : <div className="empty">{empty}</div>}
    </>
  )
}

function ExpenseRow({ id, d, when, image, today, onGone }: RowData & { today: string; onGone: () => void }) {
  const [edit, setEdit] = useState<Form | null>(null)
  const [msg, setMsg] = useState('')
  const [pending, start] = useTransition()
  const router = useRouter()
  const t = typeInfo(d.type)
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, done: () => void) => start(async () => {
    const r = await fn().catch(() => ({ ok: false, message: 'Could not save. Please try again.' }))
    setMsg(r.ok ? '' : r.message || 'Could not save.')
    if (r.ok) done()
  })
  return (
    <li className="exp-row">
      <div className="exp-what"><b>{d.title}</b><small>{when} · {t.ico} {t.label}{image ? <> · <a href={image} target="_blank" rel="noreferrer">See screenshot</a></> : null}</small></div>
      <b className="exp-amt">{money(d.amount)}</b>
      <button type="button" className="btn sm ghost" aria-expanded={!!edit} aria-label={`Edit ${d.title}`} onClick={() => { setMsg(''); setEdit(edit ? null : toForm(d)) }}>{edit ? 'Close' : 'Edit'}</button>
      {edit ? (
        <div className="exp-edit">
          <Fields f={edit} today={today} onChange={setEdit} />
          <div className="exp-btns">
            <button type="button" className="btn sm" disabled={pending} onClick={() => run(() => changeExpense(id, toDraft(edit)), () => { setEdit(null); router.refresh() })}>Save changes</button>
            <button type="button" className="btn sm danger" disabled={pending} onClick={() => run(() => removeExpense(id, true), () => { setEdit(null); onGone(); router.refresh() })}>Remove</button>
            <span className="ord-msg" aria-live="polite">{msg}</span>
          </div>
        </div>
      ) : null}
    </li>
  )
}
