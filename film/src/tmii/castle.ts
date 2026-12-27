import * as THREE from 'three'
import { Face } from '../engine/kit'
import { lerp } from '../engine/shared'
import { PAINT } from './build'
import { court, courtMaterials, hall } from './court'
import type { Visitor } from './folk'
import type { Extra } from './forest'
import { Works, leaves, ogive, shape, type P } from './gothic'
import { at } from './land'
import type { Surfaces } from './surfaces'

/**
 * Where the middle of the front door stands: map metres, height of the
 * forecourt, and how far the front turns away from due west. The numbers below
 * were read from the front photograph as if its camera had stood 46 m away. The
 * distance between the two watch towers, seen from the tower by the lake, puts
 * it at 42.2 m, so the whole model is made smaller by that share.
 */
export const CASTLE = { x: 563, north: 43.7, ground: 5.55, turn: 0.09, scale: 0.918, box: [500, -26, 640, 116] as [number, number, number, number] }

/** From model units into the castle and to the right of the door to map metres. */
export const inCastle = (d: number, z: number): P => { const c = Math.cos(CASTLE.turn) * CASTLE.scale, s = Math.sin(CASTLE.turn) * CASTLE.scale; return [CASTLE.x + d * c + z * s, CASTLE.north + d * s - z * c] }

const W = PAINT.white, B = PAINT.glaze, G = PAINT.ochre, T = PAINT.shingle, V = THREE.Vector3
/** Directions a wall can look: to the front, to the back, to the left and to the right. */
const FRONT = -Math.PI / 2, SIDES: [number, number, number][] = [[-1, 0, FRONT], [0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI]]

/** Profile of a stepped bracket that reaches `out` from the wall and `drop` below its top. */
const stepped = (out: number, drop: number, n = 3): P[] => {
  const p: P[] = [[-0.12, -drop]]
  for (let i = 0; i < n; i++) p.push([out * (0.3 + 0.7 * i / (n - 1)), -drop * (1 - i / n)], [out * (0.36 + 0.64 * i / (n - 1)), -drop * (1 - (i + 0.86) / n)])
  return [...p, [out, 0], [-0.12, 0]]
}
const triangle = (half: number, h: number, foot = 0): P[] => [[-half, foot], [0, h], [half, foot]]

/** Openings in the slabs of a balcony: a lobed star between small arches. */
const star = (w: number, h: number) => {
  const r = Math.min(w, h) * 0.34, hole = [leaves(4, r, 0, h * 0.56)]
  for (const s of [-1, 1]) {
    hole.push(new THREE.Path([...ogive(w * 0.13, 0.17, w * 0.05, 5).map(([a, b]) => new THREE.Vector2(a + s * w * 0.29, b)), new THREE.Vector2(s * w * 0.29 + w * 0.13, 0.07), new THREE.Vector2(s * w * 0.29 - w * 0.13, 0.07)]))
    hole.push(new THREE.Path([[s * w * 0.42, h * 0.93], [s * w * 0.42, h * 0.72], [s * w * 0.33, h * 0.7], [s * w * 0.17, h * 0.9], [s * w * 0.2, h * 0.93]].map(([a, b]) => new THREE.Vector2(a, b))))
  }
  return hole
}

/** Bay that hangs from a wall: a stepped foot and a parapet of pierced slabs. Its outline is half of an octagon. */
function bay(k: Works, x: number, z: number, turn: number, o: { front: number; half: number; out: number; cut: number; y0: number; y1: number; slabs: number }) {
  const n = new V(Math.sin(turn), 0, Math.cos(turn)), s = new V(Math.cos(turn), 0, -Math.sin(turn)), p = (a: number, b: number) => new V(x + s.x * a + n.x * b, 0, z + s.z * a + n.z * b)
  const ring = (g: number): [number, number][] => [p(-o.half - g, -0.05), p(-o.half - g, o.cut + g * 0.4), p(-o.front - g * 0.5, o.out + g), p(o.front + g * 0.5, o.out + g), p(o.half + g, o.cut + g * 0.4), p(o.half + g, -0.05)].map((v): [number, number] => [v.x, v.z])
  k.prism('white', W, ring(0.07), o.y0 - 0.16, o.y0 - 0.05).prism('white', W, ring(0), o.y0 - 0.3, o.y0 + 0.02)
  const edge = [p(-o.half, 0), p(-o.half, o.cut), p(-o.front, o.out), p(o.front, o.out), p(o.half, o.cut), p(o.half, 0)]
  for (let i = 0; i < 5; i++) {
    const f = new Face(k, edge[i], edge[i + 1]), l = f.length
    if (l < 0.15) continue
    if (l > 0.4) k.pierced(f, 0.05, l - 0.05, o.y0, o.y1 - 0.12, 0, i === 2 ? o.slabs : 1, star, 0.1)
    else f.panel('white', W, 0, l, o.y0, o.y1 - 0.12, -0.1, 0)
    f.panel('white', W, -0.05, l + 0.05, o.y1 - 0.13, o.y1, -0.16, 0.07).panel('white', W, -0.02, l + 0.02, o.y0, o.y0 + 0.07, -0.12, 0.035)
    f.panel('white', W, -0.04, 0.05, o.y0, o.y1 - 0.1, -0.13, 0.03).panel('white', W, l - 0.05, l + 0.04, o.y0, o.y1 - 0.1, -0.13, 0.03)
  }
}

/** Steps that shrink downwards against a wall. */
function foot(k: Works, x: number, z: number, turn: number, y: number, half: number, out: number, n: number, step: number, last = 0.32) {
  const o = new V(Math.sin(turn), 0, Math.cos(turn)), side = new V(Math.cos(turn), 0, -Math.sin(turn))
  for (let i = 0; i < n; i++) {
    const t = 1 - (1 - last) * i / (n - 1), w = half * 2 * t, d = out * t, y1 = y - step * i
    k.box('white', W, x + o.x * d / 2, y1 - step * 0.16, z + o.z * d / 2, w, step * 0.32, d, turn).box('white', W, x + o.x * d * 0.46, y1 - step * 0.66, z + o.z * d * 0.46, w * 0.93, step * 0.7, d * 0.92, turn)
    if (i === 0) for (let j = 0; j < 5; j++) { const q = (j - 2) * w / 5.2; k.box('white', W, x + o.x * (d + 0.02) + side.x * q, y1 - step * 0.5, z + o.z * (d + 0.02) + side.z * q, w * 0.11, step * 0.7, 0.09, turn) }
  }
}

