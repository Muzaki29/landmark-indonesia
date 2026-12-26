import * as THREE from 'three'
import type { CatId, Section, Ticket } from './seats'

/**
 * Stadion Utama Gelora Bung Karno in numbers. The outer edge of the roof (268 × 320 m)
 * and its opening (135 × 185 m) are the outlines in OpenStreetMap; heights follow
 * photographs and are approximate. Stage, pitch sections and stands follow the
 * promoter's seat map. Meshes are in stadium.ts and show.ts.
 */
export const BOWL = { x: 0.9, z: -2.4, ax: 133.8, az: 160 }

/** Point on the bowl: share of the way out (1 is the roof's edge), angle (0 east, a quarter turn south) and height. */
export const onBowl = (k: number, a: number, y: number): [number, number, number] => {
  // The opening is a little narrower than the outer edge, so the shape changes on the way in.
  const s = (1 - k) / 0.46, ax = BOWL.ax * k - 4.8 * s, az = BOWL.az * k + 1.6 * s
  return [BOWL.x + Math.cos(a) * ax, y, BOWL.z + Math.sin(a) * az]
}
/** Angle used by zones and doors (from the west, going south) to the angle above. */
export const turnOf = (degrees: number) => Math.PI * (1 - degrees / 180)
/** Where the stands change category, and their height: lower stand, walkway, upper stand. */
export const TIER = { lower: [0.545, 3.4, 0.7, 13.6], upper: [0.72, 16.4, 0.86, 27.5], platinum: 0.632, cat2: 0.779 } as const
/** Steps in each stand. With these numbers the categories change exactly between two rows. */
export const ROWS = { lower: 25, upper: 26 } as const
export const standHeight = (k: number) => {
  const [k0, y0, k1, y1] = k < 0.71 ? TIER.lower : TIER.upper
  return y0 + (k - k0) / (k1 - k0) * (y1 - y0)
}
/** One step of a stand, counted from the front: the middle of its floor. */
export const rowAt = (stand: 'lower' | 'upper', row: number) => {
  const [k0, y0, k1, y1] = TIER[stand], n = ROWS[stand]
  return { k: k0 + (row + 0.5) / n * (k1 - k0), y: y0 + row / n * (y1 - y0) }
}
/** Seats around one row, half a metre each; the painted seats in stadium.ts count the same way. */
export const rowSeats = (k: number) => Math.floor(Math.PI * (onBowl(k, 0, 0)[0] - BOWL.x + onBowl(k, Math.PI / 2, 0)[2] - BOWL.z) / 0.5)
/** First and last row of the categories in the stands. */
export const ROWS_OF: Record<Exclude<CatId, 'vip' | 'floor'>, ['lower' | 'upper', number, number]> = { tribune: ['lower', 0, 13], cat1: ['lower', 14, 24], cat2: ['upper', 0, 10], cat3: ['upper', 11, 25] }

// ---- pitch sections and stage, traced from the seat map -------------------------
export type P = [number, number]
/** Map drawing units (north, west) from the middle of the stage; one unit is 0.222 m. */
const DRAWN = 0.222
const flipW = (l: P[]): P[] => l.map(([n, w]) => [n, -w] as P).reverse(), flipN = (l: P[]): P[] => l.map(([n, w]) => [-n, w] as P).reverse()
const VIP_A: P[] = [[-165, 169], [167, 169], [167, 141], [126, 136], [77, 103], [-77, 103], [-124, 138], [-165, 141]]
const VIP_D: P[] = [[-237, 120], [-213, 120], [-205, 90], [-95, 12], [-95, -12], [-205, -90], [-213, -120], [-237, -120]]
const FLOOR_A: P[] = [[-202, 194], [-118, 220], [-31, 228], [33, 228], [122, 220], [203, 194], [203, 166], [173, 166], [173, 176], [-172, 176], [-172, 166], [-202, 166]]
const FLOOR_D: P[] = [[-330, 100], [-286, 145], [-247, 145], [-243, 125], [-243, -125], [-247, -145], [-286, -145], [-330, -100]]
const DRAWINGS: Record<'vip' | 'floor', Record<Section, P[]>> = {
  vip: { A: VIP_A, B: flipN(VIP_D), C: flipW(VIP_A), D: VIP_D }, floor: { A: FLOOR_A, B: flipN(FLOOR_D), C: flipW(FLOOR_A), D: FLOOR_D },
}
export const ARM: P[] = [[-77, 97], [-124, 133], [-172, 133], [-186, 150], [-241, 179], [-257, 159], [-202, 122], [-202, 90], [-94, 15]]
export const STAGE: P[] = [...ARM, ...flipW(ARM), ...flipN(flipW(ARM)), ...flipN(ARM)]
export const ground = (l: P[]) => l.map(([n, w]) => new THREE.Vector2(BOWL.x - w * DRAWN, BOWL.z - n * DRAWN))
export const outline = (cat: 'vip' | 'floor', s: Section) => ground(DRAWINGS[cat][s])
export const middle = (ring: THREE.Vector2[]) => {
  const x = ring.map((p) => p.x), y = ring.map((p) => p.y)
  return new THREE.Vector2((Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2)
}
export const inside = (x: number, y: number, ring: THREE.Vector2[]) => {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i].y > y) !== (ring[j].y > y) && x < (ring[j].x - ring[i].x) * (y - ring[i].y) / (ring[j].y - ring[i].y) + ring[i].x) hit = !hit
  return hit
}

