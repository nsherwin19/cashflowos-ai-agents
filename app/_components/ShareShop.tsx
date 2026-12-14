'use client'
import { useEffect, useRef, useState } from 'react'

// 📤 Share button that sits next to "Online shop" in the sidebar.
// One tap → pick a channel. The link is always this app's own /order page.
// • WhatsApp / Telegram: open with the link already filled in.
// • Messenger: on a phone opens the Messenger app with the link; on a computer
//   copies the link and opens messenger.com so you can paste it.
// • Instagram has no "share a link" web address, so we copy the link and open
//   Instagram DMs — just paste.
// • "More…" uses the phone's own share sheet (shows IG, Messenger, etc.).
const TEXT = 'Order from The Yuán Family Orchard 🌱'

export default function ShareShop() {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const [note, setNote] = useState('')
  const btn = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const link = () => `${window.location.origin}/order`
  const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  const copy = async () => {
    try { await navigator.clipboard.writeText(link()); return true } catch { return false }
  }
  const flash = (m: string) => { setNote(m); setTimeout(() => setNote(''), 2500) }
  const go = (url: string) => { window.open(url, '_blank', 'noopener,noreferrer'); setOpen(false) }

  const toggle = () => {
    const r = btn.current?.getBoundingClientRect()
    if (r) setPos({ top: Math.min(r.bottom + 6, window.innerHeight - 330), left: r.right + 8 })
    setOpen(v => !v)
    setNote('')
  }

  const items: { ico: string; label: string; run: () => void | Promise<void> }[] = [
    { ico: '💬', label: 'WhatsApp', run: () => go(`https://wa.me/?text=${encodeURIComponent(`${TEXT}: ${link()}`)}`) },
    { ico: '✈️', label: 'Telegram', run: () => go(`https://t.me/share/url?url=${encodeURIComponent(link())}&text=${encodeURIComponent(TEXT)}`) },
    {
      ico: '💙', label: 'Messenger', run: async () => {
        if (isPhone()) { window.location.href = `fb-messenger://share/?link=${encodeURIComponent(link())}`; setOpen(false); return }
        await copy(); flash('Link copied — paste it in Messenger'); window.open('https://www.messenger.com/', '_blank', 'noopener,noreferrer')
      },
    },
    {
      ico: '📸', label: 'Instagram', run: async () => {
        await copy(); flash('Link copied — paste it in your IG DM or bio')
        window.open('https://www.instagram.com/direct/inbox/', '_blank', 'noopener,noreferrer')
      },
    },
    { ico: '🔗', label: 'Copy link', run: async () => { flash((await copy()) ? 'Link copied ✓' : 'Could not copy — ' + link()) } },
  ]
  if (typeof navigator !== 'undefined' && 'share' in navigator) {
    items.push({
      ico: '📤', label: 'More…', run: async () => {
        try { await navigator.share({ title: 'Yuan Family Orchard', text: TEXT, url: link() }) } catch { /* cancelled */ }
        setOpen(false)
      },
    })
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`nav-share${open ? ' on' : ''}`}
        aria-label="Share the online shop link"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Share shop link"
        onClick={toggle}
      >
        📤
      </button>
      {open ? (
        <div ref={panel} className="share-pop" role="menu" style={{ top: pos.top, left: pos.left }}>
          <p className="share-title">Share your shop</p>
          {items.map(it => (
            <button key={it.label} type="button" role="menuitem" className="share-item" onClick={() => it.run()}>
              <span aria-hidden="true">{it.ico}</span> {it.label}
            </button>
          ))}
          {note ? <p className="share-note">{note}</p> : null}
        </div>
      ) : null}
    </>
  )
}