/** Door, balcony, loggia, clock gable and the steep roof behind it. */
function portal(k: Works) {
  // Brick front with an opening for the door; the white arch steps back towards it.
  const c = 1.0625, spring = 2.25
  k.plate('brick', B, shape([[-1.95, 0], [-1.95, 6.4], [1.95, 6.4], [1.95, 0], [1.42, 0], ...ogive(1.42, spring, c).reverse(), [-1.42, 0]]), 0.5, 0.5, 0, 0, FRONT)
  k.arch([1.1, 1.2, 1.31], c, spring, 0.3, [0.2, 0.34], 0.5, 0, 0, FRONT)
  k.arch([1.31, 1.42, 1.55, 1.63, 1.74], c, spring, spring - 0.03, [0.47, 0.6, 0.54, 0.66], 0.5, 0, 0, FRONT)
  k.lathe('white', W, -0.1, 0, 4.74, [[0.02, 0], [0.12, 0.06], [0.05, 0.14], [0.17, 0.26], [0.13, 0.36], [0, 0.78]], 4)
  k.plate('wood', PAINT.door, shape([[-1.14, 0.3], ...ogive(1.14, spring, c), [1.14, 0.3]]), 0.06, 0.56, 0, 0, FRONT)
  k.box('dark', PAINT.dark, 0.497, 2.1, 0, 0.012, 3.6, 0.018)
  for (const s of [-1, 1]) {
    k.rod('dark', PAINT.dark, new V(0.42, 1.3, s * 0.1), new V(0.42, 1.78, s * 0.1), 0.022, 6)
    for (const y of [1.32, 1.76]) k.rod('dark', PAINT.dark, new V(0.5, y, s * 0.1), new V(0.42, y, s * 0.1), 0.018, 5)
    for (let i = 0; i < 4; i++) { const w = 0.5 - i * 0.1; k.box('white', W, 0.02 + i * 0.02, spring - 0.07 - i * 0.09, s * (1.76 - w / 2), 0.34 - i * 0.05, 0.075, w) }
    // Curled kerbs beside the steps.
    k.box('white', W, -0.3, 0.16, s * 1.5, 0.9, 0.32, 0.24).lathe('white', W, -0.86, s * 1.62, 0, [[0.3, 0], [0.31, 0.2], [0.27, 0.3], [0.17, 0.35], [0, 0.36]], 18)
  }
  k.box('steps', PAINT.shingle, -0.05, 0.06, 0, 1.75, 0.12, 2.75).box('steps', T, 0.1, 0.17, 0, 1.25, 0.12, 2.6).box('steps', T, 0.25, 0.28, 0, 0.75, 0.12, 2.4)
  k.add('dark', new THREE.BoxGeometry(1.35, 0.02, 1.15).rotateZ(0.2), new THREE.Color(0.075, 0.08, 0.075), new THREE.Matrix4().makeTranslation(-0.36, 0.24, 0.12))

  // Slender buttresses: round at the foot, eight-sided above, each stage thinner than the last.
  for (const s of [-1, 1]) {
    const z = s * 1.98, x = -0.02
    k.box('dark', PAINT.dark, x, 0.09, z, 0.86, 0.2, 0.86).drum('white', W, x, z, 0.19, 2.5, 0.375, 0.36, 24)
    k.lathe('white', W, x, z, 2.46, [[0.36, 0], [0.44, 0.04], [0.44, 0.09], [0.4, 0.13], [0.3, 0.32]], 8)
    for (const [y0, y1, r] of [[2.7, 4.6, 0.3], [4.75, 7.1, 0.27], [7.25, 9.1, 0.245]]) k.poly('white', W, x, z, y0, y1, r).poly('white', W, x, z, y1 - 0.05, y1 + 0.02, r + 0.06).poly('white', W, x, z, y1 + 0.02, y1 + 0.18, r + 0.05, r - 0.03)
    // The thinner half of each buttress runs on beside the balcony.
    k.box('white', W, -0.03, 7.9, s * 1.55, 0.2, 3.6, 0.17)
    k.box('white', W, x, 9.13, z, 0.66, 0.1, 0.66).box('mild', B, x, 9.36, z, 0.5, 0.38, 0.5).box('white', W, x, 9.58, z, 0.66, 0.1, 0.66)
    for (const [dx, dz, t] of SIDES) { const q = shape([[-0.28, 0], [0.28, 0], [0.28, 0.8], [-0.28, 0.8]]); q.holes.push(leaves(4, 0.2, 0, 0.42)); k.plate('white', W, q, 0.07, x + dx * 0.22, 9.62, z + dz * 0.22, t) }
    k.box('mild', B, x, 10, z, 0.4, 0.78, 0.4).box('white', W, x, 10.45, z, 0.7, 0.1, 0.7)
    k.drum('gold', G, x, z, 10.5, 10.95, 0.13, 0.09, 4).finial(x, 10.75, z, 1.25, 0.17, 4)
    k.drum('gold', G, -0.2, s * 1.42, 9.62, 10.15, 0.15, 0.1, 4).finial(-0.2, 9.95, s * 1.42, 1.3, 0.18, 4)
    // Brick piers between the buttress and the round tower, under a low parapet.
    const f = new Face(k, new V(0.3, 0, s < 0 ? -3.4 : 1.9), new V(0.3, 0, s < 0 ? -1.9 : 3.4))
    f.panel('brick', B, 0, 1.5, 0, 6.15, -0.6, 0).panel('white', W, 0, 1.5, 6.13, 6.29, -0.6, 0.22).panel('brick', B, 0, 1.5, 6.29, 7.6, -0.3, 0.14).panel('white', W, 0, 1.5, 7.6, 7.75, -0.36, 0.2)
  }

  // Balcony with a coat of arms, on two stepped feet.
  bay(k, 0, 0, FRONT, { front: 1.02, half: 1.66, out: 1.05, cut: 0.42, y0: 6.42, y1: 7.66, slabs: 2 })
  k.box('white', W, -1.06, 7.02, 0, 0.16, 1.14, 0.84)
  const crest = (w: number, h: number) => shape([[-w, h], [-w * 0.93, h * 0.3], [-w * 0.8, -h * 0.55], [0, -h], [w * 0.8, -h * 0.55], [w * 0.93, h * 0.3], [w, h], [w * 0.5, h * 0.9], [0, h], [-w * 0.5, h * 0.9]])
  k.plate('gold', G, crest(0.35, 0.47), 0.05, -1.14, 7.04, 0, FRONT).plate('pale', new THREE.Color(0.18, 0.3, 0.46), crest(0.3, 0.41), 0.02, -1.19, 7.04, 0, FRONT)
  for (const [z, h] of [[0, 0.5], [-0.12, 0.34], [0.12, 0.34], [-0.2, 0.2], [0.2, 0.2]]) k.plate('gold', G, shape([[-0.045, 0], [-0.045, h * 0.6], [0, h], [0.045, h * 0.6], [0.045, 0]]), 0.02, -1.21, 6.82, z, FRONT)
  for (const s of [-1, 1]) foot(k, 0, s * 0.8, FRONT, 6.14, 0.8, 0.95, 6, 0.165, 0.33)

  // Loggia: two cusped arches in front of a white room with a net of ribs.
  const half = 0.6, mid = 0.66, sp = 8.85, side = (s: number): P[] => ogive(half, sp, 0.33, 25, 2.5, 0.12).map(([a, b]): P => [a + s * mid, b])
  k.plate('white', W, shape([[-1.44, 7.4], [-1.44, 10.36], [1.44, 10.36], [1.44, 7.4], [mid + half, 7.4], ...side(1).reverse(), [mid - half + 0.01, 8.75], [-mid + half - 0.01, 8.75], ...side(-1).reverse(), [-mid - half, 7.4]]), 0.16, 0.1, 0, 0, FRONT)
  k.lathe('white', W, 0, 0, 8.5, [[0, 0], [0.07, 0.07], [0.05, 0.12], [0.12, 0.2], [0.13, 0.26], [0.08, 0.3], [0.1, 0.4]], 10)
  for (const s of [-1, 1]) {
    k.bars(ogive(half + 0.08, sp, 0.33, 12), 0.075, 0.1, -0.06, 0, s * mid, FRONT).bars(ogive(half + 0.2, sp + 0.02, 0.33, 12), 0.05, 0.06, -0.06, 0, s * mid, FRONT)
    k.lathe('white', W, -0.12, s * mid, 9.86, [[0.05, 0], [0.08, 0.1], [0.03, 0.2], [0.05, 0.28], [0, 0.5]], 6)
    k.drum('white', W, -0.04, s * 1.3, 7.6, 8.85, 0.05, 0.05, 8)
    k.box('mild', B, 0.35, 8.4, s * 1.72, 0.7, 4.1, 0.5).box('white', W, 0.62, 8.4, s * 1.42, 1.2, 4, 0.08)
    // Pointed doorways in both side walls.
    k.arch([0.3, 0.38], 0.3, 7.85, 6.45, [0.05], 0.62, 0, s * 1.38, s < 0 ? 0 : Math.PI, 'mild')
  }
  k.box('white', W, 1.2, 8.4, 0, 0.1, 4, 2.8).box('white', W, 0.6, 6.4, 0, 1.3, 0.1, 2.8).box('white', W, 0.6, 10.3, 0, 1.2, 0.1, 2.8)
  k.tracery(2.7, 9, 6.5, 7.9, 0.95, (a, b) => Math.abs(a) < 1.34 && b < 10.2, 0.045, 0.05, 1.15, 0, 0, FRONT)
  k.plate('dark', PAINT.dark, shape([[-0.42, 6.45], ...ogive(0.42, 8, 0.12), [0.42, 6.45]]), 0.07, 1.15, 0, 0, FRONT).arch([0.42, 0.5], 0.12, 8, 6.45, [0.1], 1.15, 0, 0, FRONT)

  // Gable with the clock.
  const tall = 4.85, y = 10.34, rim = shape(triangle(1.38, tall))
  rim.holes.push(new THREE.Path(triangle(1.03, tall - 0.92, 0.13).map(([a, b]) => new THREE.Vector2(a, b))))
  k.plate('tile', T, shape(triangle(1.36, tall)), 1.5, 1.52, y, 0, FRONT).plate('rosy', new THREE.Color(0.56, 0.37, 0.32), shape(triangle(1.3, tall - 0.2)), 0.06, 0.04, y, 0, FRONT).plate('white', W, rim, 0.2, 0.02, y, 0, FRONT)
  for (const s of [-1, 1]) k.bars([[s * 1.24, 0.06], [0, tall - 0.42]], 0.05, 0.08, -0.17, y, 0, FRONT).buds(new V(-0.1, y + 0.2, s * 1.36), new V(-0.1, y + tall - 0.1, s * 0.03), 10, new V(-0.1, 0.27, s * 0.96), 0.075)
  k.box('white', W, -0.08, y + 0.02, 0, 0.28, 0.1, 2.9)
  const ring = (r0: number, r1: number, deep: number, x: number, mat: string, color: THREE.Color) => { const q = new THREE.Shape().absarc(0, 0, r1, 0, Math.PI * 2, false); if (r0) q.holes.push(new THREE.Path().absarc(0, 0, r0, 0, Math.PI * 2, true)); k.add(mat, new THREE.ExtrudeGeometry(q, { depth: deep, bevelEnabled: false, curveSegments: 40 }), color, new THREE.Matrix4().makeRotationY(FRONT).setPosition(x, 11.2, 0)) }
  ring(0.6, 0.78, 0.16, -0.06, 'white', W)
  ring(0.68, 0.73, 0.2, -0.06, 'white', W)
  ring(0.53, 0.6, 0.2, -0.06, 'gold', G)
  ring(0, 0.54, 0.04, -0.06, 'pale', new THREE.Color(0.42, 0.43, 0.43))
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r = 0.45, q = i % 3 ? 0.035 : 0.06; k.add('dark', new THREE.BoxGeometry(0.01, q * 1.6, 0.018).rotateX(-a), PAINT.dark, new THREE.Matrix4().makeTranslation(-0.107, 11.2 + Math.cos(a) * r, Math.sin(a) * r)) }
  // The film shows it at ten past four.
  for (const [a, l, w] of [[4.17 / 12 * Math.PI * 2, 0.27, 0.03], [10 / 60 * Math.PI * 2, 0.4, 0.02]]) k.rod('dark', PAINT.dark, new V(-0.115, 11.2 - Math.cos(a) * 0.06, -Math.sin(a) * 0.06), new V(-0.115, 11.2 + Math.cos(a) * l, Math.sin(a) * l), w / 2, 5)
  // Two lancets and a net of lozenges above the clock.
  const wave = (sign: number, off: number): P[] => Array.from({ length: 19 }, (_, i): P => { const v = i / 18; return [off + sign * 0.13 * Math.sin(v * Math.PI * 4), 2.35 + v * 1.45] })
  for (const s of [-1, 1]) {
    k.bars([[s * 0.42, 1.3], [s * 0.42, 1.95]], 0.045, 0.07, -0.02, y, 0, FRONT, 0.02).bars(ogive(0.2, 1.95, 0.2, 7).map(([a, b]): P => [a + s * 0.21, b]), 0.04, 0.06, -0.02, y, 0, FRONT, 0.02)
    for (const off of [-0.26, 0, 0.26]) k.bars(wave(s, off).filter(([a, b]) => Math.abs(a) < 1.03 * (1 - b / (tall - 0.92)) + 0.06), 0.042, 0.06, -0.02, y, 0, FRONT, 0.02)
  }
  k.bars([[0, 1.62], [0, 1.95]], 0.045, 0.07, -0.02, y, 0, FRONT, 0.02).finial(-0.08, y + tall - 0.02, 0, 0.95, 0.17, 3)
  // Steep roof with a gilded edge and a small railing on its top.
  k.wedge('tile', T, [0.18, 4.4, -1.66, 1.66, 10.3], [1.45, 4.4, -0.75, 0.75, 16.2])
  k.wedge('gold', G, [1.38, 4.4, -0.8, 0.8, 16.15], [1.3, 4.4, -0.9, 0.9, 16.52]).box('gold', G, 2.8, 16.55, 0, 3.1, 0.07, 1.84)
  for (const s of [-1, 1]) {
    k.drum('gold', G, 1.42, s * 0.78, 16.5, 17.15, 0.075, 0.05, 6).finial(1.42, 16.95, s * 0.78, 0.55, 0.13, 2)
    k.rod('gold', G, new V(1.42, 17.05, s * 0.78), new V(3.9, 17.05, s * 0.78), 0.025, 5)
  }
  for (const h of [16.66, 17.06]) k.rod('gold', G, new V(1.42, h, -0.78), new V(1.42, h, 0.78), 0.028, 5)
  for (let i = 0; i < 9; i++) { const z = (i - 4) * 0.165; k.rod('gold', G, new V(1.42, 16.66, z - 0.08), new V(1.42, 17.06, z + 0.08), 0.013, 4).rod('gold', G, new V(1.42, 16.66, z + 0.08), new V(1.42, 17.06, z - 0.08), 0.013, 4) }
}

