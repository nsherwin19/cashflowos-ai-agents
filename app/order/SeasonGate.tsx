'use client'
import { useState } from 'react'

// Off-season page: a cute, bubbly clay-style orchard world in Yuan yellow —
// a durian grove, a mangosteen grove and a rambutan grove, chickens and ducks
// wandering about, a koi fish pond — with the durian buddy in the middle and a
// big CLOSED sign. Tap the durian for the next line; tap the sign or the gate
// and they boing.
const LINES = [
  'We are almost there!',
  'Yuan will open the door soon!',
  'Growing Growing Growing!',
  'Durian Runtuh coming!',
  'DURYUÁN coming soon!',
  "I can't let you in yet, we will unlock soon!",
]
const LOCKED = LINES.length - 1

export default function SeasonGate() {
  const [i, setI] = useState(0)
  const [hop, setHop] = useState(0)
  const [rattle, setRattle] = useState(0)
  const tap = () => { setI(n => (n + 1) % LINES.length); setHop(n => n + 1) }
  const tapClosed = () => { setI(LOCKED); setRattle(n => n + 1); setHop(n => n + 1) }
  return (
    <main className="gate-page farm yuan">
      <header className="gate-head">
        <p className="gate-kicker yuan-brand"><img src="/icons/logo-mark.png" alt="Yuan logo" className="yuan-logo" /> The Yuán Family Orchard <span aria-hidden>🌱</span></p>
        <h1>Our orchard is closed — for now!</h1>
        <p>The durians are still growing. Come back when the season opens 💛</p>
      </header>

      <div className="farm-stage">
        <div className="gate-bubble farm-bubble" key={`b${i}-${hop}`} aria-live="polite">{LINES[i]}</div>
        <div className="farm-box">
          <Orchard rattle={rattle} onClosed={tapClosed} hop={hop} onBuddy={tap} />
        </div>
        <p className="gate-hint farm-hint">👆 Tap the durian · tap the sign</p>
      </div>

      <footer className="gate-foot">
        <NotifyMe />
        <a className="gate-btn ig" href="https://instagram.com/theyuanfamily" target="_blank" rel="noopener noreferrer"><InstagramLogo /> Follow us on Instagram</a>
        <a className="gate-link" href="https://wa.me/message/HKJITVLZDYTII1" target="_blank" rel="noopener noreferrer">💬 Questions? WhatsApp us</a>
      </footer>
    </main>
  )
}

