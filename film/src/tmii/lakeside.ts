import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Face } from '../engine/kit'
import { clamp, lerp, random } from '../engine/shared'
import { LAMP_TONE, lamp } from './lamps'
import { Mason, PAINT } from './build'
import type { Visitor } from './folk'
import { at, offset, pairs, resample, type Land, type P2 } from './land'
import { real } from './light'
import type { Surfaces } from './surfaces'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/**
 * Open-air theatre of orange brick, laid out from corners measured in the
 * reference photo. Points are north, up in metres above the water.
 */
export function buildTheatre(s: Surfaces, seats: Visitor[]) {
  const k = new Mason(), B = PAINT.brick, O = PAINT.brickOld, G = PAINT.grey, dull = new THREE.Color(0.175, 0.15, 0.13), worn = new THREE.Color(0.13, 0.112, 0.095), post = new THREE.Color(0.33, 0.3, 0.26), rnd = random(77), west = -Math.PI / 2
  const wall = (x0: number, n0: number, x1: number, n1: number, y0: number, y1: number, tone = B, mat = 'brick') => k.box(mat, tone, (x0 + x1) / 2, (y0 + y1) / 2, -(n0 + n1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(n1 - n0))
  /** Upright slab with any outline; its face towards the lake lies at x. */
  const slab = (x: number, thick: number, tone: THREE.Color, pts: P2[], mat = 'brick') => k.plate(mat, tone, new THREE.Shape(pts.map(([n, y]) => new THREE.Vector2(-n, y))), thick, x + thick, 0, 0, west)

  wall(429.2, 46, 434, 105, -0.6, 1.5, O)
  k.box('floor', PAINT.pale, 431.6, 1.53, -75.5, 4.8, 0.08, 59)
  // Front walls: flat beside the stage, then climbing along the seats.
  slab(433.5, 0.9, B, [[99.8, 0], [99.8, 5.1], [91.2, 5.1], [91.2, 7.3], [90.2, 7.3], [85.8, 4.5], [81.9, 4.5], [81.9, 0]])
  slab(433.5, 0.9, B, [[71.9, 0], [71.9, 4.5], [70.9, 4.5], [63.6, 7.8], [62.2, 7.8], [62.2, 6.5], [55.7, 5.9], [55.7, 0]])
  wall(433.2, 71.9, 433.9, 81.9, 0, 2.3)
  wall(433.6, 49.6, 434.4, 55.7, 0, 2.7)
  slab(433.3, 0.3, G, [[66.4, 1.5], [66.4, 4.8], [65.8, 4.8], [65.8, 1.5]], 'concrete')
  for (const [n, y0, h] of [[97.05, 1.55, 1.8], [56.85, 1.55, 2.4]]) {
    k.box('dark', PAINT.dark, 433.47, y0 + h / 2, -n, 0.1, h, 1.15)
    k.box('concrete', G, 433.42, y0 + h + 0.1, -n, 0.24, 0.2, 1.55)
  }
  // Rooms below the upper court, with grey parapets.
  wall(434.4, 91, 465, 101.4, 0, 5.05, O); wall(434.4, 51.8, 465, 62.2, 0, 5.85, O)
  slab(438.3, 0.4, dull, [[101.4, 4.8], [101.4, 6.7], [91.9, 6.7], [91.9, 4.8]], 'grey')
  slab(438.3, 0.4, dull, [[61.9, 5.6], [61.9, 7.3], [52.2, 7.3], [52.2, 5.6]], 'grey')
  k.box('floor', dull, 452, 6.35, -96.4, 26, 0.12, 9.6); k.box('floor', dull, 452, 6.95, -57, 26, 0.12, 9.6)

  // Rows of seats that widen towards the top.
  const rows = 17
  for (let i = 0; i < rows; i++) {
    const u = i / (rows - 1), x = lerp(436, 453, u), y = lerp(2.3, 8.05, u), half = lerp(4.9, 14.1, u), mid = lerp(76.8, 76.4, u)
    k.box('concrete', G, x + 0.55, (y + 0.4) / 2, -mid, 1.12, y - 0.4, half * 2)
    for (let n = -half + 0.3; n < half - 0.2; n += 0.47) if (rnd() < 0.93) seats.push({ pos: V(x + 0.32 + rnd() * 0.16, y - 0.02, -(mid + n + (rnd() - 0.5) * 0.14)), turn: -Math.PI / 2 + (rnd() - 0.5) * 0.7, pose: rnd() < 0.95 ? 'sit' : 'stand' })
  }
  wall(454, 62, 466, 91, 0, 8.05, O)
  k.box('floor', PAINT.pale, 460, 8.08, -76.5, 12, 0.1, 29)
  // Rail in front of the first row.
  for (let n = 72.2; n < 82; n += 1.6) k.rod('steel', PAINT.steel, V(433.6, 2.3, -n), V(433.6, 3.4, -n), 0.03, 6)
  for (const y of [2.85, 3.4]) k.rod('steel', PAINT.steel, V(433.6, y, -71.9), V(433.6, y, -81.9), 0.028, 6)

  // Upper court: long walls, square piers and the sound booth between them.
  slab(466, 0.8, O, [[101.2, 6], [101.2, 9.9], [90.8, 10.6], [90.8, 6]])
  slab(466, 0.8, O, [[64.9, 6], [64.9, 10.8], [51.4, 10.2], [51.4, 6]])
  for (const [a, b, h] of [[88, 89.9, 10.8], [84.7, 85.9, 10.75], [81.9, 83.6, 10.8], [80, 80.8, 10.6], [72.6, 73.5, 10.75], [70.9, 72, 10.6], [68.8, 70.2, 10.8], [65.2, 66.8, 10.8]]) wall(465.4, a, 467.2, b, 7.5, h, O)
  wall(459.4, 74.5, 462.6, 80.2, 8, 9.55)
  k.box('dark', PAINT.glass, 459.36, 8.52, -77.1, 0.1, 0.66, 3.9)
  for (let i = 0; i < 7; i++) k.box('grey', PAINT.white, 459.3, 8.52, -77.1 + (i - 3) * 0.63, 0.12, 0.72, 0.12)
  for (const y of [8.14, 8.9]) k.box('grey', PAINT.white, 459.3, y, -77.1, 0.14, 0.1, 4.1)

  // Side stairs between pale posts.
  for (const n of [102.4, 50.6]) for (let i = 0; i < 18; i++) wall(434.6 + i * 1.1, n - 1.3, 435.75 + i * 1.1, n + 1.3, 0, 1.8 + i * 0.3, worn, 'concrete')
  for (const [x, n, y0, y1] of [[433.5, 103.9, 0.8, 7.4], [441, 49.4, 1.6, 8.3]]) k.box('white', post, x, (y0 + y1) / 2, -n, 0.4, y1 - y0, 0.4)
  for (const n of [48.6, 46.1]) k.box('white', post, 462, 8.1, -n, 0.35, 2, 0.35)
  k.box('white', post, 462, 9.05, -47.35, 0.55, 0.3, 3.1)
  k.box('brick', O, 463, 8.1, -47.35, 0.4, 1.9, 2.4)
  return k.build({
    brick: s.material('brick', { macro: 0.4, stain: 0.3, rough: 1, shine: 0.3 }), concrete: s.material('concrete', { macro: 0.4 }), floor: s.material('pavers', { macro: 0.4 }), white: s.material('plaster', { stain: 0.4 }),
    grey: s.material('concrete', { macro: 0.4, stain: 0.5 }), steel: s.plain(0.42, 0.6), dark: s.plain(0.8),
  })
}

export interface Pylon { x: number; north: number; foot: number; top: number }

/** The pylons east of the lake are measured in the reference photo. The others stand on the bends of the line on the map, which lies 8.6 m too far north on the north side. */
export const PYLONS: Pylon[] = [
  { x: 765, north: 118.5, foot: 5.5, top: 27 }, { x: 652.4, north: 97.5, foot: 5.5, top: 26.4 }, { x: 540.6, north: 76.6, foot: 6, top: 27.3 }, { x: 427, north: 55.4, foot: 1.2, top: 25.2 }, { x: 157, north: 5, foot: 4.2, top: 28.9 },
  { x: -14.8, north: -30, foot: 3.4, top: 27 }, { x: -170, north: -61, foot: 3.4, top: 27 }, { x: -330, north: -93, foot: 3.4, top: 26 }, { x: -458, north: -119, foot: 3.4, top: 16 },
]
export const NORTH_PYLONS: Pylon[] = [
  { x: -585, north: 218, foot: 3.4, top: 16 }, { x: -517.8, north: 213.9, foot: 3.4, top: 24 }, { x: -328.5, north: 202.1, foot: 3.4, top: 26 }, { x: -116.9, north: 188.8, foot: 3.4, top: 27 }, { x: 111, north: 172.7, foot: 3.8, top: 27 },
  { x: 315.6, north: 161, foot: 4.4, top: 25.6 }, { x: 470.1, north: 152.5, foot: 5.5, top: 29 }, { x: 663.5, north: 143.4, foot: 6, top: 25.4 }, { x: 772, north: 134.5, foot: 6, top: 18 },
]

const GAUGE = 2.35
/** Where a rope hangs between two pylons: u from 0 to 1, side −1 or 1 for the two directions. */
export function rope(a: Pylon, b: Pylon, u: number, side: number) {
  const l = Math.hypot(b.x - a.x, b.north - a.north), nx = -(b.north - a.north) / l, ny = (b.x - a.x) / l
  return at(lerp(a.x, b.x, u) + nx * GAUGE * side, lerp(a.north, b.north, u) + ny * GAUGE * side, lerp(a.top, b.top, u) - 1.6 - 4 * u * (1 - u) * l * 0.016)
}

const CABINS = [[0.52, 0.02, 0.018], [0.62, 0.13, 0.015], [0.7, 0.42, 0.02], [0.02, 0.09, 0.36], [0.025, 0.24, 0.09], [0.6, 0.12, 0.24], [0.03, 0.3, 0.42]].map(([r, g, b]) => new THREE.Color(r, g, b))

/** Cable car: tapering steel pylons, ropes that sag and small round-cornered cabins with white roofs. */
export class CableCar {
  readonly group = new THREE.Group()
  private cabins: THREE.InstancedMesh[] = []
  private spots: { line: Pylon[]; from: number; side: number }[] = []
  private inside: THREE.Group
  private taken = -1

  constructor(s: Surfaces) {
    const k = new Mason()
    for (const line of [PYLONS, NORTH_PYLONS]) {
      line.forEach((p, i) => {
        const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], turn = Math.atan2(b.north - a.north, b.x - a.x), z = -p.north, h = p.top - p.foot
        k.add('pylon', new THREE.CylinderGeometry(0.36, 0.78, h - 1.2, 8).rotateY(Math.PI / 8), PAINT.steel, new THREE.Matrix4().makeRotationY(turn).setPosition(p.x, p.foot + (h - 1.2) / 2, z))
        k.box('concrete', PAINT.grey, p.x, p.foot + 0.1, z, 2.6, 0.9, 2.6, turn)
        if (p.x === 427) for (let j = 0; j < 5; j++) k.box('dark', j % 2 ? new THREE.Color(0.55, 0.27, 0.02) : PAINT.black, p.x, p.foot + 0.75, z + (j - 2) * 0.4, 2, 1.35, 0.4)
        else k.lathe('dark', PAINT.dark, p.x, z, p.foot + 0.55, [[0.95, 0], [0.95, 0.5], [0.8, 0.62]], 8)
        const m = new THREE.Matrix4().makeRotationY(turn).setPosition(p.x, p.top - 1.6, z), v = (x: number, y: number, o: number) => V(x, y, o).applyMatrix4(m)
        k.rod('pylon', PAINT.steel, v(0, 0.1, -GAUGE - 0.35), v(0, 0.1, GAUGE + 0.35), 0.17, 8)
        for (const side of [-1, 1]) {
          k.rod('pylon', PAINT.steel, v(0, 0.75, side * 0.25), v(0, 1.5, side * 1.3), 0.06, 6)
          k.rod('pylon', PAINT.steel, v(0, 1.5, side * 1.3), v(0, 1.55, side * (GAUGE + 0.4)), 0.06, 6)
          k.rod('pylon', PAINT.steel, v(0, 1.55, side * (GAUGE + 0.4)), v(0, 0.1, side * (GAUGE + 0.3)), 0.05, 6)
          k.box('dark', PAINT.dark, v(0, 0.12, side * GAUGE).x, p.top - 1.48, v(0, 0.12, side * GAUGE).z, 2.9, 0.16, 0.14, turn)
          for (let j = 0; j < 6; j++) k.add('dark', new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14).rotateX(Math.PI / 2), PAINT.dark, new THREE.Matrix4().makeRotationY(turn).setPosition(v((j - 2.5) * 0.5, -0.02, side * GAUGE)))
          k.box('steelwork', PAINT.steel, v(0, 0, side * (GAUGE + 0.42)).x, p.top - 1.62, v(0, 0, side * (GAUGE + 0.42)).z, 2.8, 0.05, 0.34, turn)
        }
        k.rod('pylon', PAINT.steel, v(0, 0.2, 0), v(0, 2.6, 0), 0.03, 5)
      })
      for (let i = 0; i < line.length - 1; i++) for (const side of [-1, 1]) for (let j = 0; j < 24; j++) k.rod('dark', PAINT.dark, rope(line[i], line[i + 1], j / 24, side), rope(line[i], line[i + 1], (j + 1) / 24, side), 0.024, 5)
    }
    this.group.add(k.build({ pylon: s.plain(0.5, 0.15, { color: 'diffuseColor.rgb *= .88 + .2 * vnoise(vec3(vWp.x * .9 + vWp.z, vWp.y * .35, 0.).xy); diffuseColor.rgb *= 1. - .25 * smoothstep(.55, .8, vnoise(vec2((vWp.x + vWp.z) * 3.1, vWp.y * .25)));' }), concrete: s.material('concrete', { stain: 0.5 }), dark: s.plain(0.6), steelwork: s.plain(0.5, 0.3) }))

    // Cabin hung from the grip at the origin; painted parts take the instance colour.
    const c = new Mason(), white = new THREE.Color(1, 1, 1), body = (w: number, r: number) => { const q = new THREE.Shape(), h = w / 2; q.moveTo(-h + r, -h); q.lineTo(h - r, -h); q.quadraticCurveTo(h, -h, h, -h + r); q.lineTo(h, h - r); q.quadraticCurveTo(h, h, h - r, h); q.lineTo(-h + r, h); q.quadraticCurveTo(-h, h, -h, h - r); q.lineTo(-h, -h + r); q.quadraticCurveTo(-h, -h, -h + r, -h); return q }
    const slab = (mat: string, color: THREE.Color, w: number, y0: number, y1: number, r = 0.22) => c.add(mat, new THREE.ExtrudeGeometry(body(w, r), { depth: y1 - y0 - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 5 }), color, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, y0 + 0.03, 0))
    // Two colours below the windows, one around them; the photo shows hardly two alike.
    slab('paint', white, 1.42, -3.2, -2.76); slab('belt', white, 1.42, -2.76, -2.3); slab('glass', PAINT.glass, 1.36, -2.3, -1.5); slab('frame', white, 1.44, -1.52, -1.4); slab('trim', PAINT.white, 1.3, -1.41, -1.26, 0.3); slab('dark', PAINT.dark, 1.3, -3.3, -3.2)
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.box('frame', white, x * 0.62, -1.9, z * 0.62, 0.13, 0.84, 0.13)
    for (const [x, z] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) c.box('frame', white, x * 0.67, -1.9, z * 0.67, 0.07, 0.8, 0.07)
    c.rod('steel', PAINT.white, V(0, -1.28, 0), V(0, -0.95, 0), 0.05, 8).rod('steel', PAINT.white, V(0, -0.95, 0), V(0, -0.45, 0.36), 0.05, 8).rod('steel', PAINT.white, V(0, -0.45, 0.36), V(0, 0, 0.04), 0.045, 8).box('dark', PAINT.dark, 0, 0, 0, 0.5, 0.14, 0.14)
    const gloss = s.plain(0.32, 0, { shine: '1.' }), looks: Record<string, THREE.Material> = { paint: gloss, belt: gloss, frame: gloss, trim: s.plain(0.4), glass: s.plain(0.06, 0, { shine: '1.' }), steel: s.plain(0.4, 0.2), dark: s.plain(0.6) }
    // On the day of the reference photo about one cabin hung every 115 m of rope.
    for (const [line, gap] of [[PYLONS, 115], [NORTH_PYLONS, 115]] as const) {
      const length = line.slice(1).reduce((a, p, i) => a + Math.hypot(p.x - line[i].x, p.north - line[i].north), 0)
      for (const side of [-1, 1]) for (let d = side > 0 ? 22 : 78; d < length; d += gap) this.spots.push({ line, from: d, side })
    }
    for (const part of c.build(looks).children as THREE.Mesh[]) {
      const m = new THREE.InstancedMesh(part.geometry, part.material as THREE.Material, this.spots.length)
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      const step = { paint: 5, belt: 3, frame: 2 }[part.name]
      if (step) this.spots.forEach((_, i) => m.setColorAt(i, CABINS[(i * step + step) % CABINS.length]))
      this.cabins.push(m)
      this.group.add(m)
    }
    this.inside = buildInside(s)
    this.inside.visible = this.inside.matrixAutoUpdate = false
    this.group.add(this.inside)
  }

  /** Put the camera in this cabin: a model of its inside takes the place of the closed one. */
  board(i = -1) {
    this.taken = i
    this.inside.visible = i >= 0
  }

  /** Place of cabin i at time t. */
  place(i: number, time: number, speed = 3) {
    const { line, from, side } = this.spots[i], lengths = line.slice(1).map((p, j) => Math.hypot(p.x - line[j].x, p.north - line[j].north)), total = lengths.reduce((a, b) => a + b, 0)
    let d = (((from + time * speed * side) % total) + total) % total, k = 0
    while (k < lengths.length - 1 && d > lengths[k]) d -= lengths[k++]
    const u = clamp(d / lengths[k]), a = line[k], b = line[k + 1]
    return { pos: rope(a, b, u, side), turn: Math.atan2(b.north - a.north, b.x - a.x) + (side > 0 ? 0 : Math.PI), swing: Math.sin(time * 1.15 + i * 1.7) * 0.022 }
  }

  /** Position and lean of cabin i: x points ahead, y up. */
  seat(i: number, time: number) {
    const p = this.place(i, time)
    return new THREE.Matrix4().compose(p.pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(p.swing, p.turn, p.swing * 0.6, 'YXZ')), V(1, 1, 1))
  }

  update(time: number) {
    const gone = new THREE.Matrix4().makeScale(0, 0, 0)
    this.spots.forEach((_, i) => {
      const m = this.seat(i, time)
      if (i === this.taken) this.inside.matrix.copy(m)
      for (const c of this.cabins) c.setMatrixAt(i, i === this.taken ? gone : m)
    })
    this.inside.matrixWorldNeedsUpdate = true
    for (const c of this.cabins) c.instanceMatrix.needsUpdate = true
  }
}

