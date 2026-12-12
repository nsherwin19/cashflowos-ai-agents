'use client'
// 🏝️ The Yuan Orchard — a pastel "jelly" 3D island that IS the dashboard.
// Each building is a section (barn = Cash In, house = Customers, windmill =
// Tasks, mailbox = Approvals, tractor = Cash Out). Signs show live numbers and
// open the tab. The fruit gang hops around; Durian Win says hello.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Sparkles, Environment, Lightformer } from '@react-three/drei'
import * as THREE from 'three'

export type WorldSign = { key: string; title: string; value?: string; href: string; ico: string; alert?: boolean }
type Vec3 = [number, number, number]

// ── materials ─────────────────────────────────────────────────────────────
// "Jelly" = soft pastel with a glossy clear-coat shine.
function Jelly({ color, rough = 0.38 }: { color: string; rough?: number }) {
  return <meshPhysicalMaterial color={color} roughness={rough} clearcoat={1} clearcoatRoughness={0.12} sheen={0.5} sheenColor="#ffffff" />
}
function Clay({ color }: { color: string }) {
  return <meshStandardMaterial color={color} roughness={0.85} />
}

const go = (router: ReturnType<typeof useRouter>, href?: string) => (e: ThreeEvent<MouseEvent>) => {
  e.stopPropagation()
  void router
  // tapping a building pops open its sign's summary (the sign has the Open button)
  if (href) window.dispatchEvent(new CustomEvent('yuan-sign', { detail: href }))
}
const hoverCursor = {
  onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); document.body.style.cursor = 'pointer' },
  onPointerOut: () => { document.body.style.cursor = '' },
}

