// 🍈 The Yuan fruit gang — cute flat cartoon characters drawn as inline SVG.
// Pure markup (no hooks), so they work in server and client components alike.
// Animations live in globals.css (.fc …):
//   • .blink  — eyes blink every few seconds
//   • .look   — eyes follow the mouse (FruitStage sets --lx / --ly)
//   • hover   — the whole fruit bounces, mouth opens, cheeks glow
import type { CSSProperties } from 'react'

export type FruitKind = 'durian' | 'mangosteen' | 'passion' | 'rambutan'

const r1 = (n: number) => Math.round(n * 10) / 10

function star(cx: number, cy: number, n: number, ro: number, ri: number, sy = 1) {
  const pts: string[] = []
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2
    const r = i % 2 ? ri : ro
    pts.push(`${r1(cx + r * Math.cos(a))},${r1(cy + r * Math.sin(a) * sy)}`)
  }
  return pts.join(' ')
}

// Little ^ marks on the durian shell, kept off the face.
const DURIAN_MARKS = (() => {
  const out: string[] = []
  for (let i = 0; i < 44; i++) {
    const a = (i * 137.5 * Math.PI) / 180
    const d = 30 + ((i * 29) % 56)
    const x = 110 + d * Math.cos(a), y = 120 + d * Math.sin(a)
    if (Math.abs(x - 110) < 72 && Math.abs(y - 132) < 52) continue
    out.push(`M ${r1(x - 5)} ${r1(y + 4)} L ${r1(x)} ${r1(y - 5)} L ${r1(x + 5)} ${r1(y + 4)}`)
  }
  return out.join(' ')
})()

const RAMBUTAN_HAIRS = Array.from({ length: 40 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2
  const x1 = 100 + 62 * Math.cos(a), y1 = 128 + 62 * Math.sin(a)
  const x2 = 100 + 90 * Math.cos(a + 0.16), y2 = 128 + 90 * Math.sin(a + 0.16)
  const cx = 100 + 84 * Math.cos(a - 0.05), cy = 128 + 84 * Math.sin(a - 0.05)
  return { d: `M ${r1(x1)} ${r1(y1)} Q ${r1(cx)} ${r1(cy)} ${r1(x2)} ${r1(y2)}`, x: r1(x2), y: r1(y2) }
})

const PASSION_FRECKLES = Array.from({ length: 24 }, (_, i) => {
  const a = i * 2.4, d = 22 + ((i * 31) % 50)
  return { x: r1(100 + d * Math.cos(a)), y: r1(128 + d * Math.sin(a)), r: 2 + (i % 3) }
}).filter(p => Math.hypot(p.x - 100, p.y - 134) > 38)

// Eyes: dark ovals with a shine. They sit in .look (follows mouse) and .blink.
function Eyes({ x1, x2, y, rx = 9, ry = 11, color = '#22170D', white = false }: { x1: number; x2: number; y: number; rx?: number; ry?: number; color?: string; white?: boolean }) {
  const eye = (x: number) => (
    <g className="blink" key={x}>
      {white ? <ellipse cx={x} cy={y} rx={rx + 3} ry={ry + 3} fill="#FFF8EC" /> : null}
      <g className="look">
        <ellipse cx={x} cy={y} rx={white ? rx - 2 : rx} ry={white ? ry - 2 : ry} fill={color} />
        <circle cx={x + 3} cy={y - 4} r={white ? 2.4 : 3.2} fill="#fff" />
        <circle cx={x - 3} cy={y + 4} r={1.4} fill="#fff" opacity=".7" />
      </g>
    </g>
  )
  return <>{eye(x1)}{eye(x2)}</>
}