/** The cabin around a passenger: painted panels, window frames with rubber seals, a bench on two sides, and panes with the dust and dried rain of a working ride. */
function buildInside(s: Surfaces) {
  const k = new Mason(), paint = new THREE.Color(0.46, 0.43, 0.37), alu = new THREE.Color(0.38, 0.38, 0.37), h = 0.69
  const round = (mat: string, color: THREE.Color, w: number, y0: number, y1: number, d: number, out: number, along: number, side: number, r = 0.012) => {
    const a = side * Math.PI / 2, g = new RoundedBoxGeometry(d, y1 - y0, w, 3, Math.min(r, (y1 - y0) / 2.1, d / 2.1, w / 2.1))
    k.add(mat, g, color, new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(out, (y0 + y1) / 2, along)))
  }
  const pane = new THREE.PlaneGeometry(1.24, 0.82), panes: THREE.BufferGeometry[] = []
  for (let side = 0; side < 4; side++) {
    round('paint', paint, 1.38, -3.2, -2.33, 0.05, h, 0, side)
    round('paint', paint, 1.34, -2.345, -2.3, 0.105, h - 0.03, 0, side, 0.02)
    round('paint', paint, 1.34, -1.5, -1.34, 0.105, h - 0.03, 0, side, 0.02)
    round('alu', alu, 1.26, -2.3, -2.272, 0.034, h + 0.005, 0, side, 0.006)
    round('alu', alu, 1.26, -1.528, -1.5, 0.034, h + 0.005, 0, side, 0.006)
    round('dark', PAINT.black, 1.24, -2.273, -2.262, 0.016, h - 0.004, 0, side, 0.004)
    round('paint', paint, 0.13, -2.33, -1.48, 0.13, h - 0.055, h - 0.055, side, 0.03)
    round('alu', alu, 0.044, -2.28, -1.52, 0.03, h + 0.005, 0, side, 0.006)
    for (const z of [-0.027, 0.027]) round('dark', PAINT.black, 0.008, -2.27, -1.53, 0.018, h - 0.002, z, side, 0.003)
    for (const z of [-0.45, -0.15, 0.15, 0.45]) k.add('alu', new THREE.SphereGeometry(0.0075, 10, 6).scale(1, 0.5, 1), alu, new THREE.Matrix4().makeRotationY(side * Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(h - 0.045, -2.299, z)))
    panes.push(pane.clone().rotateY(-Math.PI / 2).translate(h, -1.9, 0).rotateY(side * Math.PI / 2))
    if (side % 2) { round('bench', new THREE.Color(0.05, 0.075, 0.13), 1.2, -2.82, -2.76, 0.36, h - 0.22, 0, side, 0.025); round('paint', paint, 1.2, -3.2, -2.82, 0.3, h - 0.18, 0, side) }
  }
  k.box('floor', new THREE.Color(0.09, 0.09, 0.092), 0, -3.2, 0, 1.36, 0.04, 1.36).box('paint', paint, 0, -1.31, 0, 1.38, 0.06, 1.38)
  k.rod('alu', alu, V(-0.6, -2.18, 0.6), V(0.6, -2.18, 0.6), 0.0125, 14).rod('alu', alu, V(-0.6, -2.18, -0.6), V(0.6, -2.18, -0.6), 0.0125, 14)
  const group = k.build({ paint: s.plain(0.42, 0, { shine: '1.', color: 'diffuseColor.rgb *= .9 + .16 * vnoise(vWp.xz * 31.) * vnoise(vWp.zy * 9.);' }), alu: s.plain(0.38, 0.85, { shine: '1.' }), dark: s.plain(0.8, 0, { shine: '.15' }), bench: s.plain(0.55), floor: s.plain(0.8) })
  const dust = new THREE.Mesh(mergeGeometries(panes), real(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.4, 0.38, 0.34), roughness: 0.95, side: THREE.DoubleSide, transparent: true, depthWrite: false }), {
    vertexHead: 'varying vec2 vPane;', vertex: 'vPane = uv * vec2(1.24, .82);',
    // Dried drops run down in streaks; a few long scratches catch the light.
    head: 'varying vec2 vPane;', shine: '0.',
    color: `float film_ = .012 + .02 * fbm(vPane * 6.), run = vnoise(vec2(vPane.x * 46., vPane.y * 2.2)) * vnoise(vec2(vPane.x * 13. + 4., vPane.y * .8)), spots = smoothstep(.72, .86, vnoise(vPane * 95.)) * smoothstep(.45, .7, vnoise(vPane * 11.));
      float line_ = abs(vPane.y - .31 - vPane.x * .23 - .02 * sin(vPane.x * 9.)), scratch = smoothstep(.0016, .0004, line_) * smoothstep(.5, .7, vnoise(vec2(vPane.x * 7., 3.)));
      diffuseColor.a = min(1., film_ + smoothstep(.36, .7, run) * .05 + spots * .1 + scratch * .16);`,
  }))
  dust.receiveShadow = true
  dust.renderOrder = 5
  group.add(dust)
  return group
}

