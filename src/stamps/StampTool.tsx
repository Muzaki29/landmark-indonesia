import { useMemo, useRef } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { CanvasTexture, type Group, MathUtils, Plane, SplineCurve, SRGBColorSpace, Vector2, Vector3 } from 'three'
import { blankCanvas, stampSheet } from './artwork'
import type { MuseumId } from './museums'
import { fieldOf, PAGE, placeOf } from './pages'
import { PAGE_TOP } from './PassportBook'
import type { StampControl } from './stampControl'
import { useMotion } from './useMotion'
import { BOOK, STAMP_REST } from './views'

const SCALE = BOOK.width / PAGE.width
const PAPER = new Plane(new Vector3(0, 1, 0), -PAGE_TOP)
/** Side of the printed square. */
const PRINT = PAGE.stamp * SCALE

const HANDLE = new SplineCurve([[0.4, 0], [0.4, 0.05], [0.3, 0.1], [0.15, 0.2], [0.115, 0.42], [0.14, 0.58], [0.27, 0.72], [0.35, 0.88], [0.345, 1.02], [0.25, 1.15], [0.1, 1.215], [0.001, 1.225]].map(([x, y]) => new Vector2(x, y))).getPoints(66)
const RING = [[0.44, 0], [0.44, 0.06], [0.4, 0.08], [0.3, 0.08]].map(([x, y]) => new Vector2(x, y))

function labelTexture(id: MuseumId | null) {
  const canvas = blankCanvas(512)
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#efe9da'
  pen.fillRect(0, 0, 512, 512)
  if (id) pen.drawImage(stampSheet(id), 16, 16, 480, 480)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Page pixels to the scene, for the page that holds a museum. */
function pageSpot(id: MuseumId, x: number, y: number) {
  const field = fieldOf(id)
  const left = placeOf(id).side % 2 ? BOOK.x : BOOK.x - BOOK.width
  return [left + (field.x + x) * SCALE, BOOK.z - BOOK.height / 2 + (field.y + y) * SCALE] as const
}

export function StampTool({ id, control, reduced }: { id: MuseumId | null; control: StampControl; reduced: boolean }) {
  const tool = useRef<Group>(null)
  const guide = useRef<Group>(null)
  const label = useMemo(() => labelTexture(id), [id])

  useMotion((delta) => {
    const group = tool.current
    if (!group) return false
    const step = reduced ? 1000 : delta
    const resting = control.mode === 'rest' || !id
    const [x, z] = resting ? [STAMP_REST[0], STAMP_REST[2]] : pageSpot(id, control.x, control.y)
    const y = resting ? 0 : control.mode === 'down' ? PAGE_TOP - 0.012 : PAGE_TOP + 0.62
    const turn = resting ? -0.32 : -control.turn * Math.PI / 180
    if (guide.current) {
      guide.current.visible = control.mode === 'aim' && Boolean(id)
      guide.current.position.set(x, PAGE_TOP + 0.012, z)
      guide.current.rotation.y = turn
    }
    const { position, rotation } = group
    const far = Math.hypot(x - position.x, z - position.z)
    if (far < 0.002 && Math.abs(position.y - y) < 0.002 && Math.abs(rotation.y - turn) < 0.002) return false
    // On its way across the table the stamp is lifted over the passport.
    position.y = MathUtils.damp(position.y, far > 0.5 ? Math.max(y, 0.95) : y, control.mode === 'down' ? 30 : 11, step)
    position.x = MathUtils.damp(position.x, x, resting ? 5 : 15, step)
    position.z = MathUtils.damp(position.z, z, resting ? 5 : 15, step)
    rotation.y = MathUtils.damp(rotation.y, turn, 9, step)
    rotation.z = MathUtils.damp(rotation.z, MathUtils.clamp((position.x - x) * 0.32, -0.3, 0.3), 12, step)
    rotation.x = MathUtils.damp(rotation.x, MathUtils.clamp((z - position.z) * 0.32, -0.3, 0.3), 12, step)
    return true
  })

  return (
    <>
    {/* The stamp hides its own field, so a thin frame shows where the print will land. */}
    <group ref={guide} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
        <ringGeometry args={[PRINT * Math.SQRT1_2 - 0.014, PRINT * Math.SQRT1_2, 4]} />
        <meshBasicMaterial color="#1c4636" transparent opacity={0.75} depthWrite={false} />
      </mesh>
    </group>
    <group ref={tool} position={STAMP_REST as [number, number, number]} rotation-y={-0.32}>
      <mesh position-y={0.025} castShadow>
        <boxGeometry args={[1.04, 0.05, 1.04]} />
        <meshStandardMaterial color="#6f2a24" roughness={0.9} />
      </mesh>
      <RoundedBox args={[1.12, 0.3, 1.12]} radius={0.05} smoothness={3} position-y={0.2} castShadow receiveShadow>
        <meshStandardMaterial color="#1a1d1c" roughness={0.42} />
      </RoundedBox>
      <mesh position-y={0.352} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={label} roughness={0.7} />
      </mesh>
      <mesh position-y={0.35} castShadow receiveShadow>
        <latheGeometry args={[RING, 40]} />
        <meshStandardMaterial color="#c79a4a" metalness={0.85} roughness={0.32} />
      </mesh>
      <mesh position-y={0.42} castShadow receiveShadow>
        <latheGeometry args={[HANDLE, 56]} />
        <meshStandardMaterial color="#a92a26" roughness={0.24} metalness={0.05} />
      </mesh>
    </group>
    </>
  )
}

/** Catches the pointer over the half page that waits for its stamp. A mouse aims by hovering, a finger by dragging. */
export function StampField({ id, control, onPress, onRelease }: { id: MuseumId; control: StampControl; onPress: () => void; onRelease: () => void }) {
  const { side, slot } = placeOf(id)
  const page = BOOK.x + (side % 2 ? 0.5 : -0.5) * BOOK.width
  const row = BOOK.z + (slot ? 0.5 : -0.5) * BOOK.height / 2

  function aim(event: ThreeEvent<PointerEvent>) {
    if (event.pointerType !== 'mouse' && !event.buttons) return
    // Not `event.point`: that stays where the finger landed once it leaves this field.
    const spot = event.ray.intersectPlane(PAPER, new Vector3())
    if (!spot) return
    const [x, z] = pageSpot(id, 0, 0)
    control.moveTo((spot.x - x) / SCALE, (spot.z - z) / SCALE)
  }

  return (
    <mesh
      position={[page, PAGE_TOP + 0.02, row]}
      rotation-x={-Math.PI / 2}
      onPointerMove={aim}
      onPointerDown={(event) => {
        aim(event)
        ;(event.target as Element).setPointerCapture(event.pointerId)
        if (event.pointerType === 'mouse' && event.button === 0) onPress()
      }}
      onPointerUp={(event) => { if (event.pointerType === 'mouse') onRelease() }}
      onPointerCancel={onRelease}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse' && control.mode === 'aim') control.moveTo(0, 0) }}
    >
      <planeGeometry args={[BOOK.width, BOOK.height / 2]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}