// "Notify me when the gate opens": name + phone and/or WhatsApp ID (at least one).
function NotifyMe() {
  const [f, setF] = useState({ name: '', phone: '', wa_id: '', email: '', website: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<null | 'new' | 'again'>(null)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (f.name.trim().length < 2) return setErr('Please tell us your name.')
    if (!f.phone.trim() && !f.wa_id.trim()) return setErr('Please leave your phone number or WhatsApp ID so we can tell you.')
    setBusy(true)
    try {
      const d = await (await fetch('/api/shop/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) })).json()
      if (d.ok) setDone(d.again ? 'again' : 'new'); else setErr(d.error || 'Something went wrong — please try again.')
    } catch { setErr('Couldn’t reach us — check your connection and try again.') }
    finally { setBusy(false) }
  }
  if (done) return (
    <div className="notify-card done" role="status">
      <b>🔔 You’re on the list{done === 'again' ? ' (we updated your details)' : ''}!</b>
      <span>We’ll WhatsApp you the moment the orchard gate opens 💛</span>
      <div className="notify-next">
        <b>Now, follow us for more 👇</b>
        <span>Orchard days, harvest drops and sneak peeks — all on Instagram.</span>
        <a className="gate-btn ig-cta" href="https://instagram.com/theyuanfamily" target="_blank" rel="noopener noreferrer"><InstagramLogo /> Follow @theyuanfamily</a>
      </div>
    </div>
  )
  return (
    <form className="notify-card" onSubmit={submit} noValidate>
      <b>🔔 Notify me when the gate opens</b>
      <span>Leave your name and a phone number or WhatsApp ID — you’ll hear first when DURYUÁN season opens.</span>
      <input aria-label="Your name" placeholder="Your name" autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required />
      <div className="notify-phone"><em>MY +60</em>
        <input aria-label="Phone number" type="tel" inputMode="tel" placeholder="12-345 6789" autoComplete="tel-national" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
      <input aria-label="WhatsApp ID (optional)" placeholder="WhatsApp ID (optional)" value={f.wa_id} onChange={e => setF({ ...f, wa_id: e.target.value })} />
      <input aria-label="Email (optional)" type="email" inputMode="email" placeholder="Email (optional)" autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
      <input className="notify-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.website} onChange={e => setF({ ...f, website: e.target.value })} />
      {err && <small className="notify-err">{err}</small>}
      <button className="gate-btn wa" disabled={busy}>{busy ? 'Saving…' : 'Notify me 💛'}</button>
    </form>
  )
}

function InstagramLogo() {
  return (
    <svg className="ig-logo" viewBox="0 0 24 24" aria-hidden="true">
      <defs><radialGradient id="igG" cx="30%" cy="107%" r="150%"><stop offset="0" stopColor="#fdf497" /><stop offset=".05" stopColor="#fdf497" /><stop offset=".45" stopColor="#fd5949" /><stop offset=".6" stopColor="#d6249f" /><stop offset=".9" stopColor="#285AEB" /></radialGradient></defs>
      <rect x="1" y="1" width="22" height="22" rx="6.5" fill="url(#igG)" />
      <rect x="5.5" y="5.5" width="13" height="13" rx="4" fill="none" stroke="#fff" strokeWidth="1.9" />
      <circle cx="12" cy="12" r="3.1" fill="none" stroke="#fff" strokeWidth="1.9" />
      <circle cx="16.4" cy="7.6" r="1.05" fill="#fff" />
    </svg>
  )
}

type Kind = 'durian' | 'rambutan' | 'mangosteen'
const CANOPY: Record<Kind, string> = { durian: 'url(#oCanD)', rambutan: 'url(#oCanR)', mangosteen: 'url(#oCanM)' }

function Fruit({ kind, x, y }: { kind: Kind; x: number; y: number }) {
  if (kind === 'durian') return (
    <g className="fruit-bob"><line x1={x} y1={y - 7} x2={x} y2={y - 3} stroke="#7A4E2A" strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx={x} cy={y + 2} rx="5" ry="6" fill="url(#oFruitD)" stroke="#7C9A22" strokeWidth="2.2" strokeDasharray="1 2" strokeLinecap="round" />
      <ellipse cx={x - 1.6} cy={y} rx="1.6" ry="1.1" fill="#fff" opacity=".8" /></g>)
  if (kind === 'rambutan') return (
    <g className="fruit-bob">{[[-3.5, 0], [3.5, 1], [0, 5]].map(([dx, dy], k) => (
      <g key={k}><circle cx={x + dx} cy={y + dy} r="3.8" fill="url(#oFruitR)" stroke="#FF7A5C" strokeWidth="1.8" strokeDasharray=".8 1.5" strokeLinecap="round" />
        <circle cx={x + dx - 1.2} cy={y + dy - 1.3} r="1" fill="#fff" opacity=".8" /></g>))}</g>)
  return (
    <g className="fruit-bob"><circle cx={x} cy={y + 2} r="4.8" fill="url(#oFruitM)" />
      <path d={`M${x - 3.4} ${y - 2.4} q3.4 -3.4 6.8 0 q-3.4 1.8 -6.8 0z`} fill="#5DB04A" />
      <circle cx={x - 1.6} cy={y + 0.4} r="1.3" fill="#fff" opacity=".8" /></g>)
}

function Tree({ kind, x, y, s = 1, delay = 0 }: { kind: Kind; x: number; y: number; s?: number; delay?: number }) {
  const fruits: [number, number][] = kind === 'mangosteen' ? [[-12, -18], [10, -24], [2, -10]] : [[-13, -16], [12, -20], [0, -8]]
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="4" rx="20" ry="7" fill="#5E8A20" opacity=".3" />
      <g className="tree-sway" style={{ animationDelay: `${delay}s` }}>
        <rect x="-4.5" y="-14" width="9" height="20" rx="4.5" fill="url(#oTrunk)" />
        <circle cx="0" cy="-30" r="24" fill={CANOPY[kind]} />
        {kind !== 'mangosteen' && <><circle cx="-15" cy="-20" r="13" fill={CANOPY[kind]} /><circle cx="15" cy="-21" r="13" fill={CANOPY[kind]} /></>}
        <ellipse cx="-8" cy="-44" rx="10" ry="6" fill="#fff" opacity=".45" />
        <circle cx="-15" cy="-34" r="2.6" fill="#fff" opacity=".55" />
        {fruits.map(([fx, fy], k) => <Fruit key={k} kind={kind} x={fx} y={fy} />)}
      </g>
    </g>
  )
}

// Isometric patch of ground marking a grove.
function Patch({ x, y, w, fill }: { x: number; y: number; w: number; fill: string }) {
  const h = w * 0.54
  return <path d={`M${x} ${y - h} Q${x + 4} ${y - h - 2} ${x + 8} ${y - h + 2} L${x + w - 6} ${y - 3} Q${x + w + 2} ${y} ${x + w - 6} ${y + 3} L${x + 6} ${y + h - 2} Q${x} ${y + h + 2} ${x - 6} ${y + h - 2} L${x - w + 6} ${y + 3} Q${x - w - 2} ${y} ${x - w + 6} ${y - 3}Z`} fill={fill} />
}

function Tag({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 5.2 + 14
  return (
    <g>
      <rect x={x - 1.6} y={y} width="3.2" height="14" rx="1.6" fill="url(#oWood)" />
      <rect x={x - w / 2} y={y - 11} width={w} height="13" rx="6.5" fill="#FFF6D6" stroke="#E0A93A" strokeWidth="1.4" />
      <text x={x} y={y - 1.8} textAnchor="middle" fontSize="8" fontWeight="900" fill="#8A5A1A" fontFamily="system-ui, sans-serif">{text}</text>
    </g>
  )
}

function Fence({ x1, y1, x2, y2, posts = 5 }: { x1: number; y1: number; x2: number; y2: number; posts?: number }) {
  const pts = Array.from({ length: posts }, (_, k) => [x1 + ((x2 - x1) * k) / (posts - 1), y1 + ((y2 - y1) * k) / (posts - 1)])
  return (
    <g>
      <path d={`M${x1} ${y1 - 9} L${x2} ${y2 - 9}`} stroke="url(#oWood)" strokeWidth="4" strokeLinecap="round" />
      <path d={`M${x1} ${y1 - 3} L${x2} ${y2 - 3}`} stroke="url(#oWood)" strokeWidth="4" strokeLinecap="round" />
      {pts.map(([px, py], k) => <rect key={k} x={px - 2.6} y={py - 15} width="5.2" height="17" rx="2.6" fill="url(#oWood)" />)}
    </g>
  )
}

// Walking animals: the outer group walks back and forth, the inner one turns round and bobs.
function Chicken({ x, y, walk, delay = 0 }: { x: number; y: number; walk: string; delay?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={`walk ${walk}`} style={{ animationDelay: `${delay}s` }}>
        <g className={`face ${walk}`} style={{ animationDelay: `${delay}s` }}>
          <g className="peck">
            <ellipse cx="0" cy="1.5" rx="7" ry="2.2" fill="#5E8A20" opacity=".25" />
            <path d="M-8 -6 q-4 -6 0 -9 q2 4 3 6z" fill="#F4EEE4" />
            <ellipse cx="0" cy="-5" rx="7.5" ry="6.5" fill="url(#oHen)" />
            <circle cx="5" cy="-11" r="4.6" fill="url(#oHen)" />
            <path d="M3 -15.5 q1 -3 2.6 -1 q1.4 -2.4 2.6 0 q1 -1 .8 1.6z" fill="#FF4F4F" />
            <path d="M9 -11.4 l3.6 1.2 l-3.6 1.4z" fill="#FFA22E" />
            <ellipse cx="8.2" cy="-8" rx="1.2" ry="1.8" fill="#FF4F4F" />
            <circle cx="6.4" cy="-12" r="1" fill="#3B2A1A" />
            <ellipse cx="-2" cy="-6" rx="3.6" ry="2.4" fill="#EDE4D6" />
            <rect x="-2.4" y="0" width="1.4" height="3" fill="#FFA22E" /><rect x="1" y="0" width="1.4" height="3" fill="#FFA22E" />
          </g>
        </g>
      </g>
    </g>
  )
}

function Duck({ x, y, walk, delay = 0, small = false }: { x: number; y: number; walk: string; delay?: number; small?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${small ? 0.62 : 1})`}>
      <g className={`walk ${walk}`} style={{ animationDelay: `${delay}s` }}>
        <g className={`face ${walk}`} style={{ animationDelay: `${delay}s` }}>
          <g className="waddle">
            <ellipse cx="0" cy="1.5" rx="8" ry="2.2" fill="#5E8A20" opacity=".25" />
            <ellipse cx="-1" cy="-5" rx="8.5" ry="6" fill="url(#oDuck)" />
            <path d="M-9 -7 l-3 -3 l1 5z" fill="#FFC21E" />
            <circle cx="5" cy="-12" r="5" fill="url(#oDuck)" />
            <path d="M9 -12 q5 0 5 2 q-2.4 1.4 -5 .6z" fill="#FF8A1E" />
            <circle cx="6.6" cy="-13" r="1.1" fill="#3B2A1A" />
            <ellipse cx="-2" cy="-6" rx="4" ry="2.4" fill="#FFE98A" />
            <ellipse cx="3.4" cy="-15" rx="1.8" ry="1" fill="#fff" opacity=".8" />
            <ellipse cx="-2.6" cy="1" rx="2" ry="1" fill="#FF8A1E" /><ellipse cx="1.8" cy="1" rx="2" ry="1" fill="#FF8A1E" />
          </g>
        </g>
      </g>
    </g>
  )
}

function Koi({ r, color, spot, dur, rev = false }: { r: number; color: string; spot: string; dur: number; rev?: boolean }) {
  return (
    <g>
      <animateTransform attributeName="transform" type="rotate" from={rev ? '360' : '0'} to={rev ? '0' : '360'} dur={`${dur}s`} repeatCount="indefinite" />
      <g transform={`translate(${r} 0) rotate(${rev ? -90 : 90})`}>
        <path d="M-7 0 l-5 -4 l1 4 l-1 4z" fill={color} />
        <ellipse cx="0" cy="0" rx="7.5" ry="3.6" fill={color} />
        <ellipse cx="1.5" cy="-.6" rx="2.6" ry="1.6" fill={spot} />
        <ellipse cx="3" cy="-1.2" rx="1.4" ry=".7" fill="#fff" opacity=".8" />
      </g>
    </g>
  )
}

function Orchard({ rattle, onClosed, hop, onBuddy }: { rattle: number; onClosed: () => void; hop: number; onBuddy: () => void }) {
  return (
    <svg className="farm-scene" viewBox="16 140 368 315">
      <defs>
        <linearGradient id="oSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFF6C4" /><stop offset=".6" stopColor="#FFE680" /><stop offset="1" stopColor="#FFD54A" /></linearGradient>
        <radialGradient id="oSun" cx=".38" cy=".32" r=".75"><stop offset="0" stopColor="#FFFBE0" /><stop offset=".6" stopColor="#FFD84D" /><stop offset="1" stopColor="#FFB52E" /></radialGradient>
        <radialGradient id="oCloud" cx=".4" cy=".3" r=".85"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#FFF4D6" /></radialGradient>
        <linearGradient id="oTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C8EE7E" /><stop offset="1" stopColor="#9CD85C" /></linearGradient>
        <linearGradient id="oSoil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F5B84A" /><stop offset="1" stopColor="#D98E22" /></linearGradient>
        <linearGradient id="oRim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8ED257" /><stop offset="1" stopColor="#6DBA42" /></linearGradient>
        <radialGradient id="oCanD" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#B4EE7E" /><stop offset=".65" stopColor="#5CB84A" /><stop offset="1" stopColor="#3A8F3A" /></radialGradient>
        <radialGradient id="oCanR" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#D6F79A" /><stop offset=".65" stopColor="#86CE52" /><stop offset="1" stopColor="#56A63C" /></radialGradient>
        <radialGradient id="oCanM" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#9FE3B4" /><stop offset=".65" stopColor="#48AC70" /><stop offset="1" stopColor="#2C8052" /></radialGradient>
        <linearGradient id="oTrunk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#9C6A3E" /><stop offset=".5" stopColor="#C99460" /><stop offset="1" stopColor="#8A5A30" /></linearGradient>
        <radialGradient id="oFruitD" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#F4FAAE" /><stop offset="1" stopColor="#9DBB34" /></radialGradient>
        <radialGradient id="oFruitR" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#FFB0A0" /><stop offset="1" stopColor="#E0344A" /></radialGradient>
        <radialGradient id="oFruitM" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#C9A2EA" /><stop offset="1" stopColor="#5A2580" /></radialGradient>
        <linearGradient id="oWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F6CF8E" /><stop offset="1" stopColor="#CF965A" /></linearGradient>
        <radialGradient id="oWater" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#D2F6FF" /><stop offset="1" stopColor="#4FBFE4" /></radialGradient>
        <radialGradient id="oHen" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#EADFCF" /></radialGradient>
        <radialGradient id="oDuck" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#FFF6B0" /><stop offset="1" stopColor="#FFC928" /></radialGradient>
        <radialGradient id="oGold" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="#FFF4B8" /><stop offset=".5" stopColor="#FFC93C" /><stop offset="1" stopColor="#D98E12" /></radialGradient>
        <linearGradient id="oBoard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE38A" /><stop offset="1" stopColor="#F2B51C" /></linearGradient>
        <radialGradient id="oStone" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#FFF8EA" /><stop offset="1" stopColor="#D9C8AE" /></radialGradient>
      </defs>

      {/* Yuan-yellow sky, smiling sun, puffy clouds */}
      <g transform="translate(14 118) scale(.8)"><g className="sun-bob">
        {Array.from({ length: 10 }, (_, k) => <ellipse key={k} cx="334" cy="34" rx="5" ry="9" fill="#FFC21E" transform={`rotate(${k * 36} 334 62)`} />)}
        <circle cx="334" cy="62" r="24" fill="url(#oSun)" />
        <circle cx="326" cy="60" r="2.4" fill="#5A3A12" /><circle cx="342" cy="60" r="2.4" fill="#5A3A12" />
        <path d="M328 68 q6 5 12 0" stroke="#5A3A12" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="321" cy="67" r="3" fill="#FF8FA3" opacity=".6" /><circle cx="347" cy="67" r="3" fill="#FF8FA3" opacity=".6" />
      </g></g>
      {([[60, 178, 0.75, ''], [250, 160, 0.6, ' slow'], [150, 200, 0.45, ' slower']] as [number, number, number, string][]).map(([cx, cy, s, c], k) => (
        <g key={k} className={`cloud-drift${c}`}><g transform={`translate(${cx} ${cy}) scale(${s})`}>
          <ellipse cx="0" cy="8" rx="34" ry="14" fill="url(#oCloud)" /><circle cx="-14" cy="0" r="14" fill="url(#oCloud)" /><circle cx="8" cy="-5" r="18" fill="url(#oCloud)" />
          <ellipse cx="2" cy="-12" rx="8" ry="4" fill="#fff" />
        </g></g>
      ))}
      {[[40, 230], [300, 200], [130, 160], [372, 240]].map(([sx, sy], k) => (
        <path key={k} className="twinkle" style={{ animationDelay: `${k * 0.7}s` }} d={`M${sx} ${sy - 5} L${sx + 1.4} ${sy - 1.4} L${sx + 5} ${sy} L${sx + 1.4} ${sy + 1.4} L${sx} ${sy + 5} L${sx - 1.4} ${sy + 1.4} L${sx - 5} ${sy} L${sx - 1.4} ${sy - 1.4}Z`} fill="#fff" />
      ))}

      <g className="island-float">
        <ellipse cx="200" cy="470" rx="150" ry="20" fill="#D9961E" opacity=".25" />
        {/* golden soil body */}
        <path d="M20 290 Q20 276 34 268 L186 186 Q200 178 214 186 L366 268 Q380 276 380 290 L380 330 Q380 344 366 352 L214 434 Q200 442 186 434 L34 352 Q20 344 20 330Z" fill="url(#oSoil)" />
        {[[80, 330], [130, 370], [270, 372], [320, 334], [200, 412], [104, 352], [296, 352]].map(([px, py], k) => <ellipse key={k} cx={px} cy={py} rx="6" ry="3.4" fill="#FFD27A" opacity=".85" />)}
        <path d="M20 290 Q20 276 34 268 L186 186 Q200 178 214 186 L366 268 Q380 276 380 290 L380 298 Q380 312 366 320 L214 402 Q200 410 186 402 L34 320 Q20 312 20 298Z" fill="url(#oRim)" />
        <path d="M28 286 Q28 274 40 268 L188 190 Q200 184 212 190 L360 268 Q372 274 372 286 Q372 296 360 302 L212 384 Q200 390 188 384 L40 302 Q28 296 28 286Z" fill="url(#oTop)" />
        <path d="M60 270 L188 200" stroke="#fff" strokeWidth="5" opacity=".35" strokeLinecap="round" />

        {/* three grove patches */}
        <Patch x={200} y={226} w={66} fill="#A8DC8C" />
        <Patch x={96} y={286} w={62} fill="#B6E276" />
        <Patch x={304} y={282} w={60} fill="#C9EA84" />

        {/* yellow paths: front gate → centre → each grove */}
        <path d="M188 384 L212 384 L214 300 L186 300Z" fill="#FFE59A" />
        <path d="M200 300 L140 270 M200 300 L262 268 M200 300 L200 250" stroke="#FFE59A" strokeWidth="16" strokeLinecap="round" />
        <path d="M200 300 L140 270 M200 300 L262 268 M200 300 L200 250 M200 384 L200 302" stroke="#fff" strokeWidth="2" strokeDasharray="3 6" opacity=".55" strokeLinecap="round" />

        {/* mangosteen grove (back) */}
        <Tree kind="mangosteen" x={178} y={214} s={0.72} delay={0.4} />
        <Tree kind="mangosteen" x={224} y={212} s={0.72} delay={1.1} />
        <Tree kind="mangosteen" x={158} y={236} s={0.76} delay={1.8} />
        <Tree kind="mangosteen" x={244} y={236} s={0.76} delay={0.7} />
        <Tag x={200} y={238} text="Mangosteen" />

        {/* durian grove (left) */}
        <Tree kind="durian" x={78} y={270} s={0.82} delay={0.2} />
        <Tree kind="durian" x={118} y={266} s={0.8} delay={0.9} />
        <Tree kind="durian" x={62} y={300} s={0.84} delay={1.6} />
        <Tree kind="durian" x={104} y={300} s={0.86} delay={2.2} />
        <Tag x={70} y={252} text="Durian" />

        {/* rambutan grove (right) */}
        <Tree kind="rambutan" x={284} y={266} s={0.8} delay={0.6} />
        <Tree kind="rambutan" x={324} y={270} s={0.82} delay={1.3} />
        <Tree kind="rambutan" x={300} y={296} s={0.84} delay={2} />
        <Tree kind="rambutan" x={342} y={300} s={0.82} delay={0.3} />
        <Tag x={334} y={252} text="Rambutan" />

        {/* koi fish pond (front right) */}
        <g>
          <ellipse cx="292" cy="350" rx="44" ry="22" fill="url(#oStone)" />
          {Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; return <ellipse key={k} cx={(292 + Math.cos(a) * 42).toFixed(2)} cy={(350 + Math.sin(a) * 21).toFixed(2)} rx="6" ry="3.6" fill="url(#oStone)" stroke="#E2D2B8" strokeWidth=".8" /> })}
          <ellipse cx="292" cy="349" rx="36" ry="16" fill="url(#oWater)" />
          <g transform="translate(292 349) scale(1 .45)">
            <Koi r={20} color="#FF7A2E" spot="#fff" dur={9} />
            <Koi r={12} color="#FFFFFF" spot="#FF5A3C" dur={7} rev />
            <Koi r={26} color="#FFC21E" spot="#FF7A2E" dur={12} />
          </g>
          <ellipse className="water-shine" cx="282" cy="343" rx="10" ry="2.4" fill="#fff" opacity=".8" />
          <ellipse cx="306" cy="354" rx="6" ry="3" fill="#6CC85A" /><circle cx="306" cy="352" r="2" fill="#FF9AC0" />
          <ellipse cx="276" cy="356" rx="4.6" ry="2.4" fill="#7AD066" />
        </g>

        {/* chickens & ducks wandering */}
        <Chicken x={150} y={318} walk="wA" />
        <Chicken x={244} y={316} walk="wB" delay={1.2} />
        <Chicken x={128} y={340} walk="wC" delay={2.4} />
        <Duck x={252} y={366} walk="wD" />
        <Duck x={262} y={374} walk="wD" delay={0.35} small />
        <Duck x={270} y={380} walk="wD" delay={0.7} small />
        <Duck x={330} y={330} walk="wB" delay={3} />

        {/* the durian buddy, standing on the path at the crossroads (tap it) */}
        <g className="buddy-spot" role="button" tabIndex={0} aria-label="Tap the durian" onClick={onBuddy}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onBuddy() } }} style={{ cursor: 'pointer' }}>
          <ellipse className="buddy-ground" cx="200" cy="318" rx="20" ry="5.6" fill="#5E8A20" opacity=".35" />
          <g className={`gate-hop${hop ? ' go' : ''}`} key={`h${hop}`}>
            <g className="gate-jelly"><DurianBuddy x={169} y={253} size={62} /></g>
          </g>
        </g>

        {/* front fence + little locked gate */}
        <Fence x1={44} y1={304} x2={176} y2={376} posts={6} />
        <Fence x1={224} y1={376} x2={356} y2={304} posts={6} />
        <g className={`gate-iron farm-gate${rattle ? ' rattle' : ''}`} key={`g${rattle}`} onClick={onClosed} style={{ cursor: 'pointer' }}>
          <rect x="166" y="340" width="68" height="56" fill="#000" fillOpacity="0" />
          <rect x="174" y="352" width="7" height="30" rx="3.5" fill="url(#oWood)" />
          <rect x="219" y="352" width="7" height="30" rx="3.5" fill="url(#oWood)" />
          <circle cx="177.5" cy="350" r="4.5" fill="url(#oGold)" /><circle cx="222.5" cy="350" r="4.5" fill="url(#oGold)" />
          {[184, 192, 200, 208, 216].map(px => <rect key={px} x={px - 2.4} y="358" width="4.8" height="22" rx="2.4" fill="url(#oWood)" />)}
          <rect x="181" y="362" width="38" height="4" rx="2" fill="#E0A96A" />
          <rect x="181" y="372" width="38" height="4" rx="2" fill="#E0A96A" />
          <g className="padlock">
            <path d="M196 368 v-4 a4 4 0 0 1 8 0 v4" stroke="#C9CCD6" strokeWidth="2.2" fill="none" />
            <rect x="193" y="367" width="14" height="11" rx="3.5" fill="url(#oGold)" />
            <circle cx="200" cy="372" r="1.4" fill="#7A4A10" />
          </g>
        </g>

        {/* big CLOSED sign (tap it) */}
        <g className={`farm-sign${rattle ? ' rattle' : ''}`} key={`s${rattle}`} onClick={onClosed} style={{ cursor: 'pointer' }}>
          <ellipse cx="96" cy="384" rx="22" ry="6" fill="#5E8A20" opacity=".3" />
          <rect x="92" y="336" width="8" height="50" rx="4" fill="url(#oWood)" />
          <g className="sign-sway">
            <rect x="50" y="302" width="92" height="46" rx="15" fill="url(#oBoard)" stroke="#C98612" strokeWidth="2.5" />
            <rect x="58" y="306" width="62" height="7" rx="3.5" fill="#fff" opacity=".55" />
            <text x="96" y="327" textAnchor="middle" fontSize="16.5" fontWeight="900" fill="#D63A2F" fontFamily="system-ui, sans-serif" letterSpacing="1">CLOSED</text>
            <text x="96" y="340" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#7A4A12" fontFamily="system-ui, sans-serif">opening soon 🌱</text>
            <circle cx="60" cy="312" r="3" fill="#D63A2F" opacity=".85" /><circle cx="132" cy="312" r="3" fill="#D63A2F" opacity=".85" />
          </g>
        </g>

        {/* rim bushes + flowers */}
        {[[40, 300, 13], [362, 300, 14]].map(([bx, by, r], k) => (
          <g key={k} className="bush-wobble" style={{ animationDelay: `${k * 0.6}s` }}>
            <circle cx={bx} cy={by} r={r} fill="url(#oCanR)" /><ellipse cx={bx - r * 0.3} cy={by - r * 0.45} rx={r * 0.38} ry={r * 0.22} fill="#fff" opacity=".45" />
          </g>
        ))}
        {[[148, 384], [240, 390], [40, 318], [356, 318], [168, 290]].map(([fx, fy], k) => (
          <g key={k} className="flower-pop" style={{ animationDelay: `${k * 0.4}s` }}>
            {[0, 72, 144, 216, 288].map(a => <circle key={a} cx={(fx + Math.cos(a * Math.PI / 180) * 3.4).toFixed(2)} cy={(fy + Math.sin(a * Math.PI / 180) * 3.4).toFixed(2)} r="2.7" fill={k % 2 ? '#FFB3D0' : '#FFFFFF'} />)}
            <circle cx={fx} cy={fy} r="2" fill="#FFC21E" />
          </g>
        ))}
      </g>

      {/* butterflies + falling petals */}
      <g className="butterfly b1"><g className="wing"><ellipse cx="-4" cy="0" rx="4.5" ry="6.5" fill="#FF9FC3" /><ellipse cx="4" cy="0" rx="4.5" ry="6.5" fill="#FFC2DA" /></g><rect x="-.8" y="-5" width="1.6" height="10" rx=".8" fill="#5B3A1E" /></g>
      <g className="butterfly b2"><g className="wing"><ellipse cx="-4" cy="0" rx="4.5" ry="6.5" fill="#FFFFFF" /><ellipse cx="4" cy="0" rx="4.5" ry="6.5" fill="#FFF3C4" /></g><rect x="-.8" y="-5" width="1.6" height="10" rx=".8" fill="#5B3A1E" /></g>
      {[70, 210, 330].map((lx, k) => <ellipse key={k} className="leaf-fall" style={{ animationDelay: `${k * 2.3}s` }} cx={lx} cy="170" rx="3.4" ry="2" fill={k % 2 ? '#FFB3D0' : '#8FD866'} />)}
    </svg>
  )
}

// The durian buddy: a round spiky green shell with a sunny orange face peeking out,
// glossy eyes, rosy cheeks, a stem with two leaves, and little orange arms and feet.
function DurianBuddy({ x, y, size }: { x: number; y: number; size: number }) {
  const cx = 100, cy = 108, R = 70
  const outer = Array.from({ length: 28 }, (_, k) => {
    const a = (k / 28) * Math.PI * 2
    return { x: cx + Math.cos(a) * (R - 2), y: cy + Math.sin(a) * (R - 2), rot: (a * 180) / Math.PI + 90 }
  })
  const inner: [number, number, number][] = []
  for (let row = -4; row <= 4; row++) for (let col = -5; col <= 5; col++) {
    const px = cx + col * 13 + (row % 2 ? 6.5 : 0), py = cy + row * 13
    const d = Math.hypot(px - cx, py - cy)
    const inFace = ((px - cx) / 56) ** 2 + ((py - (cy + 10)) / 50) ** 2 < 1
    if (d < R - 8 && !inFace) inner.push([px, py, 1 - d / R])
  }
  return (
    <svg x={x} y={y} width={size} height={(size * 222) / 200} viewBox="0 0 200 222" overflow="visible" className="buddy-in">
      <defs>
        <radialGradient id="bShell" cx=".38" cy=".3" r=".8"><stop offset="0" stopColor="#E2F07A" /><stop offset=".55" stopColor="#B5CF3A" /><stop offset="1" stopColor="#7FA022" /></radialGradient>
        <linearGradient id="bSpike" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#EEF79A" /><stop offset=".5" stopColor="#B9D23E" /><stop offset="1" stopColor="#82A424" /></linearGradient>
        <radialGradient id="bFace" cx=".42" cy=".35" r=".75"><stop offset="0" stopColor="#FFE1A6" /><stop offset=".6" stopColor="#FFB451" /><stop offset="1" stopColor="#F28A2A" /></radialGradient>
        <radialGradient id="bLimb" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#FFC27A" /><stop offset="1" stopColor="#EE8628" /></radialGradient>
        <radialGradient id="bEye" cx=".4" cy=".35" r=".75"><stop offset="0" stopColor="#4A2E22" /><stop offset="1" stopColor="#120806" /></radialGradient>
        <radialGradient id="bLeaf" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#7FE07A" /><stop offset="1" stopColor="#24A048" /></radialGradient>
      </defs>
      {/* feet + arms */}
      <rect x="68" y="168" width="26" height="40" rx="12" fill="url(#bLimb)" />
      <rect x="106" y="168" width="26" height="40" rx="12" fill="url(#bLimb)" />
      <ellipse cx="76" cy="176" rx="5" ry="3" fill="#fff" opacity=".4" /><ellipse cx="114" cy="176" rx="5" ry="3" fill="#fff" opacity=".4" />
      <g className="buddy-arm-l"><ellipse cx="34" cy="146" rx="14" ry="17" transform="rotate(20 34 146)" fill="url(#bLimb)" /><ellipse cx="30" cy="140" rx="4" ry="5" fill="#fff" opacity=".4" /></g>
      <g className="buddy-arm-r"><ellipse cx="166" cy="146" rx="14" ry="17" transform="rotate(-20 166 146)" fill="url(#bLimb)" /><ellipse cx="162" cy="140" rx="4" ry="5" fill="#fff" opacity=".4" /></g>
      {/* stem + leaves */}
      <rect x="93" y="14" width="13" height="34" rx="5" fill="#8A5A30" />
      <rect x="95" y="16" width="4" height="28" rx="2" fill="#B98552" />
      <g className="buddy-leaf"><path d="M92 42 q-34 -6 -40 -28 q30 -4 42 22z" fill="url(#bLeaf)" /><path d="M86 34 q-14 -6 -26 -14" stroke="#fff" strokeWidth="2" opacity=".45" fill="none" strokeLinecap="round" /></g>
      <g className="buddy-leaf r"><path d="M108 42 q34 -6 40 -28 q-30 -4 -42 22z" fill="url(#bLeaf)" /><path d="M114 34 q14 -6 26 -14" stroke="#fff" strokeWidth="2" opacity=".45" fill="none" strokeLinecap="round" /></g>
      {/* spiky shell */}
      {outer.map((p, k) => (
        <path key={k} d="M-8 4 Q-2 -14 0 -16 Q2 -14 8 4Z" fill="url(#bSpike)" transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.rot.toFixed(1)})`} />
      ))}
      <circle cx={cx} cy={cy} r={R - 4} fill="url(#bShell)" />
      {inner.map(([px, py, depth], k) => (
        <g key={k} transform={`translate(${px.toFixed(1)} ${py.toFixed(1)})`}>
          <path d="M-6.5 4 Q0 -11 6.5 4 Q0 6 -6.5 4Z" fill="url(#bSpike)" opacity={(0.75 + depth * 0.25).toFixed(2)} />
          <path d="M-3 1 Q-1 -5 0 -7" stroke="#fff" strokeWidth="1.2" opacity=".5" fill="none" strokeLinecap="round" />
        </g>
      ))}
      <ellipse cx="68" cy="62" rx="16" ry="8" transform="rotate(-30 68 62)" fill="#fff" opacity=".35" />
      {/* face window */}
      <ellipse cx={cx} cy={cy + 10} rx="58" ry="52" fill="#93B02A" />
      <ellipse cx={cx} cy={cy + 10} rx="53" ry="47" fill="url(#bFace)" />
      <ellipse cx="80" cy="88" rx="20" ry="9" transform="rotate(-18 80 88)" fill="#fff" opacity=".45" />
      <g className="buddy-eyes">
        <ellipse cx="76" cy="118" rx="13" ry="14" fill="url(#bEye)" /><ellipse cx="124" cy="118" rx="13" ry="14" fill="url(#bEye)" />
        <circle cx="72" cy="112" r="5" fill="#fff" /><circle cx="120" cy="112" r="5" fill="#fff" />
        <circle cx="80" cy="123" r="1.8" fill="#fff" opacity=".8" /><circle cx="128" cy="123" r="1.8" fill="#fff" opacity=".8" />
      </g>
      <ellipse cx="58" cy="138" rx="10" ry="7" fill="#FF5FA8" opacity=".7" /><ellipse cx="142" cy="138" rx="10" ry="7" fill="#FF5FA8" opacity=".7" />
      <path d="M90 130 h20 q2 0 1.6 2 q-2.6 14 -11.6 14 q-9 0 -11.6 -14 q-.4 -2 1.6 -2z" fill="#4A1E14" />
      <path d="M93 140 q7 -5 14 0 q-2 6 -7 6 q-5 0 -7 -6z" fill="#FF6FA0" />
    </svg>
  )
}