// ---- towers and screens, estimated from a video of the stage, not from a plan ----
export interface Mast { x: number; z: number; top: number; wide: number }
/** Metres north and west of the middle of the stage, as x and z. */
export const spot = (n: number, w: number): [number, number] => [BOWL.x - w, BOWL.z - n]
const INNER = [20, 10.6] as const, OUTER = [37, 25] as const
export const MASTS: Mast[] = [1, -1].flatMap((e) => [1, -1].flatMap((s) => ([[INNER, 21.4, 1.5], [OUTER, 23.4, 2.1]] as const).map(([[n, w], top, wide]) => { const [x, z] = spot(n * e, w * s); return { x, z, top, wide } })))
/** One screen between two towers; `from` is how far along its banner it starts. */
export interface Panel { a: [number, number]; b: [number, number]; from: number; end: 0 | 1 }
export const SCREEN = { low: 10.6, high: 18.6 } as const
export const PANELS: Panel[] = ([1, -1] as const).flatMap((e, end) => {
  const line = [[OUTER[0], OUTER[1]], [INNER[0], INNER[1]], [INNER[0], -INNER[1]], [OUTER[0], -OUTER[1]]].map(([n, w]) => spot(n * e, w))
  let run = 0
  return line.slice(1).map((q, i) => {
    const p = line[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]), from = run, cut = (t: number): [number, number] => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    run += l
    // The towers stand in the corners, so a screen stops short of them.
    return { a: cut(1.35 / l), b: cut(1 - 1.35 / l), from: from + 1.35, end: end as 0 | 1 }
  })
})

// ---- where someone stands -------------------------------------------------------
/** Floor of the pitch, deck of the stage, and the raised round part in its middle. */
export const LEVEL = { pitch: 0.64, deck: 2.4, round: 2.75 } as const
/** Radius of the round part of the stage. */
export const ROUND = 19
/** Chairs on the pitch: distance between neighbours and between rows. */
export const CHAIR = [0.52, 0.95] as const
/** Every 20 chairs a carpet as wide as two of them; stairs in the stands: how many, and the half width as a share of their distance. */
export const AISLE = [20, 18] as const
export const STAIRS = [48, 0.045] as const
/** People stand during a concert; their eyes are this high above their floor. */
const EYES = 1.58

export interface Seat { x: number; y: number; z: number; floor: number; stand?: 'lower' | 'upper'; row?: number; angle: number }
/** A typical place for a ticket: halfway its section and between two aisles, or the middle row of its category in its zone. */
export function seatOf(t: Ticket): Seat {
  if (t.cat === 'vip' || t.cat === 'floor') {
    const s = t.section ?? 'A', m = middle(outline(t.cat, s)), dx = m.x - BOWL.x, dz = m.y - BOWL.z
    // Snapped to a chair, so the people around stand where chairs are.
    const [near, back] = CHAIR, ns = s === 'B' || s === 'D', row = (v: number) => (Math.floor(v / back) + 0.5) * back, chair = (v: number) => (Math.floor(v / near / AISLE[0]) * AISLE[0] + AISLE[1] / 2 + 0.5) * near
    const x = BOWL.x + (ns ? chair(dx) : row(dx)), z = BOWL.z + (ns ? row(dz) : chair(dz))
    return { x, y: LEVEL.pitch + EYES, z, floor: LEVEL.pitch, angle: Math.atan2(dz, dx) }
  }
  const [stand, first, last] = ROWS_OF[t.cat], row = Math.round((first + last) / 2), { k, y } = rowAt(stand, row), angle = turnOf(15 + 30 * ((t.zone ?? 1) - 1)), [x, , z] = onBowl(k, angle, y)
  return { x, y: y + EYES, z, floor: y, stand, row, angle }
}
/** Metres from a place to the middle of the stage, measured along the ground. */
export const toStage = (s: { x: number; z: number }) => Math.hypot(s.x - BOWL.x, s.z - BOWL.z)

/** Everybody's place: x, y, z of the floor they stand on and which way the row faces, for each seat of the stadium. */
export function places(): Float32Array {
  const out: number[] = [], add = (x: number, y: number, z: number, face: number) => out.push(x, y, z, face)
  for (const stand of ['lower', 'upper'] as const) for (let row = 0; row < ROWS[stand]; row++) {
    const { k, y } = rowAt(stand, row), n = rowSeats(k)
    for (let i = 0; i < n; i++) {
      const share = (i + 0.5) / n
      if (Math.abs((share * STAIRS[0]) % 1 - 0.5) < STAIRS[1]) continue
      const a = share * Math.PI * 2, [x, , z] = onBowl(k, a, y)
      add(x, y, z, Math.atan2(BOWL.x - x, BOWL.z - z))
    }
  }
  for (const cat of ['vip', 'floor'] as const) for (const id of ['A', 'B', 'C', 'D'] as const) {
    const ring = outline(cat, id), ns = id === 'B' || id === 'D', [near, back] = CHAIR, face = { A: Math.PI / 2, B: 0, C: -Math.PI / 2, D: Math.PI }[id]
    const [px, pz] = ns ? [near, back] : [back, near], xs = ring.map((p) => p.x - BOWL.x), zs = ring.map((p) => p.y - BOWL.z)
    for (let i = Math.floor(Math.min(...xs) / px); i * px < Math.max(...xs); i++) for (let j = Math.floor(Math.min(...zs) / pz); j * pz < Math.max(...zs); j++) {
      const along = ns ? i : j, x = BOWL.x + (i + 0.5) * px, z = BOWL.z + (j + 0.5) * pz
      if (((along % AISLE[0]) + AISLE[0]) % AISLE[0] < AISLE[1] && inside(x, z, ring)) add(x, LEVEL.pitch, z, face)
    }
  }
  return new Float32Array(out)
}