/** Round towers beside the door: glazed tiles set on end, two rings of windows, two roofs. */
function gateTowers(k: Works) {
  for (const z of [-4.1, 4.1]) {
    const x = 1.2, r = 1.08
    k.drum('column', B, x, z, 0, 8.95, r, r, 48)
    k.ring(14, x, z, r, (px, pz, t) => k.bracket(px, 8.9, pz, t, 0.23, stepped(0.44, 0.82)))
    k.lathe('white', W, x, z, 8.88, [[r, 0], [1.6, 0], [1.66, 0.05], [1.66, 0.1], [1.6, 0.16], [1.5, 0.17]], 40)
    k.peep(x, z, 9.02, 0.86, 1.56, 10, 0.3).lathe('white', W, x, z, 9.84, [[1.5, 0], [1.6, 0.02], [1.63, 0.07], [1.63, 0.13], [1.5, 0.15]], 40)
    k.lathe('tile', T, x, z, 9.94, [[1.55, -0.03], [1.76, 0], [1.6, 0.13], [1.02, 0.7]], 40)
    k.drum('column', B, x, z, 10.55, 11.95, 1.03, 1.03, 40)
    k.lathe('white', W, x, z, 10.58, [[1.02, 0], [1.1, 0.02], [1.1, 0.08], [1.02, 0.11]], 40).lathe('white', W, x, z, 11.03, [[1.02, 0], [1.2, 0.03], [1.22, 0.1], [1.1, 0.15], [1.16, 0.22], [1.2, 0.3], [1.1, 0.36]], 40)
    k.peep(x, z, 11.36, 0.58, 1.12, 9, 0.24).spire(x, z, 11.98, 1.3, 4.25, { flare: 0.52, cap: 0.2, rod: 1 })
  }
}

/**
 * Broad block behind the gate. Its front runs into the shaft of the middle
 * tower, its corners slant back, and a round turret hangs where each slanted
 * face meets the flank.
 */
