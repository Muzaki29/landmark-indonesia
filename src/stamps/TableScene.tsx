import { useEffect, useMemo, useRef } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl, Environment, Lightformer } from '@react-three/drei'
import { Box3, MathUtils, Object3D, Spherical, Vector3 } from 'three'
import type { Locale } from '../i18n'
import { AREA, areaAround, siteOf, type Progress } from './game'
import type { Point } from './kit'
import { MapMarks } from './MapMarks'
import type { MuseumId } from './museums'
import { placeOf } from './pages'
import { ParkMiniature } from './ParkMiniature'
import { PassportBook } from './PassportBook'
import type { StampControl } from './stampControl'
import { StampField, StampTool } from './StampTool'
import { FIRST_FRAME, LONGEST_FRAME } from './useMotion'
import { areaView, bookView, buildingView, coverView, FOV, PARK_AT, parkView, stampView, toPark, toScene, type Screen, type View } from './views'
import { woodTexture } from './woodTexture'

export type Phase = 'cover' | 'hunt' | 'found' | 'stamp' | 'book'
export interface CameraCommand { id: number; type: 'in' | 'out' | 'fit' }

const { ACTION } = CameraControlsImpl
const NIGHT = '#101c17'
/** The middle of the view may not leave the model. */
const MODEL_AREA = new Box3(new Vector3(-11.5, 0, -5.6), new Vector3(11.5, 0.8, 4.4))

class SteadyControls extends CameraControlsImpl {
  private moving = false
  private readonly goal = new Vector3()
  private readonly orbit = new Spherical()

  /** Counts the first frame after a pause as a short one, like `useMotion`. */
  update(delta: number) {
    this.moving = super.update(this.moving ? Math.min(delta, LONGEST_FRAME) : FIRST_FRAME)
    this.getTarget(this.goal)
    this.getSpherical(this.orbit)
    return this.moving
  }

  /** A finger that lands during a movement stops it halfway, which can leave the model out of sight. This lets it finish. */
  carryOn() {
    void this.setTarget(this.goal.x, this.goal.y, this.goal.z, true)
    void this.rotateTo(this.orbit.theta, this.orbit.phi, true)
    void this.dollyTo(this.orbit.radius, true)
  }
}

function viewOf(phase: Phase, screen: Screen, side: number, subject: MuseumId | null): View {
  if (phase === 'cover') return coverView(screen)
  if (phase === 'book') return bookView(screen, side)
  if (!subject) return parkView(screen)
  if (phase === 'hunt') return areaView(screen, toScene(...areaAround(subject)), AREA / 100 * 1.5)
  if (phase === 'stamp') return stampView(screen, side, placeOf(subject).slot)
  const { at: [east, north], reach } = siteOf(subject)
  return buildingView(screen, east, north, reach)
}

interface TableSceneProps {
  phase: Phase
  active: MuseumId | null
  side: number
  progress: Progress
  locale: Locale
  area: boolean
  tapped: Point | null
  reduced: boolean
  waiting: boolean
  control: StampControl
  command: CameraCommand | null
  onTap: (at: Point, reach: number) => void
  onPress: () => void
  onRelease: () => void
  onReady: () => void
}