function Cheeks({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  return (
    <g className="cheeks">
      <ellipse cx={x1} cy={y} rx="11" ry="6.5" fill="#FF8FAB" />
      <ellipse cx={x2} cy={y} rx="11" ry="6.5" fill="#FF8FAB" />
    </g>
  )
}

// Smile when idle, open happy mouth on hover.
function Mouth({ x, y, stroke = '#22170D' }: { x: number; y: number; stroke?: string }) {
  return (
    <>
      <path className="m-closed" d={`M ${x - 10} ${y} Q ${x} ${y + 11} ${x + 10} ${y}`} fill="none" stroke={stroke} strokeWidth="3.6" strokeLinecap="round" />
      <g className="m-open">
        <path d={`M ${x - 12} ${y - 2} Q ${x} ${y} ${x + 12} ${y - 2} Q ${x + 9} ${y + 18} ${x} ${y + 18} Q ${x - 9} ${y + 18} ${x - 12} ${y - 2} Z`} fill="#7E2A3A" />
        <ellipse cx={x} cy={y + 12} rx="6.5" ry="4" fill="#FF8FA3" />
      </g>
    </>
  )
}

function Feet({ color, y = 206 }: { color: string; y?: number }) {
  return (
    <g className="feet">
      <ellipse cx="82" cy={y} rx="13" ry="8" fill={color} />
      <ellipse cx="118" cy={y} rx="13" ry="8" fill={color} />
    </g>
  )
}

// ── Durian "Win" — the Yuan mascot (lemon-yellow face, spiky green body, little legs)
function Durian() {
  return (
    <svg viewBox="0 0 220 236" className="fsvg">
      <defs>
        <radialGradient id="fg-dur" cx=".38" cy=".3" r=".85"><stop offset="0" stopColor="#C9E27A" /><stop offset="1" stopColor="#6F9C2E" /></radialGradient>
        <radialGradient id="fg-durface" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#FFE680" /><stop offset="1" stopColor="#FFC81F" /></radialGradient>
      </defs>
      <path d="M150 44 C 158 26, 172 16, 190 12" fill="none" stroke="#6B4423" strokeWidth="13" strokeLinecap="round" />
      <g className="feet">
        <rect x="82" y="196" width="20" height="30" rx="8" fill="#7A4E2A" />
        <rect x="118" y="196" width="20" height="30" rx="8" fill="#7A4E2A" />
      </g>
      <polygon points={star(110, 120, 34, 100, 84, 1)} fill="url(#fg-dur)" stroke="#4F7A22" strokeWidth="4" strokeLinejoin="round" />
      <path d={DURIAN_MARKS} fill="none" stroke="#4F7A22" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" opacity=".7" />
      {/* lemon-shaped face */}
      <ellipse cx="44" cy="128" rx="13" ry="9" fill="#FFCE2E" />
      <ellipse cx="176" cy="128" rx="13" ry="9" fill="#FFCE2E" />
      <ellipse cx="110" cy="130" rx="64" ry="48" fill="url(#fg-durface)" stroke="#E8B400" strokeWidth="2.5" />
      <ellipse cx="86" cy="100" rx="18" ry="7" fill="#fff" opacity=".45" />
      <Eyes x1={88} x2={132} y={122} rx={11} ry={13} />
      <Cheeks x1={68} x2={152} y={146} />
      <Mouth x={110} y={146} />
    </svg>
  )
}

// ── Mangosteen — the queen of fruits
function Mangosteen() {
  return (
    <svg viewBox="0 0 200 220" className="fsvg">
      <defs>
        <radialGradient id="fg-man" cx=".35" cy=".3" r=".85"><stop offset="0" stopColor="#A3528D" /><stop offset=".55" stopColor="#6B2D5C" /><stop offset="1" stopColor="#46193D" /></radialGradient>
      </defs>
      <Feet color="#46193D" />
      <circle cx="100" cy="128" r="74" fill="url(#fg-man)" stroke="#3A1433" strokeWidth="4" />
      <ellipse cx="68" cy="92" rx="18" ry="10" fill="#fff" opacity=".22" transform="rotate(-30 68 92)" />
      <path d="M100 58 L 100 36" stroke="#6B4423" strokeWidth="7" strokeLinecap="round" />
      {[0, 72, 144, 216, 288].map(d => (
        <ellipse key={d} cx="100" cy="46" rx="12" ry="20" fill="#6DA544" stroke="#3F7A28" strokeWidth="2.5" transform={`rotate(${d - 36} 100 62)`} />
      ))}
      <circle cx="100" cy="62" r="8" fill="#4E8A30" />
      <Eyes x1={78} x2={122} y={128} rx={9} ry={11} white />
      <Cheeks x1={60} x2={140} y={150} />
      <Mouth x={100} y={150} stroke="#FFF1E0" />
    </svg>
  )
}

// ── Golden passionfruit — "HappyGoldens"
function Passion() {
  return (
    <svg viewBox="0 0 200 220" className="fsvg">
      <defs>
        <radialGradient id="fg-pas" cx=".36" cy=".3" r=".85"><stop offset="0" stopColor="#FFE57A" /><stop offset=".6" stopColor="#FFC50F" /><stop offset="1" stopColor="#E9A400" /></radialGradient>
      </defs>
      <Feet color="#D99A00" />
      <path d="M100 58 C 100 44, 104 36, 110 30" fill="none" stroke="#6B8E2A" strokeWidth="6" strokeLinecap="round" />
      <path className="leaf" d="M106 42 C 124 22, 152 26, 160 38 C 142 52, 120 52, 106 42 Z" fill="#7DBB42" stroke="#4E8A30" strokeWidth="3" />
      <circle cx="100" cy="128" r="72" fill="url(#fg-pas)" stroke="#D99A00" strokeWidth="4" />
      {PASSION_FRECKLES.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={p.r} fill="#FFF3B0" opacity=".9" />)}
      <ellipse cx="70" cy="94" rx="16" ry="10" fill="#fff" opacity=".45" transform="rotate(-30 70 94)" />
      <Eyes x1={80} x2={120} y={128} />
      <Cheeks x1={62} x2={138} y={148} />
      <Mouth x={100} y={148} />
    </svg>
  )
}

