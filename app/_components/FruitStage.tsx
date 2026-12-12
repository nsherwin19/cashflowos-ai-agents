'use client'
import { useEffect, useRef, useState } from 'react'
import Fruit, { type FruitKind } from './Fruits'

// The fruit gang standing on their little hill in the dashboard banner.
//  • Eyes follow your mouse (or finger).
//  • Hover a fruit → it bounces and says hi. Click/tap → it jumps and says something new.
//  • Durian "Win" — the Yuan mascot — greets you by name.
type Cast = { kind: FruitKind; cls: string; blink: number; lines: string[] }

export default function FruitStage({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const cast: Cast[] = [
    { kind: 'mangosteen', cls: 'st-man', blink: 1.3, lines: ['Queen of fruits! 💜', 'Sweet day ahead~', 'Don’t forget your tasks!', 'Purple power! ✨'] },
    { kind: 'durian', cls: 'st-dur', blink: 0, lines: [`Hello ${name}!`, 'King of fruits, at your service 👑', 'Smell that? Success! 😋', 'Let’s sell some durians!', '#durYuan 💛'] },
    { kind: 'passion', cls: 'st-pas', blink: 2.6, lines: ['So much passion today! 💛', 'Happy Goldens!', 'Sour-sweet & proud 😎', 'Fresh from the orchard!'] },
    { kind: 'rambutan', cls: 'st-ram', blink: 3.7, lines: ['Hairy but sweet 😎', 'Hi hi hi! 👋', 'Check your customers!', 'Red hot sales! 🔥'] },
  ]
  const [say, setSay] = useState<{ who: FruitKind; text: string }>({ who: 'durian', text: `Hello ${name}!` })
  const [jump, setJump] = useState<{ who: FruitKind | null; n: number }>({ who: null, n: 0 })
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Eyes follow the pointer anywhere on the page.
  useEffect(() => {
    let raf = 0
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        ref.current?.querySelectorAll<HTMLElement>('.fc').forEach(el => {
          const r = el.getBoundingClientRect()
          const dx = e.clientX - (r.left + r.width / 2)
          const dy = e.clientY - (r.top + r.height * 0.55)
          const d = Math.hypot(dx, dy) || 1
          const m = Math.min(1, d / 260) * 5
          el.style.setProperty('--lx', `${((dx / d) * m).toFixed(1)}px`)
          el.style.setProperty('--ly', `${((dy / d) * m).toFixed(1)}px`)
        })
      })
    }
    window.addEventListener('pointermove', onMove)
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf) }
  }, [])

  const backToHello = () => {
    if (idle.current) clearTimeout(idle.current)
    idle.current = setTimeout(() => setSay({ who: 'durian', text: `Hello ${name}!` }), 3500)
  }
  const talk = (c: Cast, fresh: boolean) => {
    if (idle.current) clearTimeout(idle.current)
    setSay(prev => {
      if (!fresh && prev.who === c.kind) return prev
      const pool = c.lines.filter(l => l !== prev.text)
      return { who: c.kind, text: pool[Math.floor(Math.random() * pool.length)] }
    })
  }

  return (
    <div className="stage" ref={ref}>
      <div className="hill" aria-hidden="true" />
      <span className="spark s1" aria-hidden="true">✦</span>
      <span className="spark s2" aria-hidden="true">✦</span>
      <span className="spark s3" aria-hidden="true">✧</span>
      {cast.map(c => (
        <button
          key={c.kind}
          type="button"
          className={`actor ${c.cls}${say.who === c.kind ? ' talking' : ''}${jump.who === c.kind ? ` jump j${jump.n % 2}` : ''}`}
          aria-label={`${c.kind} says hi`}
          onPointerEnter={() => talk(c, false)}
          onPointerLeave={backToHello}
          onClick={() => { talk(c, true); setJump(j => ({ who: c.kind, n: j.n + 1 })); backToHello() }}
        >
          {say.who === c.kind ? <span className="bubble" key={say.text}>{say.text}</span> : null}
          <Fruit kind={c.kind} blinkDelay={c.blink} />
        </button>
      ))}
    </div>
  )
}
