'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { shrink } from '@/app/_components/shrink'

export default function VaultUpload() {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const router = useRouter()

  async function send(file: File) {
    setBusy(true)
    setMsg(null)
    try {
      const blob = await shrink(file)
      const fd = new FormData()
      const name = blob.type === 'application/pdf' ? file.name : file.name.replace(/\.\w+$/, '') + '.jpg'
      fd.append('file', new File([blob], name, { type: blob.type || file.type }))
      const res = await fetch('/api/vault/upload', { method: 'POST', body: fd })
      const b = await res.json().catch(() => ({ ok: false, message: 'Upload failed — try again.' }))
      setMsg({ ok: !!b.ok, text: b.message })
      if (b.ok) router.refresh()
    } catch {
      setMsg({ ok: false, text: 'Couldn’t upload — check your connection and try again.' })
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="upload-card">
      <div>
        <p className="uc-title">Upload a receipt</p>
        <p className="cap tight">Take a photo or choose a PDF. The robot reads it and sends it to the owner to approve.</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        hidden
        onChange={e => { const f = e.target.files?.[0]; if (f) send(f) }}
      />
      <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Reading…' : '📸 Upload receipt'}
      </button>
      {msg ? <p className={`note ${msg.ok ? 'ok' : 'err'}`} style={{ flexBasis: '100%' }}>{msg.text}</p> : null}
    </div>
  )
}