// ── Rambutan — hairy but sweet
function Rambutan() {
  return (
    <svg viewBox="0 0 200 220" className="fsvg">
      <defs>
        <radialGradient id="fg-ram" cx=".36" cy=".3" r=".85"><stop offset="0" stopColor="#FF7B6B" /><stop offset=".6" stopColor="#E2443A" /><stop offset="1" stopColor="#B92D26" /></radialGradient>
      </defs>
      <Feet color="#B92D26" />
      <g className="hairs">
        {RAMBUTAN_HAIRS.map((h, i) => (
          <g key={i}>
            <path d={h.d} fill="none" stroke="#D2392F" strokeWidth="5" strokeLinecap="round" />
            <circle cx={h.x} cy={h.y} r="3.2" fill="#9BC53D" />
          </g>
        ))}
      </g>
      <circle cx="100" cy="128" r="66" fill="url(#fg-ram)" stroke="#A3271F" strokeWidth="3.5" />
      <ellipse cx="74" cy="98" rx="15" ry="9" fill="#fff" opacity=".35" transform="rotate(-30 74 98)" />
      <Eyes x1={80} x2={120} y={126} color="#2A1210" />
      <Cheeks x1={62} x2={138} y={146} />
      <Mouth x={100} y={146} stroke="#2A1210" />
    </svg>
  )
}

const MAP: Record<FruitKind, () => React.ReactElement> = { durian: Durian, mangosteen: Mangosteen, passion: Passion, rambutan: Rambutan }

export default function Fruit({ kind, className = '', style, blinkDelay = 0 }: { kind: FruitKind; className?: string; style?: CSSProperties; blinkDelay?: number }) {
  const Art = MAP[kind]
  return (
    <span className={`fc fc-${kind} ${className}`} style={{ ...style, ['--blink-delay' as string]: `${blinkDelay}s` }} aria-hidden="true">
      <span className="fc-body"><Art /></span>
    </span>
  )
}