function keep(k: Works) {
  const d0 = 3, d1 = 6.4, back = 14, z = 10.2, wide = 11.45, mid = 3.05, top = { y0: 0, band: 11.92, top: 13.42, thick: 0.5, out: 0.34, each: 0.43, wide: 0.2, drop: stepped(0.32, 0.72), step: 1 }
  k.bulwark([[d0, mid], [d0, z], [d1, wide], [back, wide], [back, -wide], [d1, -wide], [d0, -z], [d0, -mid]], top)
  k.prism('paving', PAINT.grey, [[d0 + 0.3, -z], [d1, -wide + 0.4], [back - 0.3, -wide + 0.4], [back - 0.3, wide - 0.4], [d1, wide - 0.4], [d0 + 0.3, z]], 12.2, 12.35)
  for (const s of [-1, 1]) {
    for (const q of [8.0, 5.25]) k.crownWindow(d0, 7.2, s * q, 2.36, 3.7, FRONT)
    for (const x of [8.6, 11.8]) k.crownWindow(x, 7.2, s * wide, 2.36, 3.7, s < 0 ? Math.PI : 0)
    // On the slanted face: a round window above a pointed door to the terrace.
    const cx = (d0 + d1) / 2, cz = s * (z + wide) / 2, t = Math.atan2(-(wide - z), s * (d1 - d0)), disc = new THREE.Shape().absarc(0, 0, 0.62, 0, Math.PI * 2, false)
    disc.holes.push(leaves(4, 0.38, 0, 0))
    k.plate('glass', PAINT.glass, new THREE.Shape().absarc(0, 0, 0.55, 0, Math.PI * 2, false), 0.02, cx, 10.2, cz, t).plate('white', W, disc, 0.1, cx, 10.2, cz, t)
    k.lancet(cx, 6.6, cz, 1.35, 2.7, t)
    const x = 7.1, tz = s * 10.6
    k.steps(x, tz, 9.9, 11.9, 0.24, 0.98, 7, 20).drum('column', B, x, tz, 11.85, 14.45, 0.86, 0.86, 32).peep(x, tz, 14.4, 0.62, 0.88, 9, 0.25).spire(x, tz, 15.07, 1.04, 4.6, { flare: 0.66, cap: 0.15, rod: 0.95 })
  }
}

