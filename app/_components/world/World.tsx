'use client'
// 🏝️ The Yuan Orchard — a pastel "jelly" 3D island that IS the dashboard.
// Each building is a section (barn = Cash In, house = Customers, windmill =
// Tasks, mailbox = Approvals, tractor = Cash Out). Signs show live numbers and
// open the tab. The fruit gang hops around; Durian Win says hello.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, Sparkles, ContactShadows, Environment, Lightformer } from '@react-three/drei'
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
  if (href) router.push(href)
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

// ── the island ────────────────────────────────────────────────────────────
function Island() {
  const path = useMemo(() => {
    const pts: Vec3[] = []
    for (let i = 0; i <= 16; i++) {
      const t = i / 16
      pts.push([Math.sin(t * Math.PI * 1.2) * 0.9 - 0.2, 0.02, 5.6 - t * 6.4])
    }
    return pts
  }, [])
  return (
    <group>
      {/* grass top with a soft rounded rim */}
      <mesh position={[0, -0.25, 0]} receiveShadow>
        <cylinderGeometry args={[6, 6, 0.5, 72]} />
        <Jelly color="#BFEAC6" rough={0.55} />
      </mesh>
      <mesh position={[0, -0.25, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[6, 0.26, 18, 96]} />
        <Jelly color="#B2E3BA" rough={0.5} />
      </mesh>
      {/* chocolate-cake soil */}
      <mesh position={[0, -1.15, 0]}>
        <cylinderGeometry args={[6.05, 5.7, 1.3, 72]} />
        <Clay color="#D9AE86" />
      </mesh>
      <mesh position={[0, -1.85, 0]}>
        <cylinderGeometry args={[5.7, 5.4, 0.2, 72]} />
        <Clay color="#C79A73" />
      </mesh>
      {/* sandy path */}
      {path.map((p, i) => (
        <mesh key={i} position={p} receiveShadow>
          <cylinderGeometry args={[0.62, 0.62, 0.04, 28]} />
          <Clay color="#F4D7A8" />
        </mesh>
      ))}
      {/* hills at the back */}
      <mesh position={[-2.8, -0.2, -4.4]} scale={[2.2, 1.9, 1.3]}>
        <sphereGeometry args={[1, 32, 24]} />
        <Jelly color="#A9DDB1" />
      </mesh>
      <mesh position={[0.6, -0.3, -4.9]} scale={[2.6, 2.4, 1.2]}>
        <sphereGeometry args={[1, 32, 24]} />
        <Jelly color="#C3EDBE" />
      </mesh>
      <mesh position={[3.4, -0.2, -4.1]} scale={[1.9, 1.6, 1.3]}>
        <sphereGeometry args={[1, 32, 24]} />
        <Jelly color="#B4E4C2" />
      </mesh>
    </group>
  )
}

// ── buildings ─────────────────────────────────────────────────────────────
function Barn({ pos, href }: { pos: Vec3; href?: string }) {
  const router = useRouter()
  return (
    <group position={pos} rotation={[0, 0.35, 0]} onClick={go(router, href)} {...hoverCursor}>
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

function House({ pos, href }: { pos: Vec3; href?: string }) {
  const router = useRouter()
  return (
    <group position={pos} rotation={[0, -0.45, 0]} onClick={go(router, href)} {...hoverCursor}>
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

function Windmill({ pos, href }: { pos: Vec3; href?: string }) {
  const router = useRouter()
  const blades = useRef<THREE.Group>(null)
  useFrame((_, d) => { if (blades.current) blades.current.rotation.z -= d * 0.9 })
  return (
    <group position={pos} rotation={[0, 0.1, 0]} onClick={go(router, href)} {...hoverCursor}>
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

function Mailbox({ pos, href, flag }: { pos: Vec3; href?: string; flag: boolean }) {
  const router = useRouter()
  const f = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => { if (f.current) f.current.rotation.z = flag ? Math.sin(clock.elapsedTime * 4) * 0.15 : -Math.PI / 2 })
  return (
    <group position={pos} rotation={[0, -0.6, 0]} onClick={go(router, href)} {...hoverCursor}>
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

function Tractor({ pos, href }: { pos: Vec3; href?: string }) {
  const router = useRouter()
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => { if (g.current) g.current.position.y = Math.abs(Math.sin(clock.elapsedTime * 3)) * 0.03 })
  return (
    <group position={pos} rotation={[0, 2.2, 0]} onClick={go(router, href)} {...hoverCursor}>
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

function Flowers() {
  const spots = useMemo(() => {
    const out: { p: Vec3; c: string }[] = []
    const cols = ['#F9B8D1', '#CDB9F4', '#FFE07A', '#FFFFFF', '#FFC9A8', '#A7DDF5']
    for (let i = 0; i < 46; i++) {
      const a = i * 2.39996, r = 2.2 + ((i * 37) % 33) / 10
      const x = Math.cos(a) * r, z = Math.sin(a) * r
      if (Math.abs(x + 0.2) < 1.1 && z > -1) continue // keep off the path
      out.push({ p: [x, 0.08, z], c: cols[i % cols.length] })
    }
    return out
  }, [])
  return (
    <group>
      {spots.map((f, i) => (
        <group key={i} position={f.p}>
          <mesh><sphereGeometry args={[0.08, 10, 8]} /><Jelly color={f.c} /></mesh>
          <mesh position={[0, 0.04, 0]}><sphereGeometry args={[0.035, 8, 6]} /><Jelly color="#FFD34D" /></mesh>
        </group>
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

function Cloud({ pos, s = 1, speed = 0.3 }: { pos: Vec3; s?: number; speed?: number }) {
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (!g.current) return
    g.current.position.y = pos[1] + Math.sin(clock.elapsedTime * speed + pos[0]) * 0.18
    g.current.position.x = pos[0] + Math.sin(clock.elapsedTime * speed * 0.5) * 0.4
  })
  return (
    <group ref={g} position={pos} scale={s}>
      {[[0, 0, 0, 0.75], [0.75, -0.12, 0.1, 0.55], [-0.75, -0.15, 0, 0.55], [0.3, 0.35, -0.1, 0.55], [-0.35, 0.28, 0.1, 0.5]].map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]}><sphereGeometry args={[r, 28, 20]} /><Jelly color="#FFFFFF" rough={0.55} /></mesh>
      ))}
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

function Buddy({ kind, pos, lines, always }: { kind: BuddyKind; pos: Vec3; lines: string[]; always?: string }) {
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

// ── camera that steps back on narrow (phone) screens so the island fits ──
function useFit() {
  const { size } = useThree()
  const aspect = size.width / Math.max(1, size.height)
  const k = Math.min(1.9, Math.max(1, 1.02 / aspect))
  return { k, targetY: k > 1.3 ? 1.5 : 0.8 }
}
function CameraFit() {
  const { camera } = useThree()
  const { k, targetY } = useFit()
  useEffect(() => {
    camera.position.set(12 * k, 10.2 * k + (targetY - 0.8), 13.6 * k)
    camera.updateProjectionMatrix()
  }, [camera, k, targetY])
  return null
}
function Controls({ touch }: { touch: boolean }) {
  const { targetY } = useFit()
  return (
    <OrbitControls
      target={[0, targetY, 0]}
      enablePan={false}
      enableZoom={false}
      enableRotate={!touch}
      enableDamping
      minPolarAngle={0.75}
      maxPolarAngle={1.2}
    />
  )
}

// ── gentle sway of the whole island ───────────────────────────────────────
function Sway({ children }: { children: ReactNode }) {
  const g = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (!g.current) return
    g.current.rotation.y = Math.sin(clock.elapsedTime * 0.12) * 0.12
    g.current.position.y = Math.sin(clock.elapsedTime * 0.6) * 0.06
  })
  return <group ref={g}>{children}</group>
}

export default function World({ signs, name, touch }: { signs: WorldSign[]; name: string; touch: boolean }) {
  const s = (k: string) => signs.find(x => x.key === k)
  const approvals = s('approvals')
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [12, 10.2, 13.6], fov: 34 }} gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.05 }} onPointerMissed={() => { document.body.style.cursor = '' }}>
      <ambientLight intensity={0.3} />
      <hemisphereLight args={["#FFFFFF", "#F2C9B8", 0.55]} />
      <directionalLight position={[6, 11, 5]} intensity={1.9} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-bias={-0.0004} />
      {/* soft studio reflections for the jelly shine (built-in, nothing downloaded) */}
      <Environment resolution={64}>
        <Lightformer intensity={1.2} position={[0, 5, 5]} scale={[10, 5, 1]} color="#FFFFFF" />
        <Lightformer intensity={1.2} position={[-5, 2, -2]} scale={[6, 4, 1]} color="#FFE3EE" />
        <Lightformer intensity={1.2} position={[5, 2, -2]} scale={[6, 4, 1]} color="#E3F1FF" />
      </Environment>

      <Sway>
        <Island />
        <Barn pos={[-2.7, 0, -1.3]} href={s('cash-in')?.href} />
        <House pos={[2.7, 0, -1.2]} href={s('customers')?.href} />
        <Windmill pos={[0.3, 0, -3.3]} href={s('tasks')?.href} />
        <Mailbox pos={[3.5, 0, 0.9]} href={approvals?.href} flag={!!approvals?.alert} />
        <Tractor pos={[-2.7, 0, 3.5]} href={s('cash-out')?.href} />
        <Pond pos={[3.0, 0, 2.4]} />
        <PassionTrellis pos={[-3.7, 0, 1.4]} />
        <Fence from={[-4.6, 0.4]} to={[-2.6, 2.3]} />
        <Fence from={[-2.6, 2.3]} to={[-1.9, 1.2]} />

        <Tree pos={[-4.4, 0, -2.4]} kind="durian" s={1.05} />
        <Tree pos={[-4.7, 0, -0.3]} kind="pink" s={0.85} />
        <Tree pos={[4.6, 0, -2.0]} kind="mangosteen" />
        <Tree pos={[4.8, 0, 0.3]} kind="peach" s={0.8} />
        <Tree pos={[-1.2, 0, -4.4]} kind="rambutan" s={0.9} />
        <Tree pos={[2.4, 0, -4.2]} kind="lemon" s={0.85} />
        <Tree pos={[2.9, 0, 4.4]} kind="pink" s={0.7} />
        <Tree pos={[4.3, 0, 3.6]} kind="durian" s={0.75} />
        <Tree pos={[-4.6, 0, 2.4]} kind="mangosteen" s={0.75} />
        <Flowers />

        <Buddy kind="durian" pos={[0.15, 0, 3.2]} always={`Hello ${name}!`} lines={[`Hello ${name}!`, 'King of fruits, at your service 👑', 'Smell that? Success! 😋', 'Let’s sell some durians!', '#durYuan 💛']} />
        <Buddy kind="mangosteen" pos={[-1.6, 0, 0.3]} lines={['Queen of fruits! 💜', 'Sweet day ahead~', 'Purple power! ✨']} />
        <Buddy kind="passion" pos={[-0.9, 0, 4.4]} lines={['So much passion! 💛', 'Happy Goldens!', 'Fresh from the orchard!']} />
        <Buddy kind="rambutan" pos={[2.0, 0, 0.4]} lines={['Hairy but sweet 😎', 'Hi hi hi! 👋', 'Red hot sales! 🔥']} />

        <Sign s={s('cash-in')} pos={[-2.7, 3.1, -1.3]} />
        <Sign s={s('customers')} pos={[2.7, 3.0, -1.2]} />
        <Sign s={s('tasks')} pos={[0.3, 3.4, -3.3]} />
        <Sign s={approvals} pos={[3.5, 1.9, 0.9]} />
        <Sign s={s("cash-out")} pos={[-2.7, 1.8, 3.5]} />
      </Sway>

      <Cloud pos={[-4.5, 4.4, -3]} s={0.85} />
      <Cloud pos={[4.6, 4.6, -3.2]} s={0.95} speed={0.25} />
      <Cloud pos={[0.2, 5.2, -5.5]} s={0.7} speed={0.4} />
      <Sparkles count={50} scale={[13, 6, 13]} position={[0, 3, 0]} size={4} speed={0.3} color="#FFFFFF" />
      <ContactShadows position={[0, -2.05, 0]} opacity={0.3} scale={18} blur={2.6} far={4} color="#C98F86" />

      <CameraFit />
      <Controls touch={touch} />
    </Canvas>
  )
}