export function TableScene({ phase, active, side, progress, locale, area, tapped, reduced, waiting, control, command, onTap, onPress, onRelease, onReady }: TableSceneProps) {
  const wood = useMemo(() => woodTexture(), [])
  const middle = useMemo(() => new Object3D(), [])
  const controls = useRef<SteadyControls>(null)
  const placed = useRef(false)
  const invalidate = useThree((state) => state.invalidate)
  const { width, height } = useThree((state) => state.size)
  // While hunting, another clue must not move the camera the player has just placed; the hint may.
  const subject = phase === 'hunt' && !area ? null : active
  const page = phase === 'stamp' || phase === 'book' ? side : 0
  const view = useMemo(() => viewOf(phase, { width, height }, page, subject), [height, page, phase, subject, width])
  const onMap = phase === 'hunt' || phase === 'found'

  useEffect(() => {
    const camera = controls.current
    if (!camera) return
    camera.smoothTime = 0.62
    // Without an argument the boundary is lifted: the passport lies outside the model.
    camera.setBoundary(onMap ? MODEL_AREA : undefined)
    void camera.setLookAt(...view.from, ...view.to, placed.current && !reduced)
    placed.current = true
    invalidate()
  }, [invalidate, onMap, reduced, view])

  useEffect(() => {
    const camera = controls.current
    if (!camera || !command) return
    if (command.type === 'fit') void camera.setLookAt(...view.from, ...view.to, !reduced)
    // From where the last step will end, so quick taps add up.
    else void camera.dollyTo(camera.getSpherical(new Spherical()).radius * (command.type === 'in' ? 0.68 : 1.45), !reduced)
    invalidate()
  // Only a new command moves the camera; a new view has its own effect.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command])

  useEffect(() => {
    control.onChange(invalidate)
    onReady()
  }, [control, invalidate, onReady])

  function tap(event: ThreeEvent<MouseEvent>) {
    if (event.delta > 6 || phase !== 'hunt') return
    event.stopPropagation()
    const metresPerPixel = event.distance * 2 * Math.tan(FOV / 2 * MathUtils.DEG2RAD) / height * 100
    onTap(toPark(event.point.x, event.point.z), MathUtils.clamp(metresPerPixel * 14, 10, 40))
  }

  return (
    <>
      <color attach="background" args={[NIGHT]} />
      <fog attach="fog" args={[NIGHT, 46, 90]} />
      <hemisphereLight args={['#f7e7ca', '#17271f', 1.15]} />
      <primitive object={middle} position={[0, 0, 2.2]} />
      <directionalLight
        color="#ffd79b"
        intensity={3.9}
        position={[-13, 17, 8]}
        target={middle}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-near={2}
        shadow-camera-far={46}
        shadow-camera-left={-13.5}
        shadow-camera-right={13.5}
        shadow-camera-top={11.5}
        shadow-camera-bottom={-11.5}
        shadow-bias={-0.0004}
        // The low curve of a page needs more distance from its own shadow than the small houses do.
        shadow-normalBias={phase === 'stamp' || phase === 'book' ? 0.03 : 0.012}
      />
      <directionalLight color="#a7c1b7" intensity={0.5} position={[10, 9, -11]} />
      <Environment resolution={64}>
        <Lightformer form="rect" intensity={2.1} color="#ffddb0" position={[-9, 11, 7]} scale={[9, 8, 1]} />
        <Lightformer form="ring" intensity={0.7} color="#b4cdc4" position={[9, 6, -9]} scale={5} />
      </Environment>

      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial map={wood} roughness={0.62} metalness={0.04} />
      </mesh>

      <group position={PARK_AT as [number, number, number]}>
        <ParkMiniature onTap={tap} />
      </group>
      <MapMarks progress={progress} area={area && phase === 'hunt' ? active : null} tapped={phase === 'hunt' ? tapped : null} />

      <PassportBook open={phase !== 'cover'} side={side} progress={progress} locale={locale} reduced={reduced} />
      <StampTool id={phase === 'stamp' ? active : null} control={control} reduced={reduced} />
      {waiting && active && <StampField id={active} control={control} onPress={onPress} onRelease={onRelease} />}

      <CameraControls
        ref={controls}
        impl={SteadyControls}
        makeDefault
        enabled={onMap}
        dollyToCursor
        minDistance={3}
        maxDistance={48}
        minPolarAngle={0.12}
        maxPolarAngle={1.2}
        mouseButtons-left={ACTION.SCREEN_PAN}
        mouseButtons-right={ACTION.ROTATE}
        touches-one={ACTION.TOUCH_SCREEN_PAN}
        touches-two={ACTION.TOUCH_DOLLY_ROTATE}
        onControlStart={() => controls.current?.carryOn()}
        onControl={() => { if (controls.current) controls.current.smoothTime = 0.2 }}
      />
    </>
  )
}