/** Middle tower: brick shaft, four hanging turrets with gilded roofs, and the gilded openwork spire. */
function middle(k: Works) {
  const x = 7
  k.poly('brick', B, x, 0, 11, 18.7, 3.2)
  // The moulding of the block behind runs around the shaft; a round window and a door open towards its roof.
  k.poly('white', W, x, 0, 12.5, 12.62, 3.29).poly('white', W, x, 0, 12.62, 12.68, 3.24)
  for (const s of [-1, 1]) {
    const t = s < 0 ? Math.PI : 0, disc = new THREE.Shape().absarc(0, 0, 0.6, 0, Math.PI * 2, false)
    disc.holes.push(new THREE.Path().absarc(0, 0, 0.4, 0, Math.PI * 2, true))
    k.plate('glass', PAINT.glass, new THREE.Shape().absarc(0, 0, 0.45, 0, Math.PI * 2, false), 0.02, x, 16.9, s * 3.2, t).plate('white', W, disc, 0.1, x, 16.9, s * 3.2, t).lancet(x, 13, s * 3.2, 1.1, 2.4, t)
  }
  k.poly('white', W, x, 0, 18.56, 18.68, 3.27).poly('white', W, x, 0, 18.68, 18.84, 3.36).poly('white', W, x, 0, 18.84, 18.92, 3.26)
  k.box('column', B, x, 20.9, 0, 5.5, 5, 5.5)
  k.wedge('tile', T, [x - 2.12, x + 2.12, -2.12, 2.12, 22.9], [x - 1.1, x + 1.1, -1.1, 1.1, 28.2])
  k.box('paving', PAINT.grey, x, 23.1, 0, 5.4, 0.1, 5.4)
  for (const [dx, dz, t] of SIDES) {
    const e = (a: number, o: number): P => [x + dx * o + (dx ? 0 : a), dz * o + (dx ? (dx < 0 ? a : -a) : 0)], side = (a: number): number => dz > 0 || dx < 0 ? a : -a
    // Pierced parapet between the turrets.
    const [a0, a1] = [e(side(-1.95), 2.8), e(side(1.95), 2.8)], f = new Face(k, new V(a0[0], 0, a0[1]), new V(a1[0], 0, a1[1]))
    k.pierced(f, 0, f.length, 22.62, 23.5, 0, 6, (w, h) => [leaves(4, Math.min(w, h) * 0.38, 0, h * 0.5)], 0.1)
    f.panel('white', W, 0, f.length, 23.48, 23.62, -0.16, 0.06).panel('white', W, 0, f.length, 22.5, 22.64, -0.14, 0.05)
    // Projecting middle part with its window, balcony and gable.
    const [cx, cz] = e(0, 3), out = (o: number): P => e(0, 3 + o)
    k.box('mild', B, x + dx * 1.6, 20.35, dz * 1.6, dx ? 2.8 : 2.44, 3.3, dx ? 2.44 : 2.8)
    const frame = shape([[-0.82, 0], [-0.82, 2.45], [0.82, 2.45], [0.82, 0]]), hole = new THREE.Path([[-0.62, 0.05], [0.62, 0.05], [0.62, 2.2], [-0.62, 2.2]].map(([a, b]) => new THREE.Vector2(a, b)))
    frame.holes.push(hole)
    k.plate('white', W, frame, 0.14, cx, 18.92, cz, t).plate('dark', PAINT.dark, shape([[-0.64, 0], [0.64, 0], [0.64, 2.24], [-0.64, 2.24]]), 0.02, cx, 18.92, cz, t)
    bay(k, cx, cz, t, { front: 0.86, half: 1.28, out: 0.95, cut: 0.48, y0: 18.98, y1: 20.28, slabs: 2 })
    foot(k, cx, cz, t, 18.7, 1.16, 0.88, 6, 0.17, 0.42)
    const rim = shape(triangle(1.22, 4.07)), gy = 22, lift = out(0.02)
    rim.holes.push(new THREE.Path(triangle(0.94, 3.25, 0.12).map(([a, b]) => new THREE.Vector2(a, b))))
    k.plate('tile', T, shape(triangle(1.2, 4.05)), 1.9, cx - dx * 1.9, gy, cz - dz * 1.9, t).plate('mild', B, shape(triangle(1.16, 3.9)), 0.05, cx, gy, cz, t).plate('white', W, rim, 0.2, lift[0], gy, lift[1], t)
    // White cloth in relief below three little spires.
    const cloth = shape([[-0.26, 1.24], [-0.36, 0.95], [-0.52, 0.62], [-0.78, 0.2], [-0.6, 0.13], [-0.4, 0.2], [-0.2, 0.13], [0, 0.2], [0.2, 0.13], [0.4, 0.2], [0.6, 0.13], [0.78, 0.2], [0.52, 0.62], [0.36, 0.95], [0.26, 1.24]])
    k.plate('white', W, cloth, 0.12, cx, gy, cz, t).plate('white', W, shape([[-0.32, 1.24], [0.32, 1.24], [0.3, 1.36], [-0.3, 1.36]]), 0.17, cx, gy, cz, t)
    for (const [q, h] of [[-0.21, 0.52], [0, 1.4], [0.21, 0.52]]) k.plate('white', W, shape([[-0.075, 0], [-0.085, 0.1], [0, h], [0.085, 0.1], [0.075, 0]]), 0.13, cx + Math.cos(t) * q, gy + 1.36, cz - Math.sin(t) * q, t)
    for (const s of [-1, 1]) {
      const [px, pz] = [cx + Math.cos(t) * s * 1.28 + dx * 0.08, cz - Math.sin(t) * s * 1.28 + dz * 0.08], [qx, qz] = [cx + Math.cos(t) * s * 1.2 + dx * 0.12, cz - Math.sin(t) * s * 1.2 + dz * 0.12]
      k.box('white', W, px, gy - 0.02, pz, 0.36, 0.16, 0.36, t).drum('gold', G, px, pz, gy + 0.05, gy + 1.4, 0.12, 0.085, 4).finial(px, gy + 1.1, pz, 1.45, 0.16, 4)
      k.buds(new V(qx, gy + 0.3, qz), new V(cx + dx * 0.12, gy + 3.95, cz + dz * 0.12), 7, new V(Math.cos(t) * s * 0.95, 0.3, -Math.sin(t) * s * 0.95), 0.075)
    }
    k.finial(cx + dx * 0.12, gy + 4.0, cz + dz * 0.12, 0.95, 0.17, 3)
  }

  // Hanging turrets, eight-sided: small squares, pointed windows, tall panels, small squares, then a gilded roof.
  for (const [dx, dz] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
    const tx = x + dx * 2.78, tz = dz * 2.78, r = 0.95, w = 2 * r * Math.tan(Math.PI / 8), c = r / Math.cos(Math.PI / 8)
    k.steps(tx, tz, 17.35, 18.95, 0.42, 1.02, 6).poly('mild', B, tx, tz, 18.9, 24.55, r)
    for (const [y, h, g] of [[18.93, 0.08, 0.06], [19.78, 0.07, 0.045], [22.16, 0.09, 0.06], [23.92, 0.08, 0.05], [24.46, 0.1, 0.07]]) k.poly('white', W, tx, tz, y, y + h, r + g)
    for (let i = 0; i < 8; i++) {
      const t = -Math.PI / 2 + i * Math.PI / 4, px = tx + Math.sin(t) * r, pz = tz + Math.cos(t) * r, a = t + Math.PI / 8
      k.box('white', W, tx + Math.sin(a) * c, 21.7, tz + Math.cos(a) * c, 0.075, 5.5, 0.075, a)
      const box = (half: number, y0: number, y1: number, q: number) => { const s = shape([[-half, y0], [half, y0], [half, y1], [-half, y1]]); s.holes.push(new THREE.Path([[-half + q, y0 + q], [half - q, y0 + q], [half - q, y1 - q], [-half + q, y1 - q]].map(([m, n]) => new THREE.Vector2(m, n)))); k.plate('white', W, s, 0.055, px, 0, pz, t) }
      box(w * 0.31, 19.13, 19.7, 0.07)
      box(w * 0.33, 22.42, 23.82, 0.075)
      box(w * 0.31, 24.03, 24.4, 0.065)
      k.lancet(px, 19.92, pz, w * 0.62, 2.14, t, false)
    }
    k.poly('gold', G, tx, tz, 24.52, 24.62, r + 0.13).poly('gold', G, tx, tz, 24.62, 25.4, r + 0.13, 0.7).poly('gold', G, tx, tz, 25.38, 28.98, 0.7, 0.13).poly('gold', G, tx, tz, 28.96, 29.08, 0.19).poly('gold', G, tx, tz, 29.06, 30, 0.12, 0.03)
    k.drum('gold', G, tx, tz, 29.95, 30.75, 0.018, 0.008, 5).add('gold', new THREE.SphereGeometry(0.075, 8, 6), G, new THREE.Matrix4().makeTranslation(tx, 30.08, tz))
    for (let i = 0; i < 8; i++) for (let j = 0; j < 7; j++) {
      const a = -Math.PI / 2 + Math.PI / 8 + i * Math.PI / 4, u = (j + 0.6) / 7.4, q = lerp(0.7, 0.13, u) / Math.cos(Math.PI / 8), h = lerp(25.4, 28.98, u), o = new V(Math.sin(a), 0, Math.cos(a)), p = new V(tx, h, tz).addScaledVector(o, q)
      k.rod('gold', G, p, p.clone().addScaledVector(o, 0.13).setY(h + 0.03), 0.018, 4).rod('gold', G, p.clone().addScaledVector(o, 0.12).setY(h - 0.01), p.clone().addScaledVector(o, 0.16).setY(h + 0.09), 0.02, 4)
    }
  }

  // Gilded platform with a railing.
  k.box('gold', G, x, 28.52, 0, 2.3, 0.62, 2.3).box('gold', G, x, 28.86, 0, 2.42, 0.08, 2.42)
  for (const [dx, dz] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
    const px = x + dx * 1.08, pz = dz * 1.08
    k.wedge('gold', G, [px - 0.24, px + 0.24, pz - 0.24, pz + 0.24, 28.02], [px - 0.2, px + 0.2, pz - 0.2, pz + 0.2, 28.95])
    k.drum('gold', G, px, pz, 28.9, 30.1, 0.045, 0.03, 6).drum('gold', G, px, pz, 30.1, 31, 0.03, 0.005, 5)
    k.ring(4, px, pz, 0, (_, __, a) => k.rod('gold', G, new V(px, 29.85, pz), new V(px + Math.sin(a) * 0.17, 30.05, pz + Math.cos(a) * 0.17), 0.016, 4))
    // Horns that sweep out and up from the foot of the spire.
    const horn = Array.from({ length: 9 }, (_, i) => { const u = i / 8, o = lerp(0.52, 1.2, u ** 1.4); return new V(x + dx * o, 30.2 + 1.35 * Math.sin(u * Math.PI / 2) ** 1.5 + 0.1 * u, dz * o) })
    for (let i = 0; i < 8; i++) k.rod('gold', G, horn[i], horn[i + 1], lerp(0.07, 0.035, i / 8), 5)
    for (let i = 1; i < 6; i++) { const p = horn[i]; k.rod('gold', G, p, new V(lerp(p.x, x, 0.35), p.y - 0.12, lerp(p.z, 0, 0.35)), 0.02, 4) }
    k.box('gold', G, horn[8].x, horn[8].y, horn[8].z, 0.12, 0.1, 0.12, Math.PI / 4)
  }
  for (const [dx, dz, t] of SIDES) for (const h of [29.02, 29.55]) k.box('gold', G, x + dx * 1.08, h, dz * 1.08, 2.1, 0.035, 0.035, t)
  for (const [dx, dz, t] of SIDES) for (let i = 0; i < 5; i++) { const q = (i - 2) * 0.4; k.add('gold', new THREE.TorusGeometry(0.19, 0.016, 4, 16), G, new THREE.Matrix4().makeRotationY(t).setPosition(x + dx * 1.08 + Math.cos(t) * q, 29.28, dz * 1.08 - Math.sin(t) * q)) }

  // The spire: four pierced plates that lean together.
  const w = (h: number) => h < 31.3 ? lerp(0.72, 0.55, (h - 28.9) / 2.4) : h < 34.8 ? lerp(0.55, 0.38, (h - 31.3) / 3.5) : lerp(0.38, 0.17, (h - 34.8) / 2.8)
  const outline: P[] = [28.9, 30.1, 31.3, 32.4, 33.6, 34.8, 35.8, 36.8, 37.6].map((h): P => [w(h), h]), face = shape([[-0.44, 28.9], ...ogive(0.44, 29.6, 0.12, 6), [0.44, 28.9], ...outline, ...[...outline].reverse().map(([a, b]): P => [-a, b])])
  for (let h = 30.62; h < 36.9;) {
    // Crossed bars between two corner plates; everything between them is open.
    const q = w(h + 0.4) * 0.74, tall = q * 1.75, g = 0.032 + q * 0.05, m = h + tall / 2, e = tall / 2 - g * 1.2
    for (const v of [-1, 1]) {
      face.holes.push(new THREE.Path([[-q + g * 2.1, m + v * e], [q - g * 2.1, m + v * e], [0, m + v * g * 1.6]].map(([a, b]) => new THREE.Vector2(a, b))))
      face.holes.push(new THREE.Path([[v * q, m + e - g * 1.5], [v * q, m - e + g * 1.5], [v * g * 1.4, m]].map(([a, b]) => new THREE.Vector2(a, b))))
    }
    h += tall
  }
  for (const [, , t] of SIDES) {
    const g = new THREE.ExtrudeGeometry(face, { depth: 0.05, bevelEnabled: false }), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.05 + w(p.getY(i)))
    k.add('gold', g, G, new THREE.Matrix4().makeRotationY(t).setPosition(x, 0, 0))
    for (const s of [-1, 1]) for (let j = 0; j < 13; j++) {
      const h = 30.5 + j * 0.53, q = w(h), o = new V(Math.sin(t) + Math.cos(t) * s, 0, Math.cos(t) - Math.sin(t) * s), a = new V(x, h, 0).addScaledVector(o, q)
      if (s > 0) k.rod('gold', G, a, a.clone().addScaledVector(o, 0.13).setY(h + 0.05), 0.022, 4).rod('gold', G, a.clone().addScaledVector(o, 0.12).setY(h + 0.02), a.clone().addScaledVector(o, 0.17).setY(h + 0.14), 0.022, 4)
    }
  }
  for (const h of [31.1, 33.4, 35.4]) k.box('gold', G, x, h, 0, w(h) * 1.6, 0.05, w(h) * 1.6)
  k.drum('gold', G, x, 0, 30.6, 37.6, 0.035, 0.03, 6)
  k.box('gold', G, x, 37.62, 0, 0.46, 0.1, 0.46).drum('gold', G, x, 0, 37.65, 38.75, 0.2, 0.05, 8).drum('gold', G, x, 0, 38.7, 40.45, 0.022, 0.008, 5)
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, o = new V(Math.sin(a) * 0.55, i % 2 ? 0.32 : -0.04, Math.cos(a) * 0.55); k.rod('gold', G, new V(x, 39, 0), new V(x, 39, 0).add(o), 0.011, 4).add('gold', new THREE.SphereGeometry(0.035, 5, 4), G, new THREE.Matrix4().makeTranslation(x + o.x, 39 + o.y, o.z)) }
}

