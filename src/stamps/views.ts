import { Box2, MathUtils, PerspectiveCamera, Vector2, Vector3 } from 'three'

export type Vector = readonly [x: number, y: number, z: number]
export interface View { from: Vector; to: Vector }
export interface Screen { width: number; height: number }
/** Pixels along each side of the screen that are taken by the header, the card or the toolbar. */
export interface Margins { top: number; right: number; bottom: number; left: number }

/** Vertical field of view of the camera, in degrees. */
export const FOV = 32

/** Where the model stands on the table, and where the passport lies in front of it. */
export const PARK_AT: Vector = [-1.335, 0.44, -0.6]
/** The spine of the passport; its right-hand page lies between x = 0 and `width`. */
export const BOOK = { x: 0, z: 8.4, width: 2.5, height: 3.5 }
export const STAMP_REST: Vector = [3.25, 0, 7.7]

/** Park metres (east, north) to a place in the scene. */
export function toScene(east: number, north: number, height = 0): Vector {
  return [PARK_AT[0] + east / 100, PARK_AT[1] + height / 100, PARK_AT[2] - north / 100]
}

/** Scene position back to park metres. */
export function toPark(x: number, z: number): readonly [east: number, north: number] {
  return [(x - PARK_AT[0]) * 100, (PARK_AT[2] - z) * 100]
}

/** Where a place in the scene appears on the screen, in pixels. */
export function toScreen([x, y, z]: Vector, { from, to }: View, { width, height }: Screen) {
  const camera = new PerspectiveCamera(FOV, width / height)
  camera.position.set(...from)
  camera.lookAt(...to)
  camera.updateMatrixWorld()
  const spot = new Vector3(x, y, z).project(camera)
  return new Vector2((spot.x + 1) / 2 * width, (1 - spot.y) / 2 * height)
}

/** Looks from one side at some points and shows them as large as the free part of the screen allows. */
export function fit(points: readonly Vector[], elevation: number, heading: number, screen: Screen, margins: Margins): View {
  const [rise, turn] = [MathUtils.degToRad(elevation), MathUtils.degToRad(heading)]
  const away = new Vector3(Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise))
  const right = new Vector3(Math.cos(turn), 0, -Math.sin(turn))
  const nearer = new Vector3(Math.sin(turn), 0, Math.cos(turn))
  const free = new Box2(new Vector2(margins.left, margins.top), new Vector2(screen.width - margins.right, screen.height - margins.bottom))
  const [room, middle] = [free.getSize(new Vector2()), free.getCenter(new Vector2())]
  const target = points.reduce((sum, point) => sum.add(new Vector3(...point)), new Vector3()).divideScalar(points.length)
  let distance = 20
  const view = (): View => ({ from: target.clone().addScaledVector(away, distance).toArray(), to: target.toArray() })
  // Perspective makes near points larger, so size and place are corrected a few times.
  for (let round = 0; round < 10; round += 1) {
    const now = view()
    const seen = new Box2().setFromPoints(points.map((point) => toScreen(point, now, screen)))
    const [size, off] = [seen.getSize(new Vector2()), seen.getCenter(new Vector2()).sub(middle)]
    distance *= Math.max(size.x / room.x, size.y / room.y)
    const perPixel = 2 * distance * Math.tan(MathUtils.degToRad(FOV / 2)) / screen.height
    target.addScaledVector(right, off.x * perPixel).addScaledVector(nearer, off.y * perPixel / Math.sin(rise))
  }
  return view()
}

/** A tall screen has the card below the picture, a wide one has it on the left. */
export const isTall = ({ width, height }: Screen) => height >= width

const header = ({ height }: Screen) => Math.min(96, height * 0.17)
const above = (screen: Screen, card: number): Margins => ({ top: header(screen), right: 14, bottom: Math.min(card, screen.height * 0.5), left: 14 })
const beside = (screen: Screen): Margins => ({
  top: header(screen),
  right: screen.width * 0.04,
  bottom: Math.min(96, screen.height * 0.12),
  // A narrow window that is also low, such as a phone with its keyboard open, still needs room for the picture.
  left: Math.min(MathUtils.clamp(screen.width * 0.36, 272, 416) + MathUtils.clamp(screen.width * 0.047, 45, 84) + screen.width * 0.035, screen.width * 0.6),
})

