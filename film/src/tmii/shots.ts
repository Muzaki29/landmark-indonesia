import { CASTLE, inCastle } from './castle'
import type { Exposure } from './exposure'
import type { Day } from './firmament'
import { TUGU, TUGU_WATER } from './tugu'

/** A camera on the map: metres east and north of the film origin and above the lake. Looking straight down, north is up. */
export interface Place { x: number; north: number; up: number; yaw: number; pitch: number; fov: number }

export interface View {
  day?: Partial<Day>
  /** time of day, when it differs from that of the scene */
  clock?: string
  /** changes to what the automatic camera chooses */
  exposure?: Partial<Exposure>
  /** stops brighter or darker than the automatic camera would take it */
  ev?: number
  /** square on the map whose lamps throw light on things: centre and size in metres */
  lit?: [x: number, north: number, span: number]
  /** height of the water that mirrors, when it is not the lake */
  mirror?: number
  /** camera path in seconds from the start of the shot */
  path: (Place & { t: number })[]
  hand?: number
  far?: number
  /** the camera stands on the viewing tower, so the tower itself is left out */
  onTower?: boolean
  /** the camera rides in this cabin of the cable car: x, north and up are then metres ahead of, left of and above its grip */
  ride?: number
  /** seconds added to the clock of everything that moves, so that a cabin passes at the right moment */
  shift?: number
  /** radius of the lens opening and distance of sharp focus, both in metres */
  lens?: [open: number, focus: number]
}

/** The spot and direction from which the reference photo was taken, worked out from the map. */
export const PHOTO: Place = { x: -127.2, north: 85.8, up: 19.4, yaw: -3.35, pitch: -1.6, fov: 17.49 }

const ease = (u: number) => { const t = Math.min(1, Math.max(0, u)); return t * t * t * (t * (t * 6 - 15) + 10) }

/** Spot in front of the castle: metres behind the door plane, to the right of the door and above the square. */
const front = (d: number, z: number, up: number) => { const [x, north] = inCastle(d, z); return { x, north, up: CASTLE.ground + up } }

/** Rises from a point on the map into the sky: slowly at first, then every second the view grows by the same share. */
function rise(from: Place, to: Place, stop: number, end: number): View['path'] {
  return Array.from({ length: 31 }, (_, i) => {
    const t = i / 30 * end, u = ease(t / stop * 0.86 + 0.14 * Math.min(1, t / stop)) * 0.97 + 0.03 * t / end, up = Math.exp(Math.log(from.up) + (Math.log(to.up) - Math.log(from.up)) * u), k = (up - from.up) / (to.up - from.up)
    return { t, x: from.x + (to.x - from.x) * k, north: from.north + (to.north - from.north) * k, up, yaw: from.yaw + (to.yaw - from.yaw) * k, pitch: from.pitch + (to.pitch - from.pitch) * k, fov: from.fov + (to.fov - from.fov) * k }
  })
}

/** Falls from the sky to a point on the map, at a speed that feels even: every second the view shrinks by the same share. */
function dive(from: Place, to: Place, start: number, stop: number, end: number): View['path'] {
  return Array.from({ length: 31 }, (_, i) => {
    const t = i / 30 * end, u = ease((t - start) / (stop - start)) * 0.97 + 0.03 * t / end, up = Math.exp(Math.log(from.up) + (Math.log(to.up) - Math.log(from.up)) * u), k = (from.up - up) / (from.up - to.up)
    return { t, x: from.x + (to.x - from.x) * k, north: from.north + (to.north - from.north) * k, up, yaw: from.yaw + (to.yaw - from.yaw) * k, pitch: from.pitch + (to.pitch - from.pitch) * k, fov: from.fov + (to.fov - from.fov) * k }
  })
}

/** Evening of the film's day: the moon, 92 percent lit, stands in the east-southeast; the glow of the city hangs above the horizon. */
const NIGHT: Partial<Day> = { sunAz: 115, sunEl: 50, power: 0.02, direct: 1, clouds: 0, veil: 0, torn: 1, town: [0.0052, 0.0037, 0.0036], lamps: 1 }