/** Swallow-tailed flag of gilded sheet metal on a rod. */
function flag(k: Works, x: number, z: number, y: number, h: number) {
  k.drum('gold', G, x, z, y, y + h, 0.022, 0.012, 5).rod('gold', G, new V(x, y + h * 0.62, z - 0.05), new V(x, y + h * 0.62, z + 0.62), 0.014, 4)
  k.plate('gold', G, shape([[-0.1, 0], [-0.95, 0.02], [-0.72, 0.19], [-0.95, 0.38], [-0.1, 0.38]]), 0.02, x, y + h * 0.5, z, FRONT)
}

/** The two watch towers, slightly behind the battlements of the front. */
function watchTowers(k: Works) {
  // Left: round, white zigzag bands below the galleries, white gablets around the roof.
  const x = 5.6
  let z = -6.65
  k.drum('soft', B, x, z, 11.5, 19.5, 1.5, 1.5, 48).drum('soft', B, x, z, 19.5, 25.2, 1.05, 1.05, 44).drum('soft', B, x, z, 25.2, 27, 0.66, 0.66, 36)
  k.gallery(x, z, 19.5, 1.5, 2, { sides: 12, holes: 2, tall: 0.5, ledge: 0.42, brackets: 2, drop: 0.86 }).gallery(x, z, 25.2, 1.05, 1.6, { sides: 12, holes: 1, tall: 0.42, ledge: 0.26, brackets: 1, drop: 0.8 })
  for (const [y, h, r, n] of [[17.55, 1.05, 1.51, 10], [23.35, 0.95, 1.06, 10]]) for (let i = 0; i < n; i++) {
    // Teeth: a flat stretch, then a steep point; every piece follows the curve of the wall.
    const at2 = (u: number, v: number) => { const a = (i + u) / n * Math.PI * 2; return new V(x + Math.sin(a) * r, y + v * h, z + Math.cos(a) * r) }
    const line = [at2(0, 0), at2(0.3, 0), at2(0.65, 1), at2(1, 0)]
    for (let j = 0; j < 3; j++) k.rod('white', W, line[j], line[j + 1], 0.05, 5)
  }
  k.lathe('white', W, x, z, 26.75, [[0.64, 0], [0.8, 0.05], [0.86, 0.14], [0.86, 0.95], [0.8, 1.05], [0.6, 1.08]], 8)
  k.ring(4, x, z, 0.72, (px, pz, t) => { const s = shape([[-0.3, 0], [-0.3, 0.85], [0, 1.75], [0.3, 0.85], [0.3, 0]]); s.holes.push(new THREE.Path([[-0.14, 0.2], ...ogive(0.14, 0.72, 0.08, 6), [0.14, 0.2]].map(([a, b]) => new THREE.Vector2(a, b)))); k.plate('white', W, s, 0.13, px, 27.2, pz, t).plate('white', W, shape([[-0.16, 0.15], [-0.16, 1], [0.16, 1], [0.16, 0.15]]), 0.05, px, 27.2, pz, t).buds(new V(px, 28.1, pz).add(new V(Math.cos(t) * 0.28, 0, -Math.sin(t) * 0.28)), new V(px, 28.95, pz), 3, new V(Math.cos(t), 0.3, -Math.sin(t)), 0.07).buds(new V(px, 28.1, pz).add(new V(-Math.cos(t) * 0.28, 0, Math.sin(t) * 0.28)), new V(px, 28.95, pz), 3, new V(-Math.cos(t), 0.3, Math.sin(t)), 0.07).finial(px + Math.sin(t) * 0.07, 28.9, pz + Math.cos(t) * 0.07, 0.6, 0.14, 3) })
  k.ring(4, x, z, 0, (_, __, a) => { const t = a + Math.PI / 4, px = x + Math.sin(t) * 0.86, pz = z + Math.cos(t) * 0.86; k.box('white', W, px, 27.55, pz, 0.17, 1.5, 0.17, t).drum('bronze', PAINT.bronze, px, pz, 28.3, 28.9, 0.07, 0.05, 4).finial(px, 28.6, pz, 0.85, 0.13, 3) })
  k.lathe('tile', T, x, z, 27.4, [[0.62, 0], [0.54, 0.7], [0.13, 4.1]], 28).lathe('gold', G, x, z, 31.45, [[0.2, 0], [0.2, 0.05], [0.14, 0.12], [0.08, 0.5], [0.02, 0.85]], 10)
  flag(k, x, z, 32.2, 2.4)

  // Right: eight-sided, pointed arches below the galleries, a pierced crown with gilded pinnacles.
  z = 6.7
  k.poly('soft', B, x, z, 11.5, 21.7, 1.65).poly('soft', B, x, z, 21.7, 26.3, 1.2).poly('soft', B, x, z, 26.3, 29.1, 0.8)
  k.gallery(x, z, 21.7, 1.65, 2.12, { sides: 8, holes: 3, tall: 0.48, ledge: 0.4, brackets: 3, drop: 0.82 }).gallery(x, z, 26.3, 1.2, 1.63, { sides: 8, holes: 2, tall: 0.42, ledge: 0.28, brackets: 2, drop: 0.74 })
  for (let i = 0; i < 8; i++) {
    const t = -Math.PI / 2 + i * Math.PI / 4, o = (r: number): P => [x + Math.sin(t) * r, z + Math.cos(t) * r]
    for (const [r, y, half, h] of [[1.65, 19.35, 0.4, 0.8], [1.2, 24.55, 0.28, 0.62], [0.8, 28.42, 0.2, 0.3]]) { const [px, pz] = o(r); k.bars([[-half, -0.02], ...ogive(half, h * 0.35, half * 0.35, 8), [half, -0.02]], 0.085, 0.09, px, y, pz, t); for (const s of [-1, 1]) k.box('white', W, px + Math.cos(t) * s * half + Math.sin(t) * 0.05, y - 0.07, pz - Math.sin(t) * s * half + Math.cos(t) * 0.05, 0.15, 0.12, 0.14, t) }
    if (i % 2 === 0) { const [px, pz] = o(1.65); k.lancet(px, 15.75, pz, 0.44, 1.5, t, false) } else { const [px, pz] = o(1.65); k.lancet(px, 18.05, pz, 0.36, 1.5, t, false) }
    const a = t + Math.PI / 8, c = 0.93 / Math.cos(Math.PI / 8), px = x + Math.sin(a) * c, pz = z + Math.cos(a) * c, [fx, fz] = o(0.9), q = shape([[-0.37, 0], [0.37, 0], [0.37, 0.72], [-0.37, 0.72]])
    q.holes.push(leaves(3, 0.2, 0, 0.32))
    k.plate('white', W, q, 0.07, fx - Math.sin(t) * 0.04, 29.25, fz - Math.cos(t) * 0.04, t).box('white', W, px, 29.35, pz, 0.15, 1.7, 0.15, a).drum('gold', G, px, pz, 30.1, 30.65, 0.08, 0.055, 4).finial(px, 30.35, pz, 0.9, 0.13, 3)
    k.rod('gold', G, new V(px, 30.4, pz), new V(x + Math.sin(a + Math.PI / 4) * c, 30.4, z + Math.cos(a + Math.PI / 4) * c), 0.02, 4)
  }
  k.poly('white', W, x, z, 29.02, 29.27, 0.84, 0.98).poly('white', W, x, z, 29.95, 30.08, 0.97).poly('mild', B, x, z, 29.2, 29.95, 0.74)
  k.poly('tile', T, x, z, 30, 34.4, 0.58, 0.08).poly('gold', G, x, z, 34.3, 34.42, 0.13).poly('gold', G, x, z, 34.4, 34.95, 0.09, 0.02)
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const a = -Math.PI / 2 + Math.PI / 8 + i * Math.PI / 4, u = (j + 0.8) / 9, o = new V(Math.sin(a), 0, Math.cos(a)), p = new V(x, 30 + 4.4 * u, z).addScaledVector(o, lerp(0.58, 0.08, u) * 1.08); k.rod('gold', G, p, p.clone().addScaledVector(o, 0.1).setY(p.y + 0.06), 0.02, 4) }
  flag(k, x, z, 34.9, 1.9)

  // Iron spiral stairs climb from the roof to the balconies of the middle tower.
  for (const s of [-1, 1]) {
    const sx = 8.1, sz = s * 4.62, n = 34
    k.drum('dark', PAINT.black, sx, sz, 12.3, 19.6, 0.05, 0.05, 8)
    for (let i = 0; i < n; i++) { const a = i * 0.42, h = 12.5 + i * 0.192, o = new V(Math.sin(a), 0, Math.cos(a)); k.box('dark', PAINT.black, sx + o.x * 0.42, h, sz + o.z * 0.42, 0.24, 0.03, 0.8, a).rod('dark', PAINT.black, new V(sx + o.x * 0.82, h, sz + o.z * 0.82), new V(sx + o.x * 0.82, h + 0.95, sz + o.z * 0.82), 0.012, 4); if (i) { const b = a - 0.42; k.rod('dark', PAINT.black, new V(sx + Math.sin(b) * 0.82, h + 0.76, sz + Math.cos(b) * 0.82), new V(sx + o.x * 0.82, h + 0.95, sz + o.z * 0.82), 0.02, 5) } }
  }
}