const circle = ([x, y, z]: Vector, radius: number, height = 0): Vector[] => Array.from({ length: 12 }, (_, step) => {
  const angle = step / 6 * Math.PI
  return [x + Math.cos(angle) * radius, y + (step % 2 ? height : 0), z + Math.sin(angle) * radius]
})

const PARK_CORNERS: Vector[] = [[-10.9, 0, -4.9], [10.9, 0, -4.9], [10.9, 0, 4.4], [-10.9, 0, 4.4]]

/** The whole park. A tall screen looks along it from the west, so the park runs up the screen. */
export function parkView(screen: Screen): View {
  if (isTall(screen)) return fit(PARK_CORNERS, 50, -90, screen, { ...above(screen, screen.height * 0.3), right: 4, left: 4 })
  // On a phone held sideways the card is as high as the screen.
  if (screen.height < 520) return fit(PARK_CORNERS, 50, 0, screen, { ...beside(screen), right: 16 })
  return fit(PARK_CORNERS, 50, 0, screen, { top: header(screen), right: 22, bottom: screen.height * 0.3, left: 22 })
}

/** A part of the park around one place, from the same side as the whole park. */
export function areaView(screen: Screen, at: Vector, radius: number): View {
  if (isTall(screen)) return fit(circle(at, radius), 52, -90, screen, above(screen, 290))
  return fit(circle(at, radius), 50, 0, screen, beside(screen))
}

/** Close to one building; `reach` is its size in metres. */
export function buildingView(screen: Screen, east: number, north: number, reach: number): View {
  const points = circle(toScene(east, north), Math.max(0.42, reach / 100 * 1.15), 0.5)
  return isTall(screen) ? fit(points, 34, -58, screen, above(screen, 400)) : fit(points, 34, -24, screen, beside(screen))
}

/** The closed passport in front, the model behind it. */
export function coverView(screen: Screen): View {
  const { x, z, width, height } = BOOK
  const corners = [-1, 1].flatMap((side) => [[x, 0.1, z + side * height / 2], [x + width, 0.1, z + side * height / 2]] as const)
  // The text above ends at about 300 px. The lowest phones do without the summary, see stamps.css.
  const text = screen.height > 600 ? 305 : 0
  if (isTall(screen)) return fit(corners, 38, -8, screen, { top: Math.max(screen.height * 0.42, text), right: 30, bottom: Math.min(210, screen.height * 0.27), left: 30 })
  const stamp: Vector[] = [[STAMP_REST[0] + 0.6, 0, STAMP_REST[2] + 0.6], [STAMP_REST[0] + 0.5, 1.7, STAMP_REST[2] - 0.5]]
  return fit([...corners, ...stamp], 33, 8, screen, { ...beside(screen), top: screen.height * 0.36, bottom: screen.height * 0.07 })
}

const pageCorners = (side: number, from = -0.5, to = 0.5): Vector[] => {
  const left = BOOK.x + (side % 2 ? 0 : -BOOK.width)
  return [from, to].flatMap((row) => [[left, 0.09, BOOK.z + row * BOOK.height], [left + BOOK.width, 0.09, BOOK.z + row * BOOK.height]] as Vector[])
}

/** One page on a tall screen, both pages beside the card on a wide one. */
export function bookView(screen: Screen, side: number): View {
  if (isTall(screen)) return fit(pageCorners(side), 68, 0, screen, above(screen, 400))
  return fit([...pageCorners(0), ...pageCorners(1)], 66, 0, screen, beside(screen))
}

/** Close to the half page where the stamp goes, with room for the stamp above it. */
export function stampView(screen: Screen, side: number, slot: 0 | 1): View {
  const half = slot ? pageCorners(side, -0.03, 0.5) : pageCorners(side, -0.5, 0.03)
  const middle = BOOK.x + (side % 2 ? 0.5 : -0.5) * BOOK.width
  const points: Vector[] = [...half, [middle, 1.9, BOOK.z + (slot ? 0.25 : -0.25) * BOOK.height]]
  return isTall(screen) ? fit(points, 64, 0, screen, above(screen, 320)) : fit(points, 56, 0, screen, beside(screen))
}