/** Menara Pandang Saujana: six open round floors, thin slanted columns and a wide golden roof. */
export function buildTower(s: Surfaces, land: Land) {
  const k = new Mason(), x = -126.7, z = -85.2, g = land.height(x, -z), T = PAINT.tan
  for (let f = 0; f < 6; f++) {
    const y = g + 0.35 + f * 3.55, r = f === 5 ? 6.7 : 7.1
    k.lathe('concrete', PAINT.pale, x, z, y, [[0, 0.3], [r, 0.3], [r + 0.12, 0.2], [r + 0.12, -0.06], [r - 0.1, -0.16], [0, -0.16]], 72)
    if (f) { k.ring(72, x, z, r - 0.05, (px, pz) => k.rod('steel', PAINT.tan, V(px, y + 0.3, pz), V(px, y + 1.42, pz), 0.014, 5)); k.lathe('steel', PAINT.tan, x, z, y + 1.42, [[r - 0.09, 0], [r - 0.01, 0.02], [r - 0.01, 0.07], [r - 0.09, 0.09]], 72) }
  }
  k.drum('concrete', PAINT.grey, x, z, g, g + 21.2, 2.1, 2.1, 36)
  k.ring(24, x, z, 0, (_, __, t, i) => {
    const lean = i % 2 ? 0.16 : -0.16, p = (y: number, r: number, a: number) => V(x + Math.sin(a) * r, y, z + Math.cos(a) * r)
    k.rod('steel', T, p(g + 0.3, 7.5, t), p(g + 21.3, 8.1, t + lean), 0.085, 8)
  })
  k.lathe('gold', PAINT.bronze, x, z, g + 21.2, [[0, 0], [9.6, 0.14], [9.9, 0.34], [9.8, 0.55], [6, 0.95], [0, 1.25]], 96)
  k.ring(48, x, z, 0, (_, __, t) => k.rod('gold', PAINT.bronze, V(x + Math.sin(t) * 2, g + 21.12, z + Math.cos(t) * 2), V(x + Math.sin(t) * 9.6, g + 21.2, z + Math.cos(t) * 9.6), 0.035, 5))
  return k.build({ concrete: s.material('concrete', { macro: 0.3 }), steel: s.plain(0.45, 0.2), gold: s.plain(0.42, 0.55, { shine: '1.' }) })
}

