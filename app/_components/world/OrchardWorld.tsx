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
  return (
    <section className="world" aria-label="Your orchard">
      <div className="world-canvas">
        <World signs={signs} name={name} touch={touch} />
        {signs.map(s => (
          <Link key={s.key} id={`ws-${s.key}`} href={s.href} className={`w-sign${s.alert ? ' alert' : ''}`}>
            <span className="w-ico">{s.ico}</span>
            <span className="w-txt">
              <b>{s.title}</b>
              {s.value ? <i>{s.value}</i> : null}
            </span>
          </Link>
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
      <p className="world-hint">{touch ? 'Tap a fruit to say hi · tap a sign to open' : 'Drag to look around · click a fruit or a sign'}</p>
    </section>
  )
}