/** Square tower in two stages with battlements and a pyramid roof. `lift` makes it taller. */
function squareTower(k: Works, x: number, z: number, turn: number, lift: number) {
  const sq = (q: number): P[] => [[-q, -q], [-q, q], [q, q], [q, -q], [-q, -q]].map(([u, v]): P => [x + u * Math.cos(turn) + v * Math.sin(turn), z - u * Math.sin(turn) + v * Math.cos(turn)]), y = (h: number) => h + lift
  k.box('brick', B, x, y(8.1) / 2, z, 3.2, y(8.1), 3.2, turn).bulwark(sq(1.6), { y0: y(7.4), band: y(8.42), top: y(9.36), thick: 0.4, out: 0.42, each: 0.4, wide: 0.2, drop: stepped(0.4, 0.78, 4), step: 0.86 })
  k.box('brick', B, x, y(9.4), z, 2.35, 2.2, 2.35, turn).bulwark(sq(1.17), { y0: y(9.6), band: y(10.36), top: y(11.22), thick: 0.3, out: 0.26, each: 0.33, wide: 0.17, drop: stepped(0.24, 0.3, 2), step: 0.62 })
  // Flat sides, so the edges of the roof stay sharp.
  k.poly('tile', T, x, z, y(10.95), y(14.95), 0.95, 0.08, 4, turn).poly('gold', G, x, z, y(14.75), y(15.5), 0.15, 0.035, 4, turn).drum('gold', G, x, z, y(15.4), y(16.6), 0.02, 0.008, 5)
  k.ring(4, x, z, 0, (_, __, u) => k.rod('gold', G, new V(x, y(16), z), new V(x + Math.sin(u) * 0.16, y(16.05), z + Math.cos(u) * 0.16), 0.012, 4))
  // White slit framed by corner stones.
  const o = new V(Math.sin(turn + FRONT), 0, Math.cos(turn + FRONT)), px = x + o.x * 1.6, pz = z + o.z * 1.6
  k.box('white', W, px, 3.95, pz, 0.62, 1.4, 0.1, turn + FRONT).box('dark', PAINT.dark, px + o.x * 0.05, 3.95, pz + o.z * 0.05, 0.1, 0.95, 0.04, turn + FRONT)
  for (const h of [3.62, 4.28]) k.box('dark', PAINT.dark, px + o.x * 0.05, h, pz + o.z * 0.05, 0.36, 0.07, 0.04, turn + FRONT)
  for (const h of [3.45, 3.95, 4.45]) k.box('white', W, px, h, pz, 0.82, 0.24, 0.12, turn + FRONT)
}

/** Outer wall with its hanging turrets, end towers and the courts behind. */
function walls(k: Works) {
  const long: P[] = [[-0.12, -1.22], [0.12, -1.22], [0.13, -1.0], [0.19, -0.98], [0.21, -0.66], [0.27, -0.63], [0.31, -0.3], [0.42, -0.24], [0.42, 0], [-0.12, 0]]
  for (const s of [-1, 1]) {
    // Points run from left to right for someone who looks at the front.
    const path = (pts: P[]) => { const p = pts.map(([d, z]): P => [d, z * s]); return s < 0 ? p.reverse() : p }
    const front = path([[0.75, 5], [0.42, 8.7], [0.5, 12.2], [0.75, 14.1]]), back = path([[0.75, 14.1], [7.4, 22.6]])
    k.bulwark(front, { y0: 0, band: 5.93, top: 7.28, thick: 0.7, out: 0.42, each: 0.82, wide: 0.25, drop: long, step: 1.13 })
    k.bulwark(back, { y0: 0, band: 5.93, top: 7.28, thick: 0.7, out: 0.42, each: 0.66, wide: 0.17, drop: [[-0.12, -1.75], [0.03, -1.75], [0.05, -1.3], [0.16, -0.85], [0.34, -0.45], [0.42, -0.16], [0.42, 0], [-0.12, 0]], step: 1.13 })
    for (const line of [front, back]) for (let i = 0; i < line.length - 1; i++) { const f = new Face(k, new V(line[i][0], 0, line[i][1]), new V(line[i + 1][0], 0, line[i + 1][1])); f.panel('brick', B, -0.03, f.length + 0.03, 3, 3.13, -0.1, 0.09).panel('brick', B, -0.02, f.length + 0.02, 0, 3, -0.1, 0.045) }
    // Four pointed windows in a row beside the gate; a long row of narrow arches towards the end tower.
    const [a, b] = s < 0 ? [front[2], front[3]] : [front[0], front[1]], f = new Face(k, new V(a[0], 0, a[1]), new V(b[0], 0, b[1])), g = new Face(k, new V(back[0][0], 0, back[0][1]), new V(back[1][0], 0, back[1][1]))
    const from = s < 0 ? 0.8 : 2.1
    for (let i = 0; i < 4; i++) {
      const p = f.at(from + (i + 0.5) * 0.7, 3.38, 0)
      k.plate('glass', PAINT.glass, shape([[-0.2, 0.05], ...ogive(0.2, 0.75, 0.14, 6), [0.2, 0.05]]), 0.02, p.x, p.y, p.z, f.turn).arch([0.2, 0.28, 0.35], 0.14, 0.75, 0, [0.1, 0.16], p.x, p.y, p.z, f.turn).box('white', W, p.x, p.y + 0.03, p.z, 0.7, 0.08, 0.3, f.turn)
    }
    const n = 11, step = 0.74, start = s < 0 ? g.length - 0.4 - n * step : 0.4
    for (let i = 0; i < n; i++) {
      const p = g.at(start + (i + 0.5) * step, 3.2, 0)
      k.arch([0.17, 0.25, 0.31], 0.32, 1.2, 0, [0.12, 0.2], p.x, p.y, p.z, g.turn).plate('glass', PAINT.glass, shape([[-0.17, 0], ...ogive(0.17, 1.2, 0.32, 6), [0.17, 0]]), 0.02, p.x, p.y, p.z, g.turn)
      const q = g.at(start + i * step, 3.2, 0.12)
      k.box('white', W, q.x, q.y + 0.65, q.z, 0.12, 1.3, 0.26, g.turn).box('white', W, q.x, q.y + 1.22, q.z, 0.2, 0.12, 0.34, g.turn)
    }

    // Round turret that hangs from the corner of the wall, on a foot of white rings.
    const tx = 0.38, tz = s * 12.2, r = 0.76
    for (let i = 0; i < 8; i++) { const h = 2.85 + i * 0.15, q = lerp(0.36, 0.88, i / 7); k.drum('white', W, tx, tz, h, h + 0.08, q * 0.94, q * 0.94, 28).drum('white', W, tx, tz, h + 0.08, h + 0.15, q * 1.04, q * 1.04, 28) }
    k.drum('soft', B, tx, tz, 4.05, 7.2, r, r, 40).peep(tx, tz, 7.12, 0.56, r + 0.02, 9, 0.22).spire(tx, tz, 7.74, 0.95, 4.35, { flare: 0.7, cap: 0.13, rod: 0.95 })
    for (const q of [-1, 1]) for (let i = 0; i < 5; i++) k.box('white', W, 0.28, 5 - i * 0.11, tz + q * 1.1, 0.7 - i * 0.05, 0.09, 0.8 - i * 0.1)
    k.box('brick', B, 0.35, 5.5, tz, 0.62, 0.95, 3.1).box('white', W, 0.1, 1.95, tz, 0.5, 0.34, 0.34).box('white', W, 0.1, 0.75, tz, 0.55, 0.62, 0.55).box('white', W, 0.05, 1.05, tz, 0.62, 0.09, 0.62)

    squareTower(k, 8, s * 24.1, s * -0.6, 0)
    // The wall runs on around a court behind the castle. Two more square towers and two slim round ones rise from it.
    const court = path([[9.2, 25.4], [16.5, 29.4], [29.3, 27.2], [38, 20]])
    k.bulwark(court, { y0: 0, band: 5.93, top: 7.28, thick: 0.6, out: 0.4, each: 0.6, wide: 0.2, drop: stepped(0.38, 0.8), step: 1.13 })
    squareTower(k, 17.6, s * 15.8, 0, 0.8)
    squareTower(k, 38, s * 21, 0, 0)
    const rz = s * 26.9
    k.drum('soft', B, 29.3, rz, 0, 13.1, 1.02, 1.02, 32).gallery(29.3, rz, 10.75, 1.02, 1.62, { sides: 12, holes: 1, tall: 0.55, ledge: 0.45, brackets: 1, drop: 0.7 })
    k.lathe('white', W, 29.3, rz, 12.5, [[1, 0], [1.14, 0.04], [1.14, 0.14], [1, 0.18]], 30).peep(29.3, rz, 13, 0.55, 1.08, 9, 0.24).spire(29.3, rz, 13.6, 1.4, 5.6, { flare: 0.5, cap: 0.13, rod: 1.1 })
    k.drum('soft', B, 16.5, s * 29.6, 0, 8, 1.15, 1.15, 30).lathe('white', W, 16.5, s * 29.6, 7.9, [[1.1, 0], [1.32, 0.05], [1.32, 0.2], [1.15, 0.24]], 28).lathe('tile', T, 16.5, s * 29.6, 8.12, [[1.36, 0], [1.28, 0.34], [0.95, 0.7], [0.45, 0.94], [0, 1]], 28)
  }
  // Flat roofs behind the parapets, and the wall that closes the court.
  k.prism('paving', PAINT.grey, [[0.9, -13.8], [6.2, -13.8], [6.2, 13.8], [0.9, 13.8]], 5.75, 5.9)
  for (const s of [-1, 1]) k.prism('paving', PAINT.grey, [[1.2, s * 13.8], [8, s * 22.4], [14, s * 25], [16, s * 24], [16, s * 9.4], [4.2, s * 9.4], [4.2, s * 13.8]], 5.72, 5.88)
  k.bulwark([[38, 20], [38, -20]], { y0: 0, band: 5.93, top: 7.28, thick: 0.6, out: 0.4, each: 0.6, wide: 0.2, drop: stepped(0.38, 0.8), step: 1.13 })
}