/** Things that stand along the walkway: bollards, lamp posts, benches; and the people who use it. */
export function dressShore(land: Land, s: Surfaces, isleLamps: THREE.Vector3[], people: Visitor[]) {
  const k = new Mason(), rnd = random(63), ring = pairs(land.park.lake), top = 1.165
  const along = (d: number, gap: number) => resample(offset(ring, d), gap, true)
  // The only lamps on the walkway are black posts of about a metre.
  along(3.7, 9).forEach(([x, n]) => { k.drum('dark', PAINT.black, x, -n, top, top + 0.86, 0.095, 0.095, 12).drum('lamp', PAINT.pale, x, -n, top + 0.86, top + 0.98, 0.08, 0.08, 12).drum('dark', PAINT.black, x, -n, top + 0.98, top + 1.06, 0.1, 0.095, 12); lamp(x, n, top, 0.92, LAMP_TONE.warm, 0.65) })
  for (const p of isleLamps) { k.box('steel', PAINT.pale, p.x, p.y + 0.07, p.z, 0.13, 0.15, 0.13); lamp(p.x, -p.z, p.y, 0.24, LAMP_TONE.neutral, 0.55, 0.5, 0.12) }
  // Green covers over the floodlights of the fountain show, a white box and a pipe, all measured in the reference photo.
  const cover = new THREE.Color(0.012, 0.06, 0.026)
  for (const [x, n, turn] of [[132.2, 29.6, 0.5], [116.1, 31.3, 0.4], [97.7, 33.4, 0.5], [51.6, 40.1, 0.1]]) {
    const wedge = new THREE.Shape([[-0.6, 0], [0.6, 0], [0.6, 0.35], [-0.05, 0.72], [-0.6, 0.6]].map(([a, b]) => new THREE.Vector2(a, b)))
    k.plate('cover', cover, wedge, 1.25, x, 0.45, -n, turn)
  }
  k.box('steel', new THREE.Color(0.42, 0.4, 0.36), 38, 0.62, -52.1, 0.2, 0.24, 0.6)
  k.rod('dark', new THREE.Color(0.1, 0.04, 0.025), V(39.6, 0.52, -57.4), V(41.6, 0.55, -53.4), 0.09, 8).rod('dark', new THREE.Color(0.1, 0.04, 0.025), V(39.9, 0.52, -57.5), V(41.9, 0.55, -53.5), 0.07, 8)
  // Equipment of the fountain show, placed as in the reference photo: strings of floats, nozzles on short posts, a boom, a platform with a mast and two swans.
  const cream = new THREE.Color(0.25, 0.2, 0.155), brown = new THREE.Color(0.16, 0.08, 0.04), buoy = (x: number, n: number, r: number) => k.drum('steel', cream, x, -n, -0.05, r * 0.6, r, r * 0.6, 8)
  const nozzle = (x: number, n: number, h: number) => { buoy(x, n, 0.11); k.drum('steel', cream, x, -n, 0.03, h, 0.022, 0.018, 6) }
  const strings: P2[][] = [[[88.9, 77.8], [102, 74.4], [116.7, 70.4], [133.4, 65.9], [144.6, 62.2]], [[88.2, 76.3], [110, 70.6], [138, 62.7]], [[87.4, 74.9], [104.9, 70.4], [123.6, 65.2], [144.3, 59.6]], [[87.9, 73.1], [101.7, 69.8], [111.2, 66], [127.2, 62.4], [141.2, 58.7], [156.8, 55.1]]]
  for (const line of strings) resample(line, 0.9).forEach(([x, n], i) => { if (rnd() > 0.62) return; if (i % 9 === 3) nozzle(x, n, 0.16); else buoy(x + (rnd() - 0.5) * 0.5, n + (rnd() - 0.5) * 0.4, 0.04 + rnd() * 0.04) })
  for (const [x, n] of resample([[102.5, 60.4], [106.2, 58.8], [113.4, 56.9], [120.8, 55.3], [125.6, 54.7]], 0.42)) k.drum('dark', brown, x, -n, -0.1, 0.16, 0.17, 0.14, 8)
  for (const [x, n] of resample([[138.2, 51.9], [143.2, 50.2], [150.3, 48.3], [155.8, 46.8], [170.9, 44.7]], 0.8)) buoy(x, n, 0.13)
  for (const [x, n] of [[96, 66.8], [95.4, 66.4], [93.9, 66], [93.2, 65.4], [91.5, 65.1], [89.5, 64.8], [88.9, 64.5], [106.6, 62.9], [103.4, 63], [99.6, 63.1], [96, 63.1], [92.7, 63.2], [123, 58.4], [125.9, 57.1], [128.5, 55.9], [130.3, 54.7], [132.2, 53.6], [134.9, 52.3], [138.4, 53.3], [144.8, 51.6], [141.6, 51.1], [132.6, 56.8], [149.6, 53.8], [154, 51.7], [171.3, 48], [168.5, 47.2], [164.8, 46.8], [173.7, 45.1], [178.7, 45.6], [176.8, 48.1], [172.5, 48.9], [175.8, 49.3], [130.9, 59.6], [132.7, 58], [105.1, 61.1], [129.3, 56.3]]) nozzle(x + (rnd() - 0.5) * 0.4, n, 0.13 + rnd() * 0.2)
  k.box('dark', brown, 115.1, 0.15, -63.4, 0.6, 0.5, 0.75).box('steel', cream, 115.1, 0.43, -63.4, 0.7, 0.07, 0.85).drum('steel', cream, 114.4, -62.5, 0, 1.35, 0.08, 0.055, 10).box('steel', cream, 114.4, 0.08, -62.4, 0.3, 0.12, 0.95)
  // Wet dark boards on top, or both would shine like tiles when the show lights them from beside and the camera looks down.
  k.box('dark', new THREE.Color(0.022, 0.017, 0.013), 115.1, 0.472, -63.4, 0.69, 0.012, 0.84).box('dark', new THREE.Color(0.022, 0.017, 0.013), 114.4, 0.146, -62.4, 0.29, 0.012, 0.94)
  for (const [x, n, turn] of [[130.4, 68.6, 2.6], [99.9, 76.5, 2.9]]) {
    const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, -n), white = new THREE.Color(0.5, 0.42, 0.34)
    k.add('steel', new THREE.SphereGeometry(1, 16, 10).scale(0.42, 0.2, 0.22).translate(0, 0.1, 0), brown, m).add('steel', new THREE.CylinderGeometry(0.03, 0.05, 0.4, 8).rotateZ(-0.25).translate(0.39, 0.33, 0), white, m).add('steel', new THREE.SphereGeometry(0.07, 10, 8).scale(1.5, 0.9, 0.9).translate(0.48, 0.54, 0), white, m)
  }
  const walk = along(2.2, 6).map(([x, n]) => at(x, n, top)), total = walk.length
  for (let i = 0; i < 330; i++) {
    const start = Math.floor(rnd() * total), lane = (rnd() - 0.5) * 2.4, route = Array.from({ length: 34 }, (_, j) => walk[(start + j) % total].clone().add(V(lane, 0, lane * 0.6)))
    const still = rnd() < 0.36
    // Most of those who stand still look out over the lake.
    if (still) people.push({ pos: route[0], turn: Math.atan2(165 - route[0].x, -85 - route[0].z) + (rnd() - 0.5) * 1.6, pose: 'stand' })
    else {
      const speed = (0.85 + rnd() * 0.5) * (rnd() < 0.5 ? 1 : -1), from = rnd() * 180, group = rnd() < 0.55 ? 2 : 1
      for (let g = 0; g < group; g++) people.push({ pos: route[0], turn: 0, pose: 'walk', path: route.map((p) => p.clone().add(V(g * 0.55, 0, g * 0.35))), speed, from: from + g * 0.3 })
    }
  }
  return k.build({ cover: s.plain(0.6, 0, {}, { side: THREE.DoubleSide }), dark: s.plain(0.5, 0.3), steel: s.plain(0.5), lamp: s.plain(0.3, 0, { glow: 'totalEmissiveRadiance += vec3(9., 6.4, 3.6) * uLamps;' }) })
}