// ── floating sign above a building ────────────────────────────────────────
// The sign itself is a normal button in the page (rendered by OrchardWorld);
// this invisible anchor keeps it positioned above its building every frame.
function Sign({ s, pos }: { s?: WorldSign; pos: Vec3 }) {
  const g = useRef<THREE.Group>(null)
  const el = useRef<HTMLElement | null>(null)
  const v = useMemo(() => new THREE.Vector3(), [])
  const { camera, size } = useThree()
  useFrame(() => {
    if (!s || !g.current) return
    if (!el.current) el.current = document.getElementById(`ws-${s.key}`)
    if (!el.current) return
    g.current.getWorldPosition(v)
    v.project(camera)
    const half = el.current.offsetWidth / 2 + 6
    const x = Math.min(size.width - half, Math.max(half, (v.x + 1) / 2 * size.width)), y = (1 - v.y) / 2 * size.height
    el.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`
    el.current.style.visibility = 'visible'
  })
  return <group ref={g} position={pos} />
}

// ── buildings ─────────────────────────────────────────────────────────────
function Barn({ pos, href, rot = 0.35 }: { pos: Vec3; href?: string; rot?: number }) {
  const router = useRouter()
  return (
    <group position={pos} rotation={[0, rot, 0]} onClick={go(router, href)} {...hoverCursor}>
      <mesh position={[0, 0.8, 0]} castShadow>
        <boxGeometry args={[2, 1.6, 1.6]} />
        <Jelly color="#F7B9CB" />
      </mesh>
      <mesh position={[0, 1.6, 0]} scale={[1.08, 0.8, 0.88]} castShadow>
        <sphereGeometry args={[1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <Jelly color="#FFF0F4" />
      </mesh>
      {/* door + cross */}
      <mesh position={[0, 0.5, 0.81]}>
        <boxGeometry args={[0.78, 1, 0.04]} />
        <Jelly color="#FFFFFF" />
      </mesh>
      <mesh position={[0, 0.5, 0.835]}>
        <boxGeometry args={[0.62, 0.84, 0.02]} />
        <Jelly color="#F4A3BA" />
      </mesh>
      <mesh position={[0, 0.5, 0.85]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[1.1, 0.07, 0.02]} />
        <Jelly color="#FFFFFF" />
      </mesh>
      {/* heart window */}
      <group position={[0, 1.95, 0.72]} scale={0.22}>
        <mesh position={[-0.42, 0.25, 0]}><sphereGeometry args={[0.55, 20, 16]} /><Jelly color="#FFFFFF" /></mesh>
        <mesh position={[0.42, 0.25, 0]}><sphereGeometry args={[0.55, 20, 16]} /><Jelly color="#FFFFFF" /></mesh>
        <mesh position={[0, -0.25, 0]} rotation={[0, 0, Math.PI / 4]}><boxGeometry args={[1.05, 1.05, 0.6]} /><Jelly color="#FFFFFF" /></mesh>
      </group>
      {/* hay bales */}
      <mesh position={[1.35, 0.25, 0.6]} rotation={[Math.PI / 2, 0, 0.3]} castShadow>
        <cylinderGeometry args={[0.26, 0.26, 0.45, 20]} />
        <Clay color="#F6DC86" />
      </mesh>
      <mesh position={[1.25, 0.25, 1.1]} rotation={[Math.PI / 2, 0, -0.2]} castShadow>
        <cylinderGeometry args={[0.26, 0.26, 0.45, 20]} />
        <Clay color="#F2D374" />
      </mesh>
    </group>
  )
}

function Smoke() {
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    g.current?.children.forEach((c, i) => {
      const t = (clock.elapsedTime * 0.35 + i / 3) % 1
      c.position.set(Math.sin(t * 6 + i) * 0.08, t * 1.1, 0)
      const s = 0.12 + t * 0.2
      c.scale.setScalar(s)
      ;((c as THREE.Mesh).material as THREE.MeshPhysicalMaterial).opacity = 1 - t
    })
  })
  return (
    <group ref={g}>
      {[0, 1, 2].map(i => (
        <mesh key={i}>
          <sphereGeometry args={[1, 16, 12]} />
          <meshPhysicalMaterial color="#FFFFFF" transparent roughness={0.6} clearcoat={0.5} />
        </mesh>
      ))}
    </group>
  )
}

function House({ pos, href, rot = -0.45 }: { pos: Vec3; href?: string; rot?: number }) {
  const router = useRouter()
  return (
    <group position={pos} rotation={[0, rot, 0]} onClick={go(router, href)} {...hoverCursor}>
      <mesh position={[0, 0.65, 0]} castShadow>
        <boxGeometry args={[1.6, 1.3, 1.4]} />
        <Jelly color="#BCD7F7" />
      </mesh>
      <mesh position={[0, 1.78, 0]} rotation={[0, Math.PI / 4, 0]} scale={[1, 1, 0.9]} castShadow>
        <coneGeometry args={[1.32, 0.96, 4]} />
        <Jelly color="#93B6EE" />
      </mesh>
      <mesh position={[0.45, 2.05, -0.1]} castShadow>
        <boxGeometry args={[0.24, 0.5, 0.24]} />
        <Jelly color="#E8B7A4" />
      </mesh>
      <group position={[0.45, 2.35, -0.1]}><Smoke /></group>
      <mesh position={[-0.35, 0.45, 0.71]}>
        <boxGeometry args={[0.42, 0.7, 0.04]} />
        <Jelly color="#E9B48E" />
      </mesh>
      {[[0.35, 0.8], [-0.35, 1.05]].map(([x, y], i) => (
        <group key={i} position={[x, y, 0.71]}>
          <mesh><boxGeometry args={[0.36, 0.36, 0.04]} /><Jelly color="#FFFFFF" /></mesh>
          <mesh position={[0, 0, 0.01]}><boxGeometry args={[0.26, 0.26, 0.04]} /><Jelly color="#DDEBFF" /></mesh>
        </group>
      ))}
    </group>
  )
}

function Windmill({ pos, href, rot = 0.1 }: { pos: Vec3; href?: string; rot?: number }) {
  const router = useRouter()
  const blades = useRef<THREE.Group>(null)
  useFrame((_, d) => { if (blades.current) blades.current.rotation.z -= d * 0.9 })
  return (
    <group position={pos} rotation={[0, rot, 0]} onClick={go(router, href)} {...hoverCursor}>
      <mesh position={[0, 1.05, 0]} castShadow>
        <cylinderGeometry args={[0.5, 0.78, 2.1, 28]} />
        <Jelly color="#FCE6C4" />
      </mesh>
      <mesh position={[0, 2.25, 0]} castShadow>
        <sphereGeometry args={[0.62, 28, 20]} />
        <Jelly color="#CDB9F4" />
      </mesh>
      <mesh position={[0, 0.4, 0.66]}>
        <boxGeometry args={[0.36, 0.6, 0.06]} />
        <Jelly color="#B9A3EE" />
      </mesh>
      <group ref={blades} position={[0, 2.1, 0.68]}>
        <mesh><sphereGeometry args={[0.14, 16, 12]} /><Jelly color="#B9A3EE" /></mesh>
        {[0, 1, 2, 3].map(i => (
          <group key={i} rotation={[0, 0, (i * Math.PI) / 2]}>
            <mesh position={[0, 0.72, 0]} castShadow>
              <boxGeometry args={[0.34, 1.2, 0.06]} />
              <Jelly color="#FFE68F" />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
}

function Mailbox({ pos, href, flag, rot = -0.6 }: { pos: Vec3; href?: string; flag: boolean; rot?: number }) {
  const router = useRouter()
  const f = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => { if (f.current) f.current.rotation.z = flag ? Math.sin(clock.elapsedTime * 4) * 0.15 : -Math.PI / 2 })
  return (
    <group position={pos} rotation={[0, rot, 0]} onClick={go(router, href)} {...hoverCursor}>
      <mesh position={[0, 0.4, 0]} castShadow><cylinderGeometry args={[0.06, 0.06, 0.8, 10]} /><Clay color="#B98A64" /></mesh>
      <mesh position={[0, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.22, 0.4, 8, 16]} />
        <Jelly color="#FFB4C6" />
      </mesh>
      <mesh ref={f} position={[0.26, 1.0, 0.05]}>
        <boxGeometry args={[0.04, 0.34, 0.18]} />
        <Jelly color={flag ? '#FF6B8B' : '#FFD38A'} />
      </mesh>
    </group>
  )
}

function Tractor({ pos, href, rot = 2.2 }: { pos: Vec3; href?: string; rot?: number }) {
  const router = useRouter()
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => { if (g.current) g.current.position.y = Math.abs(Math.sin(clock.elapsedTime * 3)) * 0.03 })
  return (
    <group position={pos} rotation={[0, rot, 0]} onClick={go(router, href)} {...hoverCursor}>
      <group ref={g}>
        <mesh position={[0, 0.45, 0]} castShadow><boxGeometry args={[0.9, 0.42, 0.6]} /><Jelly color="#A8E6CF" /></mesh>
        <mesh position={[-0.18, 0.82, 0]} castShadow><boxGeometry args={[0.42, 0.38, 0.52]} /><Jelly color="#C5F2E0" /></mesh>
        <mesh position={[0.95, 0.38, 0]} castShadow><boxGeometry args={[0.7, 0.3, 0.6]} /><Jelly color="#FFC9D6" /></mesh>
        {[[0.6, 0.1], [1.2, 0.1]].map(([x], i) => (
          <mesh key={i} position={[x, 0.62, 0]}><sphereGeometry args={[0.13, 14, 12]} /><Jelly color={i ? '#7A3A6E' : '#FFC50F'} /></mesh>
        ))}
      </group>
      {[[-0.28, 0.33], [-0.28, -0.33], [0.32, 0.33], [0.32, -0.33], [1.0, 0.33], [1.0, -0.33]].map(([x, z], i) => (
        <mesh key={i} position={[x, i < 2 ? 0.26 : 0.18, z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[i < 2 ? 0.26 : 0.18, i < 2 ? 0.26 : 0.18, 0.12, 20]} />
          <Jelly color="#6E7BA8" />
        </mesh>
      ))}
    </group>
  )
}

// ── trees ─────────────────────────────────────────────────────────────────
type TreeKind = 'durian' | 'mangosteen' | 'rambutan' | 'pink' | 'peach' | 'lemon'
const TREE: Record<TreeKind, { leaf: string; leaf2: string; fruit?: string }> = {
  durian: { leaf: '#9FD67E', leaf2: '#B7E58F', fruit: '#9DBE45' },
  mangosteen: { leaf: '#8ECF86', leaf2: '#A9DD98', fruit: '#7A2F6A' },
  rambutan: { leaf: '#9AD88C', leaf2: '#BDE8A4', fruit: '#F0574C' },
  pink: { leaf: '#F9B8D1', leaf2: '#FCCFE0' },
  peach: { leaf: '#FFC9A8', leaf2: '#FFDCC4' },
  lemon: { leaf: '#FFE07A', leaf2: '#FFEBA6' },
}
const CANOPY: [number, number, number, number][] = [[0, 1.55, 0, 0.62], [-0.42, 1.3, 0.12, 0.45], [0.44, 1.32, -0.08, 0.47], [0.05, 1.25, 0.42, 0.42], [-0.05, 1.95, -0.05, 0.42]]
const HANG: Vec3[] = [[-0.38, 0.92, 0.42], [0.5, 0.96, 0.3], [0.1, 0.88, 0.62], [-0.6, 1.0, -0.15], [0.55, 1.0, -0.4]]

function Tree({ pos, kind, s = 1 }: { pos: Vec3; kind: TreeKind; s?: number }) {
  const c = TREE[kind]
  const g = useRef<THREE.Group>(null)
  const off = pos[0] * 1.7 + pos[2]
  useFrame(({ clock }) => { if (g.current) g.current.rotation.z = Math.sin(clock.elapsedTime * 0.9 + off) * 0.025 })
  return (
    <group position={pos} scale={s}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.17, 1.1, 12]} />
        <Clay color="#B98A64" />
      </mesh>
      <group ref={g}>
        {CANOPY.map(([x, y, z, r], i) => (
          <mesh key={i} position={[x, y, z]} castShadow>
            <sphereGeometry args={[r, 28, 20]} />
            <Jelly color={i % 2 ? c.leaf2 : c.leaf} />
          </mesh>
        ))}
        {c.fruit ? HANG.map((p, i) => (
          <mesh key={i} position={p} castShadow>
            {kind === 'durian' ? <icosahedronGeometry args={[0.13, 0]} /> : <sphereGeometry args={[kind === 'rambutan' ? 0.09 : 0.11, 14, 12]} />}
            {kind === 'durian' ? <meshPhysicalMaterial color={c.fruit} roughness={0.5} clearcoat={0.6} flatShading /> : <Jelly color={c.fruit!} />}
          </mesh>
        )) : null}
      </group>
    </group>
  )
}

function PassionTrellis({ pos }: { pos: Vec3 }) {
  return (
    <group position={pos} rotation={[0, 0.5, 0]}>
      {[-0.7, 0.7].map(x => (
        <mesh key={x} position={[x, 0.55, 0]} castShadow><cylinderGeometry args={[0.05, 0.05, 1.1, 8]} /><Clay color="#C79A73" /></mesh>
      ))}
      <mesh position={[0, 1.1, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.05, 0.05, 1.5, 8]} /><Clay color="#C79A73" /></mesh>
      {[-0.5, -0.2, 0.1, 0.4, 0.65].map((x, i) => (
        <mesh key={i} position={[x, 1.12 + (i % 2) * 0.05, 0]} scale={[1, 0.8, 1]}><sphereGeometry args={[0.22, 18, 14]} /><Jelly color={i % 2 ? '#A6DD8E' : '#8ED17E'} /></mesh>
      ))}
      {[-0.45, 0.0, 0.5].map((x, i) => (
        <mesh key={i} position={[x, 0.82 - (i % 2) * 0.08, 0.06]} castShadow><sphereGeometry args={[0.12, 16, 12]} /><Jelly color="#FFC93C" /></mesh>
      ))}
    </group>
  )
}

function Fence({ from, to }: { from: [number, number]; to: [number, number] }) {
  const n = Math.max(2, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.45))
  const ang = Math.atan2(to[1] - from[1], to[0] - from[0])
  const len = Math.hypot(to[0] - from[0], to[1] - from[1])
  const mid: Vec3 = [(from[0] + to[0]) / 2, 0, (from[1] + to[1]) / 2]
  return (
    <group>
      {Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n
        return (
          <mesh key={i} position={[from[0] + (to[0] - from[0]) * t, 0.22, from[1] + (to[1] - from[1]) * t]} castShadow>
            <boxGeometry args={[0.09, 0.44, 0.09]} />
            <Clay color="#D2A27A" />
          </mesh>
        )
      })}
      {[0.16, 0.32].map(y => (
        <mesh key={y} position={[mid[0], y, mid[2]]} rotation={[0, -ang, 0]}>
          <boxGeometry args={[len, 0.06, 0.05]} />
          <Clay color="#E0B48C" />
        </mesh>
      ))}
    </group>
  )
}

function Pond({ pos }: { pos: Vec3 }) {
  return (
    <group position={pos}>
      <mesh position={[0, 0.02, 0]} scale={[1.25, 1, 0.9]} receiveShadow>
        <cylinderGeometry args={[1, 1, 0.06, 40]} />
        <meshPhysicalMaterial color="#9ED8F2" roughness={0.08} clearcoat={1} clearcoatRoughness={0.02} />
      </mesh>
      {[[-0.4, 0.2], [0.35, -0.25], [0.5, 0.35]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.07, z]}><cylinderGeometry args={[0.16, 0.16, 0.02, 18, 1, false, 0, Math.PI * 1.75]} /><Jelly color="#8ED17E" /></mesh>
      ))}
      <mesh position={[0.35, 0.11, -0.25]}><sphereGeometry args={[0.06, 12, 10]} /><Jelly color="#F9B8D1" /></mesh>
    </group>
  )
}

// ── the fruit gang, in 3D ─────────────────────────────────────────────────
type BuddyKind = 'durian' | 'mangosteen' | 'passion' | 'rambutan'
const BODY: Record<BuddyKind, string> = { durian: '#9FCB4C', mangosteen: '#7A3270', passion: '#FFC93C', rambutan: '#F0574C' }

function fib(n: number) {
  const pts: THREE.Vector3[] = []
  const g = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), t = g * i
    pts.push(new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r))
  }
  return pts
}

function Buddy({ kind, pos, lines, always, wander = 0 }: { kind: BuddyKind; pos: Vec3; lines: string[]; always?: string; wander?: number }) {
  const g = useRef<THREE.Group>(null)
  const body = useRef<THREE.Group>(null)
  const [hover, setHover] = useState(false)
  const [say, setSay] = useState<string | null>(always ?? null)
  const hop = useRef(0)
  const { camera, size } = useThree()
  const bubble = useRef<HTMLElement | null>(null)
  const head = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => {
    const el = document.getElementById(`wb-${kind}`)
    if (!el) return
    el.textContent = say ?? ''
    el.classList.remove('on')
    if (say) { void el.offsetWidth; el.classList.add('on') }
  }, [say, kind])
  const spikes = useMemo(() => {
    if (kind !== 'durian' && kind !== 'rambutan') return []
    return fib(kind === 'durian' ? 70 : 90).filter(v => kind === 'rambutan' || v.z < 0.12).map(v => {
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v)
      return { p: v.clone().multiplyScalar(0.44), q }
    })
  }, [kind])
  const seed = pos[0] * 3.1 + pos[2]

  useFrame(({ clock }, d) => {
    if (!g.current || !body.current) return
    const t = clock.elapsedTime
    if (wander && !hover) {
      g.current.position.x = pos[0] + Math.sin(t * 0.22 + seed) * wander
      g.current.position.z = pos[2] + Math.sin(t * 0.16 + seed * 2) * wander * 0.6
    }
    // always face the camera
    const wp = new THREE.Vector3(); g.current.getWorldPosition(wp)
    g.current.rotation.y = Math.atan2(camera.position.x - wp.x, camera.position.z - wp.z) - (g.current.parent?.rotation.y ?? 0)
    hop.current = Math.max(0, hop.current - d * 1.6)
    const jump = Math.sin(hop.current * Math.PI) * 0.8
    const idle = Math.abs(Math.sin(t * 2.2 + seed)) * (hover ? 0.22 : 0.07)
    body.current.position.y = 0.5 + jump + idle
    const sq = 1 + Math.sin(t * 4.4 + seed) * 0.025
    body.current.scale.set(1 / sq, sq, 1 / sq)
    // keep the speech bubble above the fruit's head
    if (!bubble.current) bubble.current = document.getElementById(`wb-${kind}`)
    if (bubble.current) {
      body.current.getWorldPosition(head)
      head.y += 0.95
      head.project(camera)
      const half = bubble.current.offsetWidth / 2 + 6
      const x = Math.min(size.width - half, Math.max(half, (head.x + 1) / 2 * size.width)), y = (1 - head.y) / 2 * size.height
      bubble.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
    }
  })

  const eyeY = kind === 'durian' ? 0.06 : 0.08
  const faceZ = kind === 'durian' ? 0.46 : 0.43
  return (
    <group ref={g} position={pos} scale={1.45}>
      <group
        ref={body}
        onPointerOver={e => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = '' }}
        onClick={e => {
          e.stopPropagation()
          hop.current = 1
          setSay(prev => { const pool = lines.filter(l => l !== prev); return pool[Math.floor(Math.random() * pool.length)] ?? prev })
          if (!always) setTimeout(() => setSay(null), 3200)
        }}
      >
        <mesh castShadow>
          <sphereGeometry args={[0.45, 32, 24]} />
          <Jelly color={BODY[kind]} rough={0.3} />
        </mesh>
        {spikes.map((s, i) => (
          <mesh key={i} position={s.p} quaternion={s.q}>
            {kind === 'durian' ? <coneGeometry args={[0.07, 0.17, 6]} /> : <cylinderGeometry args={[0.012, 0.02, 0.2, 5]} />}
            <Jelly color={kind === 'durian' ? '#86B23A' : '#E2453A'} />
          </mesh>
        ))}
        {kind === 'durian' ? (
          <>
            <mesh position={[0, -0.02, 0.32]} scale={[0.36, 0.27, 0.16]}><sphereGeometry args={[1, 28, 20]} /><Jelly color="#FFD43B" rough={0.3} /></mesh>
            <mesh position={[0.12, 0.5, -0.05]} rotation={[0, 0, -0.5]}><cylinderGeometry args={[0.04, 0.06, 0.26, 10]} /><Clay color="#7A4E2A" /></mesh>
            {[-0.12, 0.12].map(x => <mesh key={x} position={[x, -0.48, 0]}><capsuleGeometry args={[0.06, 0.1, 6, 10]} /><Clay color="#7A4E2A" /></mesh>)}
          </>
        ) : null}
        {kind === 'mangosteen' ? [0, 1, 2, 3, 4].map(i => (
          <mesh key={i} position={[Math.cos(i * 1.256) * 0.13, 0.44, Math.sin(i * 1.256) * 0.13]} rotation={[Math.sin(i * 1.256) * 0.6, 0, -Math.cos(i * 1.256) * 0.6]} scale={[0.09, 0.04, 0.16]}>
            <sphereGeometry args={[1, 12, 10]} /><Jelly color="#7DBB42" />
          </mesh>
        )) : null}
        {kind === 'passion' ? (
          <mesh position={[0.12, 0.5, 0]} rotation={[0, 0, -0.7]} scale={[0.2, 0.05, 0.1]}><sphereGeometry args={[1, 14, 10]} /><Jelly color="#7DBB42" /></mesh>
        ) : null}
        {/* face */}
        {[-0.11, 0.11].map(x => (
          <group key={x} position={[x, eyeY, faceZ]}>
            {kind === 'mangosteen' ? <mesh scale={[1, 1.15, 0.5]}><sphereGeometry args={[0.075, 16, 12]} /><Jelly color="#FFF8EC" /></mesh> : null}
            <mesh position={[0, 0, 0.02]} scale={[1, 1.2, 0.6]}><sphereGeometry args={[0.05, 16, 12]} /><meshPhysicalMaterial color="#22170D" roughness={0.15} clearcoat={1} /></mesh>
            <mesh position={[0.016, 0.022, 0.05]}><sphereGeometry args={[0.014, 8, 6]} /><meshBasicMaterial color="#FFFFFF" /></mesh>
          </group>
        ))}
        {[-0.2, 0.2].map(x => (
          <mesh key={x} position={[x, -0.04, faceZ - 0.04]} scale={[1, 0.6, 0.3]}><sphereGeometry args={[0.055, 12, 10]} /><meshStandardMaterial color="#FF8FAB" transparent opacity={0.85} /></mesh>
        ))}
        <mesh position={[0, -0.07, faceZ + 0.01]} rotation={[0, 0, Math.PI]} scale={[1, hover || say ? 1.4 : 0.8, 1]}>
          <torusGeometry args={[0.045, 0.014, 8, 16, Math.PI]} />
          <meshStandardMaterial color="#5A1E2A" />
        </mesh>
      </group>
    </group>
  )
}

// ── THE FARM (cozy farm-sim style: wide, flatter, seen from above) ────────
const FARM_W = 13, FARM_D = 7 // half width / half depth of the fenced farm

function Ground() {
  const tufts = useMemo(() => {
    const out: Vec3[] = []
    for (let i = 0; i < 90; i++) {
      const x = ((i * 7.31) % 34) - 17, z = ((i * 4.77) % 22) - 11
      if (Math.abs(x) < 1.2 && z > -3) continue
      out.push([x, 0, z])
    }
    return out
  }, [])
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[120, 90]} />
        <meshStandardMaterial color="#A9DC86" roughness={1} />
      </mesh>
      {/* the farm yard — a slightly lighter, tidier lawn */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[FARM_W * 2, FARM_D * 2]} />
        <meshStandardMaterial color="#B9E596" roughness={1} />
      </mesh>
      {tufts.map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <coneGeometry args={[0.09, 0.28, 5]} />
          <meshStandardMaterial color={i % 3 ? '#86C766' : '#9AD47A'} roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

// dirt path from the front gate up to the house, then across to the barn
function DirtPath() {
  const tiles: { p: Vec3; w: number; d: number }[] = [
    { p: [0, 0.012, 3.4], w: 2.0, d: 8.2 },
    { p: [0, 0.012, -1.6], w: 2.0, d: 2.2 },
    { p: [4.4, 0.013, -2.4], w: 8.8, d: 1.8 },
    { p: [-2.6, 0.013, -1.2], w: 5.2, d: 1.6 },
  ]
  return (
    <group>
      {tiles.map((t, i) => (
        <mesh key={i} position={t.p} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[t.w, t.d]} />
          <meshStandardMaterial color="#EBCB98" roughness={1} />
        </mesh>
      ))}
      {[[-0.5, 2.6], [0.6, 5.2], [-0.4, 6.8], [0.3, -1.4], [-2.6, -2.2], [3.8, -2.6]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.05, z]} scale={[1, 0.45, 0.8]}>
          <sphereGeometry args={[0.12, 10, 8]} />
          <Clay color="#D9B482" />
        </mesh>
      ))}
    </group>
  )
}

// tilled crop field with rows of plants
function CropField({ pos, cols = 6, rows = 4, crop }: { pos: Vec3; cols?: number; rows?: number; crop: 'passion' | 'melon' | 'sprout' }) {
  const w = cols * 0.95, d = rows * 1.05
  const fruit = crop === 'passion' ? '#FFC93C' : crop === 'melon' ? '#F6A26B' : null
  return (
    <group position={pos}>
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[w + 0.5, 0.08, d + 0.4]} />
        <Clay color="#B98763" />
      </mesh>
      {Array.from({ length: rows }, (_, r) => (
        <mesh key={r} position={[0, 0.12, -d / 2 + 0.52 + r * 1.05]} receiveShadow>
          <boxGeometry args={[w + 0.2, 0.1, 0.55]} />
          <Clay color="#A8754F" />
        </mesh>
      ))}
      {Array.from({ length: rows * cols }, (_, i) => {
        const r = Math.floor(i / cols), c = i % cols
        const x = -w / 2 + 0.48 + c * 0.95, z = -d / 2 + 0.52 + r * 1.05
        return (
          <group key={i} position={[x, 0.18, z]}>
            <mesh castShadow scale={[1, 0.8, 1]}><sphereGeometry args={[0.26, 14, 10]} /><Jelly color={(i % 2) ? '#7FC66A' : '#8FD27A'} rough={0.6} /></mesh>
            {fruit ? <mesh position={[0.12, 0.12, 0.14]} castShadow><sphereGeometry args={[0.11, 12, 10]} /><Jelly color={fruit} /></mesh> : null}
            {crop === 'sprout' ? <mesh position={[0, 0.24, 0]}><coneGeometry args={[0.06, 0.2, 6]} /><Jelly color="#5FB04C" /></mesh> : null}
          </group>
        )
      })}
    </group>
  )
}

// wooden shipping bin by the house — where the harvest goes
function ShippingBin({ pos }: { pos: Vec3 }) {
  return (
    <group position={pos}>
      <mesh position={[0, 0.35, 0]} castShadow><boxGeometry args={[1.1, 0.7, 0.8]} /><Clay color="#C8935E" /></mesh>
      <mesh position={[0, 0.74, -0.05]} rotation={[-0.35, 0, 0]} castShadow><boxGeometry args={[1.16, 0.08, 0.86]} /><Clay color="#A8754F" /></mesh>
      {[-0.35, 0, 0.35].map(x => <mesh key={x} position={[x, 0.35, 0.41]}><boxGeometry args={[0.06, 0.66, 0.02]} /><Clay color="#A8754F" /></mesh>)}
      <mesh position={[0.2, 0.84, 0.1]}><sphereGeometry args={[0.13, 12, 10]} /><Jelly color="#FFC93C" /></mesh>
      <mesh position={[-0.15, 0.82, 0.15]}><sphereGeometry args={[0.12, 12, 10]} /><Jelly color="#7A2F6A" /></mesh>
    </group>
  )
}

function Coop({ pos }: { pos: Vec3 }) {
  return (
    <group position={pos}>
      <mesh position={[0, 0.5, 0]} castShadow><boxGeometry args={[1.5, 1, 1.2]} /><Jelly color="#FFE3B8" rough={0.6} /></mesh>
      <mesh position={[0, 1.25, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[1.25, 0.6, 4]} /><Jelly color="#F29E8E" rough={0.5} /></mesh>
      <mesh position={[0, 0.35, 0.61]}><boxGeometry args={[0.4, 0.5, 0.02]} /><Clay color="#8C5E3C" /></mesh>
    </group>
  )
}

function Chicken({ home, r = 1.4, seed = 0 }: { home: Vec3; r?: number; seed?: number }) {
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (!g.current) return
    const t = clock.elapsedTime * 0.35 + seed
    const x = home[0] + Math.sin(t) * r, z = home[2] + Math.sin(t * 1.7) * r * 0.5
    const dx = Math.cos(t) * r, dz = Math.cos(t * 1.7) * 1.7 * r * 0.5
    g.current.position.set(x, Math.abs(Math.sin(clock.elapsedTime * 8 + seed)) * 0.04, z)
    g.current.rotation.y = Math.atan2(dx, dz)
  })
  return (
    <group ref={g} scale={0.75}>
      <mesh position={[0, 0.32, 0]} castShadow scale={[0.9, 0.85, 1.1]}><sphereGeometry args={[0.28, 16, 12]} /><Jelly color="#FFFFFF" rough={0.5} /></mesh>
      <mesh position={[0, 0.58, 0.18]} castShadow><sphereGeometry args={[0.16, 14, 10]} /><Jelly color="#FFFFFF" rough={0.5} /></mesh>
      <mesh position={[0, 0.76, 0.18]}><sphereGeometry args={[0.06, 10, 8]} /><Jelly color="#F0574C" /></mesh>
      <mesh position={[0, 0.56, 0.34]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.05, 0.12, 6]} /><Jelly color="#FFB020" /></mesh>
      {[-0.07, 0.07].map(x => <mesh key={x} position={[x, 0.62, 0.3]}><sphereGeometry args={[0.025, 8, 6]} /><meshBasicMaterial color="#22170D" /></mesh>)}
    </group>
  )
}

function FarmFlowers() {
  const spots = useMemo(() => {
    const cols = ['#F9B8D1', '#CDB9F4', '#FFE07A', '#FFFFFF', '#FFC9A8']
    const out: { p: Vec3; c: string }[] = []
    for (let i = 0; i < 40; i++) {
      const side = i % 2 ? 1 : -1
      out.push({ p: [side * (1.3 + (i % 5) * 0.12), 0.08, 1 + ((i * 0.37) % 6.2)], c: cols[i % cols.length] })
    }
    for (let i = 0; i < 26; i++) out.push({ p: [-FARM_W + 0.6 + ((i * 2.1) % (FARM_W * 2 - 1.2)), 0.08, FARM_D - 0.5 - (i % 2) * 0.3], c: cols[(i + 2) % cols.length] })
    return out
  }, [])
  return (
    <group>
      {spots.map((f, i) => (
        <group key={i} position={f.p}>
          <mesh><sphereGeometry args={[0.09, 10, 8]} /><Jelly color={f.c} /></mesh>
          <mesh position={[0, 0.05, 0]}><sphereGeometry args={[0.04, 8, 6]} /><Jelly color="#FFD34D" /></mesh>
        </group>
      ))}
    </group>
  )
}

// ── orthographic camera: flat "game board" look that fits the screen width
function OrthoFit({ narrow }: { narrow: boolean }) {
  const { camera, size } = useThree()
  useEffect(() => {
    const visible = narrow ? 17 : size.width < 900 ? 23 : 25.5
    const cam = camera as THREE.OrthographicCamera
    cam.zoom = size.width / visible
    cam.position.set(narrow ? 2.4 : 0, 22, 15)
    cam.lookAt(narrow ? 2.4 : 0, 0, narrow ? 1.6 : 1.4)
    cam.updateProjectionMatrix()
  }, [camera, size.width, size.height, narrow])
  return null
}

export default function World({ signs, name, touch }: { signs: WorldSign[]; name: string; touch: boolean }) {
  const s = (k: string) => signs.find(x => x.key === k)
  const approvals = s('approvals')
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const m = window.matchMedia('(max-width: 768px)')
    const on = () => setNarrow(m.matches)
    on(); m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  void touch
  return (
    <Canvas shadows orthographic dpr={[1, 2]} camera={{ position: [0, 22, 15], zoom: 40, near: 0.1, far: 200 }} gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.05 }} onPointerMissed={() => { document.body.style.cursor = ''; window.dispatchEvent(new CustomEvent('yuan-sign', { detail: null })) }}>
      <OrthoFit narrow={narrow} />
      <color attach="background" args={['#A9DC86']} />
      <ambientLight intensity={0.45} />
      <hemisphereLight args={['#FFFFFF', '#CFE8B0', 0.6]} />
      <directionalLight position={[-8, 16, 10]} intensity={1.7} color="#FFF4E0" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-18} shadow-camera-right={18} shadow-camera-top={14} shadow-camera-bottom={-14} shadow-bias={-0.0004} />
      <Environment resolution={64}>
        <Lightformer intensity={1} position={[0, 5, 5]} scale={[10, 5, 1]} color="#FFFFFF" />
        <Lightformer intensity={0.8} position={[-5, 2, -2]} scale={[6, 4, 1]} color="#FFF0E0" />
      </Environment>

      <Ground />
      <DirtPath />

      {/* back row: farmhouse, barn, windmill, coop */}
      <House pos={[0, 0, -4.3]} rot={0} href={s('customers')?.href} />
      <ShippingBin pos={[2.2, 0, -3.5]} />
      <Mailbox pos={[-1.7, 0, -3.1]} rot={0} href={approvals?.href} flag={!!approvals?.alert} />
      <Barn pos={[5.6, 0, -4.7]} rot={0} href={s('cash-in')?.href} />
      <Windmill pos={[9.6, 0, -4.8]} rot={0} href={s('tasks')?.href} />
      <Coop pos={[11.2, 0, -2.6]} />
      <Chicken home={[10.4, 0, -0.9]} seed={0} />
      <Chicken home={[11.3, 0, -0.4]} seed={2.1} r={1.1} />
      <Chicken home={[9.8, 0, 0.2]} seed={4.4} r={0.9} />
      <Tractor pos={[-4.6, 0, -1.3]} rot={Math.PI / 2} href={s('cash-out')?.href} />

      {/* fields + orchard */}
      <CropField pos={[-8.6, 0, 1.4]} cols={6} rows={4} crop="passion" />
      <CropField pos={[-4.3, 0, 3.6]} cols={3} rows={3} crop="sprout" />
      <PassionTrellis pos={[-9.2, 0, -2.4]} />
      {[[4.6, 2.2, 'durian'], [6.8, 2.2, 'mangosteen'], [9.0, 2.2, 'durian'], [11.2, 2.2, 'rambutan'],
        [4.6, 4.8, 'mangosteen'], [6.8, 4.8, 'durian'], [9.0, 4.8, 'rambutan'], [11.2, 4.8, 'mangosteen']].map(([x, z, k], i) => (
        <Tree key={i} pos={[x as number, 0, z as number]} kind={k as TreeKind} s={0.9} />
      ))}
      <Pond pos={[2.4, 0, 4.4]} />

      {/* fence around the farm, gate at the front */}
      <Fence from={[-FARM_W, -FARM_D]} to={[FARM_W, -FARM_D]} />
      <Fence from={[-FARM_W, -FARM_D]} to={[-FARM_W, FARM_D]} />
      <Fence from={[FARM_W, -FARM_D]} to={[FARM_W, FARM_D]} />
      <Fence from={[-FARM_W, FARM_D]} to={[-1.3, FARM_D]} />
      <Fence from={[1.3, FARM_D]} to={[FARM_W, FARM_D]} />

      {/* pastel trees outside the fence */}
      {[-14.5, -11, -7.5, -1.5, 1.8, 5.5, 12, 15].map((x, i) => (
        <Tree key={`b${i}`} pos={[x, 0, -8.6 - (i % 2) * 0.8]} kind={(['pink', 'peach', 'lemon', 'pink', 'peach', 'lemon', 'pink', 'peach'] as TreeKind[])[i]} s={1.1} />
      ))}
      {[-3.5, 0.5, 3.5].map((z, i) => <Tree key={`l${i}`} pos={[-15, 0, z]} kind={i % 2 ? 'peach' : 'pink'} s={1} />)}
      {[-3.5, 0.5, 3.5].map((z, i) => <Tree key={`r${i}`} pos={[15, 0, z]} kind={i % 2 ? 'lemon' : 'pink'} s={1} />)}
      <FarmFlowers />

      {/* the fruit gang, out in the yard */}
      <Buddy kind="durian" pos={[0, 0, 1.4]} wander={0.4} always={`Hello ${name}!`} lines={[`Hello ${name}!`, 'King of fruits, at your service 👑', 'Smell that? Success! 😋', 'Let’s sell some durians!', '#durYuan 💛']} />
      <Buddy kind="mangosteen" pos={[-2.4, 0, 0.4]} wander={0.9} lines={['Queen of fruits! 💜', 'Sweet day ahead~', 'Purple power! ✨']} />
      <Buddy kind="passion" pos={[-6.4, 0, 5.2]} wander={0.8} lines={['So much passion! 💛', 'Happy Goldens!', 'Fresh from the orchard!']} />
      <Buddy kind="rambutan" pos={[2.8, 0, 0.6]} wander={0.9} lines={['Hairy but sweet 😎', 'Hi hi hi! 👋', 'Red hot sales! 🔥']} />

      <Sign s={s('cash-in')} pos={narrow ? [5.0, 3.3, -6.2] : [5.6, 3.3, -4.7]} />
      <Sign s={s('customers')} pos={[0, 3.2, -4.3]} />
      <Sign s={s('tasks')} pos={narrow ? [9.6, 3.6, -1.6] : [9.6, 3.6, -4.8]} />
      <Sign s={approvals} pos={[-1.7, 1.9, -3.1]} />
      <Sign s={s('cash-out')} pos={[-4.6, 1.9, -1.3]} />

      <Sparkles count={30} scale={[28, 3, 16]} position={[0, 1.5, 0]} size={3} speed={0.25} color="#FFFFFF" />
    </Canvas>
  )
}