/**
 * Istana Anak-Anak Indonesia in its own frame: x runs into the castle, z to the
 * right for someone who faces the door, heights start at the forecourt. Sizes
 * were measured in a photograph of May 2025 whose camera position was solved
 * from the map; what stands behind the front follows older photographs.
 */
export function buildCastle(s: Surfaces, people: Visitor[], extra: Extra[]) {
  const k = new Works()
  portal(k)
  gateTowers(k)
  // The broad block stands five metres behind the door, so it was read too small as well.
  k.within(new THREE.Matrix4().makeScale(1.055, 1.055, 1.055).setPosition(2.53, -0.085, 0.6), () => keep(k))
  middle(k)
  // The watch towers stand level with the middle tower, a little deeper than they were first read.
  k.within(new THREE.Matrix4().makeScale(1.035, 1.035, 1.035).setPosition(1.5, -0.054, 0), () => watchTowers(k))
  walls(k)
  court(k, people, extra)
  hall(k)
  // Glazed brick keeps the colour of its joints: pale mortar low down, painted over higher up.
  const glazed = (seam: number, tone: string) => ({ color: `diffuseColor.rgb = mix(diffuseColor.rgb, ${tone} * (.75 + .5 * macro), arm.b * ${seam.toFixed(2)});`, rough: 'roughnessFactor = mix(roughnessFactor, .85, arm.b);' })
  const group = k.build({
    ...courtMaterials(s),
    brick: s.material('glazed', { size: 1.84, rough: 0.42, macro: 0.4, stain: 0.3, shine: 0.6, bump: 0.5, patch: glazed(0.6, 'vec3(.17,.112,.095)') }),
    mild: s.material('glazed', { size: 1.84, rough: 0.42, macro: 0.4, stain: 0.35, shine: 0.6, bump: 0.35, patch: glazed(0.3, 'vec3(.1,.05,.042)') }),
    soft: s.material('upright', { size: 1.84, rough: 0.36, macro: 0.4, stain: 0.35, shine: 0.75, bump: 0.2, patch: glazed(0.35, 'vec3(.055,.022,.018)') }),
    column: s.material('upright', { size: 1.84, rough: 0.3, macro: 0.35, stain: 0.3, shine: 0.75, bump: 0.35, patch: glazed(0.6, 'vec3(.045,.018,.015)') }),
    white: s.material('plaster', { macro: 0.3, stain: 0.45, rough: 0.8, bump: 0.6, patch: { color: `
      // Rain leaves grey runs and dark specks on the painted plaster.
      float run = vnoise(vec2(dot(vWp, skT) * 7., vWp.y * .55)) * vnoise(vec2(dot(vWp, skT) * 19., vWp.y * .9 + 4.)), spot = fbm(vWp.xy * 2.3 + vWp.z * 1.7);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.55, .54, .5), smoothstep(.34, .7, run) * .6 + smoothstep(.55, .85, spot) * .3);
      diffuseColor.rgb *= 1. - .35 * smoothstep(-.35, -.9, gn.y);` } }),
    tile: s.material('shingle', { macro: 0.25, stain: 0.2, rough: 0.72, bump: 0.7, shine: 0.6 }),
    paving: s.material('concrete', { macro: 0.5 }),
    steps: s.material('pavers', { size: 1.2, macro: 0.3, rough: 0.7 }),
    wood: s.plain(0.62, 0, { color: `{
      // Upright boards, worn pale near the ground.
      float h = vWp.y - ${(CASTLE.ground + 0.3).toFixed(2)}, across = -vWp.z * ${Math.cos(CASTLE.turn).toFixed(4)}, board = across / .185, grain = vnoise(vec2(across * 60., h * 1.3 + floor(board) * 7.)) * .6 + vnoise(vec2(across * 160., h * 3.)) * .4;
      diffuseColor.rgb *= (.62 + .62 * grain) * (.86 + .3 * hash1(vec2(floor(board), 3.))) * (1. - .55 * smoothstep(.06, .0, abs(fract(board) - .5) * -1. + .5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .115, .062), (1. - smoothstep(.05, 1.5, h + grain * .5)) * .55); }` }),
    pale: s.plain(0.6),
    rosy: s.material('plaster', { macro: 0.3, stain: 0.5, rough: 0.85 }),
    gold: s.plain(0.48, 0.2, { shine: '1.', color: 'float worn = fbm(vWp.xy * 1.9 + vWp.z * 1.3); diffuseColor.rgb *= mix(vec3(1.), vec3(.55, .5, .42), smoothstep(.5, .85, worn) * .7);' }),
    bronze: s.plain(0.5, 0.4),
    glass: s.plain(0.1, 0, { shine: '1.' }),
    dark: s.plain(0.6),
  })
  group.rotation.y = CASTLE.turn
  group.scale.setScalar(CASTLE.scale)
  group.position.copy(at(CASTLE.x, CASTLE.north, CASTLE.ground))
  return group
}