export const VIEWS: Record<string, View> = {
  peta: {
    day: { clouds: 0, near: 0.3, air: { haze: 0.12, hazeHeight: 1200, forward: 0.72 } },
    path: dive({ x: 172, north: 92, up: 930, yaw: 90, pitch: -90, fov: 56 }, { x: 140, north: 169.6, up: 37, yaw: 90, pitch: -90, fov: 56 }, 0.9, 5.2, 6),
    far: 1000, shift: 0.1,
  },
  pulau: {
    day: { clouds: 0.3, torn: 1 },
    path: [
      { t: 0, x: -34.6, north: 158.2, up: 2.9, yaw: -56, pitch: -17, fov: 62 },
      { t: 1.6, x: -29.2, north: 152.5, up: 1.5, yaw: -51, pitch: -10, fov: 62 },
      { t: 3.6, x: -21.6, north: 146.1, up: 0.95, yaw: -49, pitch: -6, fov: 62 },
      { t: 6, x: -11.8, north: 138.6, up: 0.9, yaw: -47, pitch: -4, fov: 62 },
    ],
    hand: 0.02, far: 600,
  },
  // West Sumatra: into the courtyard, between the long house and the rice barn.
  anjungan: {
    day: { clouds: 0.05, veil: 0.8, torn: 1, drift: [2500, -5200], ground: [0.16, 0.155, 0.145], air: { haze: 0.34, hazeHeight: 1200, forward: 0.72 } }, clock: '15.30',
    path: [
      { t: 0, x: -95.3, north: 228.2, up: 4.75, yaw: -1.6, pitch: 9.5, fov: 72 },
      { t: 3, x: -93.7, north: 228.8, up: 5.1, yaw: 0.2, pitch: 11.5, fov: 72 },
    ],
    hand: 0.02, far: 400,
  },
  // North Sumatra: two Batak houses tower over the visitors on the square.
  'anjungan-2': {
    day: { clouds: 0.1, veil: 0.9, torn: 1, drift: [9000, 2500], ground: [0.2, 0.185, 0.16] }, clock: '15.10',
    path: [
      { t: 0, x: 35.2, north: 226.4, up: 5.35, yaw: 71.5, pitch: 14, fov: 67 },
      { t: 3, x: 35.9, north: 228.4, up: 5.45, yaw: 72, pitch: 17, fov: 67 },
    ],
    hand: 0.02, far: 400,
  },
  // Bali: up the stairs to the split gate, with the temple gate behind it.
  'anjungan-3': {
    day: { clouds: 0, veil: 1, torn: 1, drift: [9000, 2500], ground: [0.15, 0.135, 0.1] }, clock: '14.42', ev: 0.22, exposure: { warm: 1.09, cool: 1.16 },
    path: [
      { t: 0, x: 250.02, north: -124.9, up: 6.12, yaw: 90, pitch: 16.5, fov: 72 },
      { t: 3, x: 249.92, north: -123.5, up: 6.45, yaw: 90, pitch: 15.5, fov: 72 },
    ],
    hand: 0.02, far: 400,
  },
  // Tugu Api just after sunset, from the side of the great hall, looking west over the pool.
  tugu: {
    day: { clouds: 0, veil: 0.9, torn: 1, drift: [4000, 7000], lamps: 0.012 }, ev: -1.6, exposure: { warm: 0.7, cool: 0.93 }, mirror: TUGU_WATER, lit: [TUGU.x, TUGU.north, 260],
    path: [
      { t: 0, x: -533.5, north: 21.5, up: 5.2, yaw: 164, pitch: 15, fov: 72 },
      { t: 6, x: -538.6, north: 23, up: 6.6, yaw: 164.4, pitch: 19, fov: 72 },
    ],
    hand: 0.02, far: 500,
  },
  // The fountain show, seen by the people on the walkway of the south shore.
  danau: {
    day: NIGHT, exposure: { stops: 3.6, warm: 0.95, cool: 1.1, contrast: 1.2, flare: 0.07 }, lit: [110, 60, 420], shift: 41,
    path: [
      { t: 0, x: 65.4, north: 3.6, up: 5.3, yaw: 52, pitch: 1, fov: 64 },
      { t: 6, x: 66.8, north: 6.4, up: 8.4, yaw: 52.5, pitch: -3.5, fov: 64 },
    ],
    hand: 0.02, far: 400,
  },
  // Straight up from the fountain until the lake is a map again; the title stands over it.
  naik: {
    day: { ...NIGHT, power: 0.07, near: 0.3, air: { haze: 0.12, hazeHeight: 1200, forward: 0.72 } }, exposure: { stops: 3.6, warm: 0.95, cool: 1.1, contrast: 1.2, flare: 0.07 }, lit: [172, 60, 1100], shift: 41,
    path: rise({ x: 131, north: 62.5, up: 34, yaw: 90, pitch: -90, fov: 56 }, { x: 172, north: 36, up: 930, yaw: 90, pitch: -90, fov: 56 }, 4.4, 7.5),
    far: 1000,
  },
  // From the plaza the entrance is just an arch; seen from the side it is a snail.
  keong: {
    day: { clouds: 0.3, torn: 1 }, exposure: { cool: 1.44, saturation: 0.95 },
    path: [
      { t: 0, x: -541.6, north: -227.2, up: 4.1, yaw: -0.2, pitch: 8, fov: 50 },
      { t: 1.2, x: -541.6, north: -225.6, up: 4.25, yaw: -1, pitch: 7.8, fov: 50.5 },
      { t: 3.6, x: -541.4, north: -205.5, up: 6.2, yaw: -12.8, pitch: 5.6, fov: 54.5 },
      { t: 6, x: -541, north: -181.5, up: 8.4, yaw: -28.4, pitch: 3.4, fov: 62 },
    ],
    hand: 0.02, far: 600,
  },
  menara: {
    day: { clouds: 0 },
    path: [
      { t: 0, x: -127.2, north: 88.6, up: 19.2, yaw: -4.4, pitch: -4.6, fov: 36 },
      { t: 6, x: -126.6, north: 83.4, up: 19.9, yaw: -2.8, pitch: -3.8, fov: 33 },
    ],
    hand: 0.012, far: 900, onTower: true,
  },
  gantung: {
    day: { clouds: 0.35, torn: 1 },
    ride: 14, shift: -1.8,
    path: [
      { t: 0, x: 0.1, north: 0.3, up: -1.9, yaw: 177, pitch: -14, fov: 62 },
      { t: 6, x: 0.13, north: 0.27, up: -1.92, yaw: 171, pitch: -12, fov: 62 },
    ],
    hand: 0.006, far: 900, lens: [0.003, 60],
  },
  istana: {
    day: { clouds: 0.3, torn: 1 }, exposure: { warm: 0.9, cool: 1.28 },
    // Across the square, then up along the axis of the castle to the gilded spire.
    path: [
      { t: 0, ...front(-38, -0.6, 1.62), yaw: 5.2, pitch: 15.5, fov: 62 },
      { t: 1.3, ...front(-37.3, -0.6, 1.75), yaw: 5.2, pitch: 15.3, fov: 62 },
      { t: 3.7, ...front(-29.5, -0.9, 15.6), yaw: 5.6, pitch: 7.5, fov: 60 },
      { t: 6, ...front(-21.5, -1.4, 30.4), yaw: 7, pitch: 3, fov: 56 },
    ],
    hand: 0.03, far: 500,
  },
}