/** Retaining steps, kerbs and paths on the grass slopes beside the theatre. */
export function buildTerraces(s: Surfaces) {
  const k = new Mason()
  for (const [n0, n1] of [[7, 47], [107, 159]]) for (const [x, y] of [[428.6, 1.72], [446, 3.6], [463, 5.4]]) new Face(k, V(x, 0, -n1), V(x, 0, -n0)).panel('stone', new THREE.Color(0.15, 0.115, 0.075), 0, n1 - n0, y - 0.3, y - 0.12, -0.2, 0)
  return k.build({ stone: s.material('concrete', { stain: 0.5 }) })
}

/** Garden between the viewing tower and the lake: low walls of orange brick with grey copings, stone steps in the lawn, propped palms, black lamp posts. */
export function buildGarden(land: Land, s: Surfaces, palms: [x: number, north: number][]) {
  const k = new Mason(), ring = pairs(land.park.lake), coping = new THREE.Color(0.235, 0.18, 0.12), step = new THREE.Color(0.11, 0.093, 0.075), wood = new THREE.Color(0.25, 0.17, 0.1)
  /** Points of the shore line moved `d` metres inland, between two northings. */
  const line = (d: number, n0: number, n1: number) => resample(offset(ring, d), 1, true).filter(([x, n]) => x < -58 && n > n0 && n < n1).sort((a, b) => a[1] - b[1])
  const run = (d: number, n0: number, n1: number, high: number, wide: number, mat: string, tone: THREE.Color, cap = false) => {
    const p = line(d, n0, n1)
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, an] = p[i], [bx, bn] = p[i + 1], l = Math.hypot(bx - ax, bn - an), turn = Math.atan2(bn - an, bx - ax), x = (ax + bx) / 2, n = (an + bn) / 2, g = land.height(x, n)
      if (l > 3) continue
      k.box(mat, tone, x, g + high / 2 - 0.3, -n, l + 0.04, high + 0.6, wide, turn)
      if (cap) k.box('coping', coping, x, g + high + 0.035, -n, l + 0.05, 0.07, wide + 0.12, turn)
    }
  }
  for (const [n0, n1] of [[50, 71], [75.5, 88], [92.5, 118]]) run(6.1, n0, n1, 0.52, 0.34, 'brick', PAINT.brick, true)
  for (const d of [10.4, 12.2, 14]) run(d, 62, 108, 0.24, 0.42, 'stone', step)
  for (const [x, n] of palms) for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + x, g = land.height(x, n)
    k.rod('wood', wood, V(x + Math.sin(a) * 0.16, g + 1.75, -n + Math.cos(a) * 0.16), V(x + Math.sin(a) * 1.15, g - 0.05, -n + Math.cos(a) * 1.15), 0.035, 6)
  }
  for (const [x, n] of line(7.6, 50, 118).filter((_, i) => i % 15 === 6)) { const g = land.height(x, n); k.box('post', PAINT.black, x, g + 1.55, -n, 0.2, 3.1, 0.2) }
  return k.build({ brick: s.material('brick', { macro: 0.35, stain: 0.25, shine: 0.3 }), coping: s.material('concrete', { macro: 0.4 }), stone: s.material('granite', { size: 1.5, macro: 0.5 }), wood: s.material('oldwood', { size: 0.8 }), post: s.plain(0.5, 0.3) })
}
