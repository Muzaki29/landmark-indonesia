import { useMemo, useRef } from 'react'
import { CanvasTexture, DoubleSide, ExtrudeGeometry, type Group, MathUtils, Shape, ShapeGeometry, SRGBColorSpace } from 'three'
import type { Locale } from '../i18n'
import type { Progress } from './game'
import { bendLeaf, leafGeometries } from './leaf'
import { MUSEUM_IDS } from './museums'
import { drawCover, drawSide } from './pages'
import { useMotion } from './useMotion'
import { BOOK } from './views'

const { width: W, height: H } = BOOK
const LEAVES = 4
const BOARD = 0.045
const SHEET = 0.012
/** Height of the paper when the passport lies open. */
export const PAGE_TOP = BOARD + LEAVES * SHEET
/** Height of the front board while the passport is closed. */
const CLOSED = PAGE_TOP + 0.002

const spreadOf = (side: number) => Math.floor(side / 2)

function asTexture(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** What a side shows, as text: the picture is only drawn again when this changes. */
function contentOf(side: number, { name, stamps, notes }: Progress, locale: Locale) {
  if (side === 1) return JSON.stringify([locale, name, stamps])
  if (side === 8) return JSON.stringify([locale, name, Object.keys(stamps).length])
  const shown = side >= 2 && side < 8 ? MUSEUM_IDS.slice((side - 2) * 2, (side - 2) * 2 + 2) : []
  return JSON.stringify([locale, shown.map((id) => [stamps[id], notes[id]])])
}

/** Pictures of the sides. Kept outside React because they belong to the canvas, not to a render. */
class SidePictures {
  private readonly known = new Map<number, { content: string; texture: CanvasTexture }>()

  take(side: number, progress: Progress, locale: Locale) {
    const content = contentOf(side, progress, locale)
    const last = this.known.get(side)
    if (last?.content === content) return last.texture
    last?.texture.dispose()
    const texture = asTexture(drawSide(side, progress, locale))
    this.known.set(side, { content, texture })
    return texture
  }
}

function roundedShape(wide: number, high: number, radius: number) {
  const shape = new Shape()
  shape.moveTo(0, -high / 2)
  shape.lineTo(wide - radius, -high / 2)
  shape.quadraticCurveTo(wide, -high / 2, wide, -high / 2 + radius)
  shape.lineTo(wide, high / 2 - radius)
  shape.quadraticCurveTo(wide, high / 2, wide - radius, high / 2)
  shape.lineTo(0, high / 2)
  return shape
}

function boardGeometry() {
  const geometry = new ExtrudeGeometry(roundedShape(W + 0.05, H + 0.1, 0.13), { depth: BOARD - 0.012, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 6 })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, 0.006, 0)
  return geometry
}

function panelGeometry() {
  const [wide, high] = [W + 0.05, H + 0.1]
  const geometry = new ShapeGeometry(roundedShape(wide, high, 0.13), 6)
  const [position, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')]
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, position.getX(index) / wide, position.getY(index) / high + 0.5)
  geometry.rotateX(-Math.PI / 2)
  return geometry
}

function Leaf({ index, turned, front, back, reduced }: { index: number; turned: number; front: CanvasTexture | null; back: CanvasTexture | null; reduced: boolean }) {
  const geometry = useMemo(() => leafGeometries(), [])
  const state = useRef({ angle: -1, open: 0 })

  useMotion((delta) => {
    const now = state.current
    const goal = { angle: turned > index ? Math.PI : 0, open: turned > 0 ? 1 : 0 }
    if (now.angle === goal.angle && now.open === goal.open) return false
    const step = reduced || now.angle < 0 ? 1000 : delta
    // Sheets that turn together follow each other instead of moving as one block.
    const pace = 5.4 - Math.abs(turned - index) * 0.35
    now.angle = MathUtils.damp(Math.max(0, now.angle), goal.angle, pace, step)
    now.open = MathUtils.damp(now.open, goal.open, 6, step)
    if (Math.abs(now.angle - goal.angle) < 0.004 && Math.abs(now.open - goal.open) < 0.01) Object.assign(now, goal)
    const share = now.angle / Math.PI
    const base = BOARD + MathUtils.lerp((LEAVES - index + 1) * SHEET, index * SHEET, share)
    bendLeaf(geometry, now.angle, base, now.open)
    return true
  })

  return (
    <>
      <mesh geometry={geometry.front} castShadow receiveShadow>
        <meshStandardMaterial key={front ? 'picture' : 'plain'} map={front} color={front ? '#ffffff' : '#dfe9e8'} roughness={0.92} shadowSide={DoubleSide} />
      </mesh>
      <mesh geometry={geometry.back} receiveShadow>
        <meshStandardMaterial key={back ? 'picture' : 'plain'} map={back} color={back ? '#ffffff' : '#dfe9e8'} roughness={0.92} />
      </mesh>
    </>
  )
}

export function PassportBook({ open, side, progress, locale, reduced }: { open: boolean; side: number; progress: Progress; locale: Locale; reduced: boolean }) {
  const pictures = useMemo(() => new SidePictures(), [])
  const board = useMemo(() => boardGeometry(), [])
  const panel = useMemo(() => panelGeometry(), [])
  const cover = useMemo(() => {
    const { color, foil } = drawCover(locale)
    return { color: asTexture(color), foil: new CanvasTexture(foil) }
  }, [locale])
  const front = useRef<Group>(null)
  const angle = useRef(0)
  const spread = spreadOf(side)
  const turned = open ? spread + 1 : 0
  const picture = (index: number) => Math.abs(spreadOf(index) - spread) <= 1 ? pictures.take(index, progress, locale) : null

  useMotion((delta) => {
    const goal = open ? Math.PI : 0
    if (!front.current || angle.current === goal) return false
    angle.current = MathUtils.damp(angle.current, goal, 4.6, reduced ? 1000 : delta)
    if (Math.abs(angle.current - goal) < 0.004) angle.current = goal
    front.current.rotation.z = angle.current
    front.current.position.y = MathUtils.lerp(CLOSED, BOARD, angle.current / Math.PI)
    return true
  })

  return (
    <group position={[BOOK.x, 0, BOOK.z]}>
      <mesh geometry={board} castShadow receiveShadow>
        <meshStandardMaterial color="#1c4636" roughness={0.72} />
      </mesh>
      <mesh position={[W / 2, BOARD + 0.002, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[W, H]} />
        <meshStandardMaterial map={picture(9)} key={picture(9) ? 'picture' : 'plain'} roughness={0.92} />
      </mesh>
      {Array.from({ length: LEAVES }, (_, leaf) => (
        <Leaf key={leaf} index={leaf + 1} turned={turned} front={picture(leaf * 2 + 1)} back={picture(leaf * 2 + 2)} reduced={reduced} />
      ))}
      <group ref={front} position-y={CLOSED}>
        <mesh geometry={board} castShadow receiveShadow>
          <meshStandardMaterial color="#1c4636" roughness={0.72} />
        </mesh>
        <mesh geometry={panel} position-y={BOARD + 0.002} receiveShadow>
          <meshStandardMaterial map={cover.color} metalnessMap={cover.foil} metalness={0.85} roughness={0.5} />
        </mesh>
        <mesh position={[W / 2, -0.002, 0]} rotation={[Math.PI / 2, 0, Math.PI]} receiveShadow>
          <planeGeometry args={[W, H]} />
          <meshStandardMaterial map={picture(0)} key={picture(0) ? 'picture' : 'plain'} roughness={0.92} />
        </mesh>
      </group>
    </group>
  )
}
