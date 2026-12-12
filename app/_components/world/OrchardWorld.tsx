'use client'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { WorldSign } from './World'

// The 3D engine is big, so it loads only in the browser, after the page shows.
const World = dynamic(() => import('./World'), {
  ssr: false,
  loading: () => <div className="world-loading"><span>🌱</span> Growing your orchard…</div>,
})

// Signs and speech bubbles are normal page elements laid over the 3D canvas;
// the scene moves each one above its building / fruit every frame.
export default function OrchardWorld({ signs, name, hello, sub }: { signs: WorldSign[]; name: string; hello: string; sub: string }) {
  const [touch, setTouch] = useState(false)
  useEffect(() => { setTouch(window.matchMedia('(pointer: coarse)').matches) }, [])
  // only one sign is open at a time; tapping a building opens its sign too
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    const on = (e: Event) => {
      const href = (e as CustomEvent<string | null>).detail
      const hit = href ? signs.find(x => x.href === href)?.key ?? null : null
      setOpen(cur => (hit && cur !== hit ? hit : null))
    }
    window.addEventListener('yuan-sign', on)
    return () => window.removeEventListener('yuan-sign', on)
  }, [signs])
  return (
    <section className="world" aria-label="Your orchard">
      <div className="world-canvas">
        <World signs={signs} name={name} touch={touch} />
        {signs.map(s => (
          <div key={s.key} id={`ws-${s.key}`} className={`w-sign${s.alert ? ' alert' : ''}${open === s.key ? ' open' : ''}`}>
            <button type="button" className="w-ico" aria-expanded={open === s.key} aria-label={s.title}
              onClick={() => setOpen(cur => (cur === s.key ? null : s.key))}>{s.ico}</button>
            {open === s.key ? (
              <span className="w-txt">
                <b>{s.title}</b>
                {s.value ? <i>{s.value}</i> : null}
                <Link href={s.href} className="w-go">Open ›</Link>
              </span>
            ) : null}
          </div>
        ))}
        {['durian', 'mangosteen', 'passion', 'rambutan'].map(k => (
          <div key={k} id={`wb-${k}`} className="w-bubble2" aria-live="polite" />
        ))}
      </div>
      <div className="world-hello">
        <p className="hero-tag">🌱 From our orchard to your table</p>
        <h1 className="hero-h">{hello}</h1>
        <p className="hero-sub">{sub}</p>
      </div>
      <p className="world-hint">{touch ? 'Tap an icon to peek · tap a fruit to say hi' : 'Click an icon to peek · click a fruit to say hi'}</p>
    </section>
  )
}
