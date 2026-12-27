import * as THREE from 'three'
import { lerp, random } from '../engine/shared'
import { Mason, line } from './build'
import type { Visitor } from './folk'
import type { Extra } from './forest'
import { at, type P2 } from './land'
import { beam } from './pavilion'
import type { Surfaces } from './surfaces'

/**
 * Bali: the split gate at the entrance, seen from the foot of its stairs.
 * The place comes from the map, the camera and all heights from a photograph
 * of 5 May 2025; its scale rests on the assumption that a step is 15 cm high.
 * The outlines of the curls are traced from it, their relief is our own
 * drawing in the same style. Sides that the photograph hides are estimates.
 *
 * Local frame: x to the east, z to the viewer in the south, y above the court.
 */
export const GATE = { x: 249.75, north: -116, court: 6.72, box: [222, -131, 278, -74] as [number, number, number, number] }
const FOOT = -2.12

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const STONE = c(0.235, 0.216, 0.18), PALE = c(0.42, 0.392, 0.33), DARK = c(0.125, 0.115, 0.096), ORANGE = c(0.56, 0.185, 0.062), GOLD = c(0.42, 0.24, 0.035), CEMENT = c(0.2, 0.197, 0.187), SLAB = c(0.075, 0.071, 0.07)

/** Height of the ground: a raised court, and a lawn that slopes down beside the stairs. */
export function baliGround(x: number, north: number) {
  const z = GATE.north - north, side = Math.abs(x - GATE.x)
  if (z < -1.2) return GATE.court - 0.06
  const slope = lerp(-0.32, FOOT, Math.min(1, Math.max(0, (z - 0.6) / 6.2)))
  return GATE.court + (side < 2.1 ? Math.min(slope, FOOT + 0.05) - 0.3 * Math.max(0, 1 - Math.max(0, z - 5) / 2) : slope)
}

/** Outlines in metres, seen from the front: [distance from the middle of the gate, height above the court]. */
const CURLS: Record<string, P2[]> = {
  wing: [[2.45, 3.18], [2.46, 3.38], [2.44, 3.52], [2.53, 3.54], [2.58, 3.65], [2.55, 3.79], [2.46, 3.78], [2.39, 3.76], [2.34, 3.85], [2.26, 3.92], [2.16, 3.93], [2.05, 3.9], [1.97, 3.81], [1.95, 3.68], [2.01, 3.6], [2.06, 3.65], [2.11, 3.63], [2.12, 3.55], [2.04, 3.46], [1.94, 3.38], [1.82, 3.29], [1.74, 3.18]],
  snail: [[2.4, 3.2], [2.56, 3.2], [2.65, 3.14], [2.68, 3.01], [2.66, 2.87], [2.59, 2.76], [2.48, 2.7], [2.44, 2.71], [2.48, 2.79], [2.48, 2.9], [2.38, 2.95]],
  ear3: [[2, 3.87], [2.03, 3.99], [1.97, 4.01], [2.03, 4.09], [2.08, 4.2], [2.06, 4.27], [2.01, 4.26], [1.96, 4.16], [1.9, 4.07], [1.83, 4], [1.75, 3.94], [1.64, 3.87]],
  ear2: [[1.85, 4.49], [1.85, 4.61], [1.79, 4.62], [1.85, 4.72], [1.86, 4.79], [1.82, 4.82], [1.78, 4.79], [1.75, 4.7], [1.69, 4.63], [1.61, 4.61], [1.5, 4.59], [1.49, 4.5]],
  ear1: [[1.55, 4.86], [1.52, 4.97], [1.52, 5.07], [1.46, 5.12], [1.39, 5.11], [1.35, 5.04], [1.28, 4.98], [1.21, 4.98], [1.3, 5.07], [1.37, 5.21], [1.36, 5.32], [1.29, 5.38], [1.2, 5.39], [1.14, 5.35], [1.12, 4.86]],
  shoulder: [[3.12, 2.39], [3.1, 2.47], [3.03, 2.49], [3.09, 2.59], [3.11, 2.73], [3.07, 2.81], [3.02, 2.82], [3, 2.75], [2.95, 2.65], [2.87, 2.59], [2.76, 2.66], [2.64, 2.61], [2.5, 2.55], [2.44, 2.4]],
  crest: [[-0.19, 0], [-0.2, 0.1], [-0.12, 0.15], [-0.16, 0.26], [-0.08, 0.3], [0, 0.42], [0.08, 0.3], [0.16, 0.26], [0.12, 0.15], [0.2, 0.1], [0.19, 0]],
  bloom: [[-0.5, 0], [-0.56, 0.24], [-0.43, 0.33], [-0.5, 0.56], [-0.31, 0.62], [-0.24, 0.84], [0, 1], [0.24, 0.84], [0.31, 0.62], [0.5, 0.56], [0.43, 0.33], [0.56, 0.24], [0.5, 0]],
  leaf: [[-0.1, 0], [-0.13, 0.08], [-0.07, 0.11], [-0.09, 0.19], [0, 0.29], [0.09, 0.19], [0.07, 0.11], [0.13, 0.08], [0.1, 0]],
}

/** A carved piece cut along an outline, with rounded edges. */
function carving(outline: P2[], m: number, thick: number, round = 0.035) {
  const s = new THREE.Shape(new THREE.SplineCurve(outline.map(([x, y]) => new THREE.Vector2(m * x, y))).getPoints(outline.length * 3))
  return new THREE.ExtrudeGeometry(s, { depth: thick - round * 2, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelOffset: -round, bevelSegments: 3 }).translate(0, 0, round - thick / 2)
}

/** Boulder-like bulge for figures: a ball with a chiselled surface. */
function lump(seed: number, rough = 0.07) {
  const g = new THREE.SphereGeometry(1, 22, 16), p = g.getAttribute('position') as THREE.BufferAttribute, v = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + rough * (Math.sin(v.x * 7 + seed) * Math.sin(v.y * 8 + seed * 2.3) + 0.6 * Math.sin(v.z * 13 + seed) * Math.sin(v.y * 15 - seed)); p.setXYZ(i, v.x * k, v.y * k, v.z * k) }
  g.computeVertexNormals()
  return g
}

/** Tools for a carved figure: every part is given in its own frame, looking to the viewer. */
function figure(k: Mason, m: number, o: THREE.Vector3, turn: number) {
  let n = 1
  const base = new THREE.Matrix4().makeRotationY(m * turn).setPosition(o), one = V(1, 1, 1)
  const place = (mat: string, color: THREE.Color, g: THREE.BufferGeometry, x: number, y: number, z: number, s: THREE.Vector3, r: THREE.Euler) => k.add(mat, g, color, base.clone().multiply(new THREE.Matrix4().compose(V(m * x, y, z), new THREE.Quaternion().setFromEuler(r), s)))
  return {
    ball: (x: number, y: number, z: number, sx: number, sy: number, sz: number, tilt = 0, color = STONE) => place('figure', color, lump(n++, 0.045), x, y, z, V(sx, sy, sz), new THREE.Euler(0, 0, m * tilt)),
    curl: (x: number, y: number, z: number, r: number, w: number, t = 0) => place('figure', STONE, new THREE.TorusGeometry(r, w, 8, 18), x, y, z, one, new THREE.Euler(0, m * t, 0)),
    tooth: (x: number, y: number, z: number, h: number, up = false) => place('stone', PALE, new THREE.ConeGeometry(h * 0.3, h, 7), x, y, z, one, new THREE.Euler(up ? 0 : Math.PI, 0, 0)),
    /** Flame-shaped leaf; `turn` is its direction around the figure and `lean` tips it outwards. */
    flame: (x: number, y: number, z: number, w: number, h: number, t = 0, lean = 0) => place('carved', STONE, carving(CURLS.leaf, 1, 0.09, 0.02), x, y, z, V(w / 0.26, h / 0.29, 0.75), new THREE.Euler(lean, m * t, 0, 'YXZ')),
    strand: (points: number[][], r: number) => k.add('figure', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => V(m * x, y, z))), 26, r, 8), STONE, base),
    turned: (profile: P2[], y: number, z = 0) => k.lathe('figure', STONE, o.x, o.z + z, o.y + y, profile, 22),
    pit: (x: number, y: number, z: number, sx: number, sy: number, sz: number) => place('dark', c(0.016, 0.014, 0.012), new THREE.SphereGeometry(1, 14, 10), x, y, z, V(sx, sy, sz), new THREE.Euler()),
  }
}

/** Guardian with a club: a mane of flames, bulging eyes and heavy legs. 1.2 m tall. */
function guardian(k: Mason, m: number, o: THREE.Vector3) {
  const { ball, curl, tooth, flame, strand, pit, turned } = figure(k, m, o, -0.25)
  ball(0, 0.05, 0, 0.22, 0.06, 0.19)
  for (const s of [-1, 1]) { ball(s * 0.115, 0.24, 0.04, 0.075, 0.2, 0.1, s * -0.12); ball(s * 0.12, 0.41, 0.06, 0.085, 0.12, 0.11, s * 0.2); ball(s * 0.125, 0.07, 0.11, 0.065, 0.045, 0.12) }
  ball(0, 0.56, 0.02, 0.15, 0.17, 0.13); ball(0, 0.49, 0.09, 0.115, 0.1, 0.09)
  for (let i = 0; i < 4; i++) strand([[-0.15, 0.46 - i * 0.035, 0.1], [0, 0.42 - i * 0.055, 0.17], [0.15, 0.46 - i * 0.035, 0.1]], 0.014)
  flame(0, 0.44, 0.17, 0.14, 0.34, 0, Math.PI - 0.12)
  for (const s of [-1, 1]) { ball(s * 0.175, 0.65, 0.01, 0.06, 0.11, 0.07, s * 0.35); ball(s * 0.17, 0.52, 0.11, 0.045, 0.05, 0.11, s * -0.4); curl(s * 0.185, 0.6, 0.02, 0.066, 0.013, 0.4) }
  ball(0.03, 0.6, 0.2, 0.028, 0.23, 0.028, 0.32); ball(0.105, 0.81, 0.2, 0.05, 0.085, 0.05, 0.32)
  ball(0, 0.85, 0.03, 0.115, 0.12, 0.115); ball(0, 0.81, 0.13, 0.07, 0.045, 0.055); ball(0, 0.855, 0.15, 0.03, 0.035, 0.03); pit(0, 0.775, 0.135, 0.062, 0.018, 0.05); ball(0, 0.745, 0.12, 0.06, 0.025, 0.05)
  for (const s of [-1, 1]) { ball(s * 0.052, 0.895, 0.12, 0.031, 0.03, 0.026, 0, PALE); strand([[s * 0.01, 0.905, 0.15], [s * 0.05, 0.94, 0.14], [s * 0.1, 0.915, 0.1]], 0.012); tooth(s * 0.036, 0.77, 0.17, 0.035); for (let i = 0; i < 4; i++) flame(s * (0.115 + i * 0.012), 0.66 + i * 0.075, 0, 0.1, 0.15, s * 0.5, s * 0 - 0.1); strand([[s * 0.1, 0.9, 0], [s * 0.16, 0.78, 0.02], [s * 0.13, 0.64, 0.06]], 0.024) }
  for (const [y, r, n, h] of [[0.95, 0.125, 9, 0.12], [1.02, 0.095, 7, 0.11], [1.09, 0.06, 5, 0.1]]) for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 3.7; flame(Math.sin(a) * r, y, Math.cos(a) * r, 0.085, h, a, 0.16) }
  turned([[0.13, 0], [0.135, 0.03], [0.1, 0.06], [0.105, 0.11], [0.07, 0.14], [0.07, 0.19], [0.035, 0.22], [0.03, 0.27], [0, 0.3]], 0.93)
}

/** Crowned serpent on a pillar at the foot of the stairs; its mane hangs down along the pillar. */
function serpent(k: Mason, m: number, o: THREE.Vector3) {
  const { ball, curl, tooth, flame, strand, pit, turned } = figure(k, m, o, 0.12)
  // Neck with belly scales, and strands of the mane on both sides.
  ball(0, -0.25, 0.02, 0.2, 0.5, 0.17)
  for (let i = 0; i < 9; i++) strand([[-0.15, -0.6 + i * 0.075, 0.1], [0, -0.635 + i * 0.075, 0.215 - Math.abs(i - 5) * 0.006], [0.15, -0.6 + i * 0.075, 0.1]], 0.024)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) strand([[s * (0.15 + i * 0.012), 0.34 - i * 0.05, 0.1 - i * 0.06], [s * (0.25 + i * 0.012), 0.12 - i * 0.03, 0.14 - i * 0.07], [s * (0.2 + i * 0.016), -0.16, 0.16 - i * 0.07], [s * (0.25 + i * 0.01), -0.42, 0.13 - i * 0.06], [s * (0.2 + i * 0.012), -0.66 + i * 0.03, 0.17 - i * 0.07]], 0.03)
    for (let i = 0; i < 3; i++) curl(s * (0.235 - i * 0.01), -0.62 + i * 0.24, 0.12, 0.05, 0.02, s * 0.7)
  }
  curl(0, -0.02, 0.215, 0.065, 0.018); flame(0, -0.08, 0.215, 0.12, 0.2, 0, Math.PI - 0.05)
  // Head with an open mouth, round eyes and leaf-shaped ears.
  ball(0, 0.3, 0.02, 0.195, 0.17, 0.19); ball(0, 0.32, 0.24, 0.135, 0.07, 0.17); ball(0, 0.385, 0.375, 0.075, 0.05, 0.05); ball(0, 0.11, 0.2, 0.115, 0.036, 0.14); pit(0, 0.2, 0.22, 0.112, 0.07, 0.14); ball(0, 0.165, 0.29, 0.045, 0.014, 0.1)
  for (const s of [-1, 1]) {
    ball(s * 0.125, 0.41, 0.17, 0.06, 0.058, 0.055, 0, PALE); curl(s * 0.13, 0.41, 0.185, 0.064, 0.014, s * 0.45); strand([[s * 0.03, 0.45, 0.24], [s * 0.12, 0.5, 0.21], [s * 0.21, 0.45, 0.12]], 0.02); pit(s * 0.035, 0.395, 0.415, 0.014, 0.012, 0.014)
    for (let i = 0; i < 6; i++) { tooth(s * (0.03 + i * 0.017), 0.245, 0.39 - i * 0.05, 0.055); if (i < 5) tooth(s * (0.03 + i * 0.016), 0.16, 0.33 - i * 0.045, 0.04, true) }
    strand([[s * 0.13, 0.33, 0.3], [s * 0.19, 0.27, 0.2], [s * 0.2, 0.16, 0.12]], 0.024); curl(s * 0.2, 0.2, 0.12, 0.052, 0.02, s * 0.9); flame(s * 0.215, 0.27, 0, 0.15, 0.27, s * 0.9, 0.2)
  }
  // Three rings of flames around a turned crown.
  for (const [y, r, n, h] of [[0.47, 0.185, 11, 0.15], [0.57, 0.15, 9, 0.14], [0.67, 0.11, 7, 0.13]]) for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 4; flame(Math.sin(a) * r, y, Math.cos(a) * r, 0.11, h, a, 0.2) }
  turned([[0.19, 0], [0.2, 0.05], [0.16, 0.08], [0.165, 0.14], [0.12, 0.18], [0.125, 0.25], [0.085, 0.29], [0.09, 0.35], [0.055, 0.38], [0.06, 0.43], [0.03, 0.46], [0.028, 0.53], [0, 0.56]], 0.42)
}

/** Lying beast that carries the corner of the base. */
function beast(k: Mason, m: number, o: THREE.Vector3) {
  const { ball, curl, tooth, flame, strand, pit } = figure(k, m, o, 0.1)
  ball(0.1, 0.3, 0, 0.42, 0.24, 0.22); ball(-0.3, 0.38, 0.1, 0.18, 0.2, 0.19); ball(-0.33, 0.35, 0.27, 0.12, 0.06, 0.1); ball(-0.33, 0.2, 0.25, 0.1, 0.035, 0.09); pit(-0.33, 0.27, 0.26, 0.1, 0.045, 0.09)
  for (const s of [-1, 1]) { ball(-0.33 + s * 0.08, 0.45, 0.25, 0.038, 0.036, 0.03, 0, PALE); strand([[-0.33 + s * 0.02, 0.47, 0.29], [-0.33 + s * 0.08, 0.5, 0.27], [-0.33 + s * 0.14, 0.46, 0.2]], 0.014); for (let i = 0; i < 4; i++) tooth(-0.33 + s * (0.02 + i * 0.022), 0.295, 0.355 - i * 0.02, 0.045) }
  for (const [x, t] of [[-0.44, 0.45], [0.02, -0.5], [0.46, -0.55]]) { ball(x, 0.2, 0.17, 0.08, 0.24, 0.09, t); ball(x + t * 0.25, 0.04, 0.24, 0.1, 0.05, 0.12); curl(x, 0.36, 0.21, 0.06, 0.02) }
  for (let i = 0; i < 7; i++) flame(-0.42 + i * 0.075, 0.5 - Math.abs(i - 2) * 0.012, 0.06, 0.12, 0.16, 0, 0.15)
  for (let i = 0; i < 4; i++) strand([[-0.12 + i * 0.13, 0.52, 0.08], [-0.08 + i * 0.13, 0.36, 0.22], [-0.14 + i * 0.13, 0.18, 0.2]], 0.026)
}

/** One half of the gate. `m` is -1 for the western half and 1 for the eastern one, which mirrors it. */
function half(k: Mason, m: number) {
  const D = 1.7, IN = 0.97, mid = -D / 2
  const block = (mat: string, color: THREE.Color, x0: number, x1: number, y0: number, y1: number, inset = 0, out = 0) => k.box(mat, color, m * (x0 + x1) / 2, (y0 + y1) / 2, mid + out / 2, x1 - x0, y1 - y0, D - inset * 2 + out)
  // Little teeth under every cornice, on the front, the back and the outer side.
  const teeth = (x0: number, x1: number, y: number, inset: number, h = 0.055) => {
    const z = D / 2 - inset + 0.022
    for (let x = x0; x < x1; x += 0.058) for (const s of [-1, 1]) k.box('stone', PALE, m * x, y, mid + s * z, 0.03, h, 0.05)
    for (let u = -z; u < z; u += 0.058) k.box('stone', PALE, m * (x1 + 0.02), y, mid + u, 0.05, h, 0.03)
  }
  const cornice = (x1: number, y0: number, y1: number, inset: number) => {
    const h = y1 - y0
    block('stone', DARK, IN + 0.02, x1 - 0.16, y0 - 0.02, y0 + h * 0.3, inset + 0.1)
    teeth(IN + 0.05, x1 - 0.1, y0 + h * 0.36, inset + 0.05)
    block('stone', STONE, IN - 0.03, x1 - 0.06, y0 + h * 0.46, y0 + h * 0.6, inset + 0.03)
    block('carved', STONE, IN - 0.05, x1, y0 + h * 0.6, y1 - 0.025, inset)
    block('stone', PALE, IN - 0.065, x1 + 0.018, y1 - 0.03, y1, inset - 0.018)
    // Carved flames stand on the edge, high at the corners and low in between; fans hang below the corners.
    const n = Math.max(3, Math.round((x1 - IN) / 0.2)), turn = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI)
    for (const s of [-1, 1]) {
      const z = mid + s * (D / 2 - inset + 0.03)
      for (let i = 0; i <= n; i++) {
        const end = i === 0 || i === n, big = end ? 1 : i % 2 ? 0.62 : 0.84, x = lerp(IN + 0.06, x1 - 0.07, i / n)
        k.add('carved', carving(CURLS.bloom, 1, 0.13, 0.02), STONE, new THREE.Matrix4().compose(V(m * x, y0 + h * 0.55, z), new THREE.Quaternion(), V(0.2 * (0.7 + 0.45 * big), (h * 0.44 + 0.1) * big, 1)))
        if (end) k.add('carved', carving(CURLS.bloom, 1, 0.12, 0.02), STONE, new THREE.Matrix4().compose(V(m * (x - (i ? 0.05 : -0.03)), y0 + h * 0.52, z - s * 0.03), turn, V(0.17, h * 0.62, 1)))
      }
    }
    for (let u = -D / 2 + inset + 0.15; u < D / 2 - inset; u += 0.24) k.add('carved', carving(CURLS.bloom, 1, 0.11, 0.02), STONE, new THREE.Matrix4().compose(V(m * (x1 + 0.01), y0 + h * 0.55, mid + u), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2), V(0.2, h * 0.44 + 0.06, 1)))
  }
  const curls = (name: string, inset: number, thick = 0.26) => { for (const s of [-1, 1]) k.add('carved', carving(CURLS[name], m, thick), STONE, new THREE.Matrix4().makeTranslation(0, 0, mid + s * (D / 2 - inset - thick / 2))) }
  // Tall shaft: smooth pillar at the opening, a field of bricks, stepped blocks along it.
  block('blocks', PALE, IN, 1.34, -0.7, 2.72, 0.02)
  block('stone', STONE, 1.34, 2.1, -0.7, 2.72, 0.12)
  for (const s of [-1, 1]) {
    k.box('brick', ORANGE, m * 1.66, 2, mid + s * (D / 2 - 0.1), 0.56, 1.08, 0.06).box('brick', ORANGE, m * 2.32, 1.72, mid + s * 0.63, 0.44, 0.8, 0.06)
    for (let i = 0; i < 8; i++) k.box('blocks', PALE, m * (1.98 + (i % 2) * 0.035), 1.5 + i * 0.13, mid + s * (D / 2 - 0.08), 0.13 + (i % 2) * 0.07, 0.122, 0.07).box('blocks', PALE, m * (2.09 + (i % 2) * 0.03), 1.38 + i * 0.1, mid + s * 0.655, 0.1 + (i % 2) * 0.06, 0.094, 0.06)
    k.box('stone', PALE, m * 1.64, 2.57, mid + s * (D / 2 - 0.08), 0.64, 0.07, 0.07).box('stone', PALE, m * 1.64, 1.43, mid + s * (D / 2 - 0.08), 0.64, 0.07, 0.07)
  }
  cornice(2.5, 2.66, 3.22, 0)
  curls('wing', 0.02, 0.34); curls('snail', -0.04, 0.3)
  // Upper storeys, each one smaller and set back, with a carved panel in the middle.
  const storey = (x1: number, y0: number, y1: number, inset: number) => {
    block('blocks', PALE, IN, x1, y0, y1, inset)
    // A dark niche with blocks stacked in the shape of a cross.
    for (const s of [-1, 1]) for (const [w, h, o] of [[0.74, 0.84, 0.012], [0.62, 0.2, 0.05], [0.44, 0.46, 0.065], [0.24, 0.72, 0.08]]) k.box('stone', o > 0.04 ? PALE : c(0.05, 0.045, 0.036), m * (x1 + IN) / 2, (y0 + y1) / 2, mid + s * (D / 2 - inset + o / 2), (x1 - IN) * w, (y1 - y0) * h, o)
  }
  storey(1.78, 3.2, 3.62, 0.22); cornice(2, 3.58, 3.9, 0.12); curls('ear3', 0.13, 0.24)
  storey(1.63, 3.88, 4.32, 0.32); cornice(1.84, 4.28, 4.6, 0.23); curls('ear2', 0.24, 0.22)
  storey(1.43, 4.58, 4.78, 0.42); cornice(1.51, 4.74, 4.97, 0.34); curls('ear1', 0.38, 0.22)
  block('blocks', PALE, 1, 1.15, 4.95, 5.44, 0.52); block('stone', STONE, 0.99, 1.2, 5.4, 5.55, 0.48); block('stone', PALE, 0.97, 1.23, 5.55, 5.61, 0.45); block('stone', STONE, 1, 1.18, 5.61, 5.69, 0.5); block('stone', DARK, 0.99, 1.11, 5.69, 5.77, 0.56)
  // Ears on the flat side of the opening.
  for (const [y, h] of [[4.1, 0.34], [3.42, 0.3], [2.35, 0.42], [0.72, 0.36], [5.05, 0.22]]) for (const z of [-0.35, -1.35]) k.add('carved', carving(CURLS.leaf, 1, 0.09, 0.02), STONE, new THREE.Matrix4().compose(V(m * (IN - 0.035), y - h / 2, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2), V(h * 2.6, h * 3.4, 1)))

  // Shoulder beside the shaft.
  k.box('stone', STONE, m * 2.32, 1.5, mid, 0.56, 1.4, 1.2)
  const shoulder = (x1: number, y0: number, y1: number, d: number, mat = 'stone', color = STONE) => k.box(mat, color, m * (2.02 + x1) / 2, (y0 + y1) / 2, mid, x1 - 2.02, y1 - y0, d)
  shoulder(2.72, 2.12, 2.2, 1.34, 'stone', DARK); shoulder(2.86, 2.29, 2.33, 1.5); shoulder(3.02, 2.33, 2.44, 1.62, 'carved'); shoulder(3.04, 2.44, 2.47, 1.66, 'stone', PALE)
  for (let x = 2.1; x < 2.85; x += 0.058) for (const s of [-1, 1]) k.box('stone', PALE, m * x, 2.25, mid + s * 0.72, 0.03, 0.055, 0.05)
  for (const s of [-1, 1]) {
    k.add('carved', carving(CURLS.shoulder, m, 0.26), STONE, new THREE.Matrix4().makeTranslation(0, 0, mid + s * 0.68))
    for (const [x, y, w] of [[2.84, 2.2, 0.8], [2.12, 2.18, 1.1], [2.5, 2.3, 0.7]]) k.add('carved', carving(CURLS.leaf, 1, 0.1, 0.02), STONE, new THREE.Matrix4().compose(V(m * x, y, mid + s * 0.82), new THREE.Quaternion(), V(w, w, 1)))
    k.add('carved', carving(CURLS.crest, 1, 0.2), STONE, new THREE.Matrix4().compose(V(m * 2.82, 1.3, mid + s * 0.66), new THREE.Quaternion(), V(1, 1, 1)))
  }
  // Base with heavy mouldings.
  const base = (x0: number, x1: number, y0: number, y1: number, d: number, mat = 'stone', color = STONE) => k.box(mat, color, m * (x0 + x1) / 2, (y0 + y1) / 2, mid, x1 - x0, y1 - y0, d)
  base(1.3, 3.02, 1.3, 1.42, 1.9); base(1.3, 3.36, 1.1, 1.3, 2.1, 'stone', DARK); base(1.3, 3.2, 0.98, 1.1, 2); base(1.3, 3.08, 0.6, 0.98, 1.84, 'blocks', PALE); base(1.3, 3.3, 0.46, 0.6, 2); base(1.3, 3.5, 0.02, 0.1, 2.9); base(1.3, 3.42, -1.1, 0.02, 2.76, 'blocks', DARK)
  beast(k, m, V(m * 2.72, 0.1, 0.3))
  // Block with the guardian in front of the shaft.
  k.box('blocks', STONE, m * 1.5, 0.62, 0.12, 0.44, 1.4, 0.5).box('carved', STONE, m * 1.5, 1.36, 0.14, 0.52, 0.1, 0.58).box('stone', PALE, m * 1.5, 1.42, 0.14, 0.56, 0.03, 0.62).box('stone', DARK, m * 1.5, 1.28, 0.13, 0.48, 0.06, 0.54)
  guardian(k, m, V(m * 1.5, 1.43, 0.13))
  // Sloping parapet with the body of the serpent on it, and the pillar with its head.
  const side = new THREE.Shape(([[0.36, 1.18], [1.36, 0.5], [2.1, 0.2], [2.1, -1.2], [0.36, -1.2]] as P2[]).map(([z, y]) => new THREE.Vector2(-z, y)))
  k.add('blocks', new THREE.ExtrudeGeometry(side, { depth: 0.24, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }).rotateY(Math.PI / 2).translate(-0.12, 0, 0), STONE, new THREE.Matrix4().makeTranslation(m * 1.38, 0, 0))
  // Red band along the foot of the parapet, on the side of the steps.
  const band = new THREE.Shape(([[0.2, 0.17], [2.08, -0.5], [2.08, -0.62], [0.2, 0.03]] as P2[]).map(([z, y]) => new THREE.Vector2(-z, y)))
  k.add('brick', new THREE.ExtrudeGeometry(band, { depth: 0.05, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.025, 0, 0), ORANGE.clone().multiplyScalar(0.5), new THREE.Matrix4().makeTranslation(m * 1.252, 0, 0))
  const body = new THREE.CatmullRomCurve3([V(m * 1.42, 1.22, 0.2), V(m * 1.4, 1.3, 0.42), V(m * 1.4, 1.02, 0.62), V(m * 1.4, 1.08, 0.86), V(m * 1.42, 0.76, 1.06), V(m * 1.46, 0.86, 1.28), V(m * 1.62, 0.9, 1.42)])
  k.add('figure', new THREE.TubeGeometry(body, 60, 0.115, 12), STONE)
  for (let i = 0; i < 16; i++) { const p = body.getPoint((i + 0.5) / 16), t = body.getTangent((i + 0.5) / 16); k.add('figure', new THREE.TorusGeometry(0.118, 0.018, 7, 20), STONE, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), t), V(1, 1, 1))); if (i % 2) k.add('carved', carving(CURLS.leaf, 1, 0.07, 0.015), STONE, new THREE.Matrix4().compose(p.clone().add(V(0, 0.08, 0)), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2), V(0.7, 0.55, 1))) }
  const px = m * 1.72, pz = 1.5
  k.box('blocks', STONE, px, 0.06, pz, 0.46, 1.24, 0.42).box('carved', STONE, px, 0.62, pz, 0.52, 0.12, 0.48).box('stone', DARK, px, -0.5, pz, 0.6, 0.08, 0.56).box('stone', PALE, px, -0.6, pz, 0.7, 0.12, 0.64).box('stone', STONE, px, -0.72, pz, 0.6, 0.14, 0.56).box('blocks', DARK, px, -1.1, pz, 0.78, 0.66, 0.74).box('blocks', DARK, m * 2.4, -0.98, pz + 0.05, 0.7, 0.62, 0.5)
  serpent(k, m, V(px, 0.68, pz))
  // Wall of the court, with panels, a cap and small crests.
  const wall = (x0: number, x1: number, top: number) => {
    k.box('blocks', STONE, m * (x0 + x1) / 2, (top - 1.4) / 2 - 0.2, mid, x1 - x0, top + 1, 0.4).box('stone', DARK, m * (x0 + x1) / 2, top - 0.16, mid, x1 - x0 + 0.06, 0.1, 0.56).box('stone', STONE, m * (x0 + x1) / 2, top - 0.07, mid, x1 - x0 + 0.1, 0.1, 0.68).box('stone', PALE, m * (x0 + x1) / 2, top, mid, x1 - x0 + 0.06, 0.05, 0.6)
    for (let x = x0 + 0.4; x < x1; x += 0.62) k.add('carved', carving(CURLS.leaf, 1, 0.16, 0.03), STONE, new THREE.Matrix4().compose(V(m * x, top + 0.02, mid), new THREE.Quaternion(), V(0.9, 0.62, 1)))
  }
  wall(3, 4.4, 1.74); wall(4.4, 15, 1.1)
  k.add('carved', carving(CURLS.crest, 1, 0.26), STONE, new THREE.Matrix4().makeTranslation(m * 3.24, 1.74, mid)); k.add('carved', carving(CURLS.crest, 1, 0.26), STONE, new THREE.Matrix4().makeTranslation(m * 4.3, 1.74, mid))
  for (let x = 4.8; x < 15; x += 1.5) k.box('carved', PALE, m * (x + 0.5), 0.42, mid + 0.21, 1.1, 0.5, 0.05).box('stone', STONE, m * (x - 0.2), 0.4, mid + 0.2, 0.22, 1.3, 0.12)
}

/** Stairs: six narrow steps between the serpents, a landing, nine wide steps between sloping kerbs. */
function stairs(k: Mason) {
  const rnd = random(9), span = (a: number, b: number) => a + (b - a) * rnd()
  // Every edge is worn: a pale line of short pieces, and dry leaves lie in the corners.
  const worn = (z: number, y: number, w: number) => { for (let x = -w / 2; x < w / 2 - 0.1;) { const l = Math.min(span(0.12, 0.6), w / 2 - x), t = span(0.012, 0.03); if (rnd() < 0.5) k.box('step', c(0.19, 0.175, 0.15).multiplyScalar(span(0.55, 0.9)), x + l / 2, y - 0.004, z + 0.031 - t / 2, l * 0.97, 0.011, t); x += l } }
  const litter = (n: number, z0: number, z1: number, y: number, w: number) => {
    for (let i = 0; i < n; i++) {
      const g = new THREE.PlaneGeometry(span(0.035, 0.085), span(0.018, 0.034), 3, 1), p = g.getAttribute('position')
      for (let j = 0; j < p.count; j++) { const u = p.getX(j) * 22; p.setZ(j, 0.006 * u * u); p.setY(j, p.getY(j) * (1 - Math.min(1, Math.abs(u) ** 3))) }
      g.computeVertexNormals()
      const edge = rnd() < 0.55, x = (edge ? (rnd() < 0.5 ? -1 : 1) * lerp(1, 0.72, rnd() ** 1.5) : span(-1, 1)) * w / 2
      k.add('leaf', g, c(0.3, 0.17, 0.05).lerp(c(0.13, 0.075, 0.03), rnd()), new THREE.Matrix4().compose(V(x, y + 0.004, lerp(z0, z1, rnd() ** (edge ? 1 : 1.6))), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + span(-0.15, 0.15), 0, span(0, 6.3))), V(1, 1, 1)))
    }
  }
  const step = (z: number, y: number, w: number, tread: number, rise: number) => { worn(z, y, w); litter(w > 3 ? 7 : 4, z - tread + 0.05, z, y, w); return slab(z, y, w, tread, rise) }
  const slab = (z: number, y: number, w: number, tread: number, rise: number) => k.box('step', SLAB, 0, y - 0.045, z - tread / 2 + 0.03, w, 0.09, tread + 0.06).box('riser', c(0.2, 0.178, 0.135), 0, y - rise / 2 - 0.03, z - tread / 2, w - 0.02, rise, tread)
  k.box('step', SLAB, 0, -0.045, -1.2, 1.96, 0.09, 3.1)
  for (let i = 0; i < 6; i++) step(0.33 + i * 0.35, -i * 0.126, 2.46, 0.4, 0.126)
  k.box('step', SLAB, 0, -0.801, 2.7, 3.94, 0.09, 1.26).box('riser', c(0.2, 0.178, 0.135), 0, -1, 2.68, 3.92, 0.32, 1.24)
  worn(3.3, -0.756, 3.94); litter(26, 2.1, 3.3, -0.756, 3.94)
  for (let i = 1; i < 10; i++) step(3.32 + i * 0.41, -0.756 - i * 0.15, 3.94, 0.45, 0.15)
  for (const m of [-1, 1]) {
    const s = new THREE.Shape(([[1.9, -0.42], [3.05, -0.42], [7.2, -1.95], [7.2, -2.6], [1.9, -2.6]] as P2[]).map(([z, y]) => new THREE.Vector2(-z, y)))
    k.add('kerb', new THREE.ExtrudeGeometry(s, { depth: 0.32, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }).rotateY(Math.PI / 2).translate(-0.16, 0, 0), CEMENT, new THREE.Matrix4().makeTranslation(m * 2.13, 0, 0))
  }
}

/** Temple gate at the far side of the court: tiled roof with raised corners, gilded door, brick fields. */
function temple(k: Mason, X: number, Z: number, s: number) {
  const b = (mat: string, color: THREE.Color, x: number, y0: number, y1: number, w: number, d: number, o = 0) => k.box(mat, color, X + x * s, (y0 + y1) / 2 * s, Z + o * s, w * s, (y1 - y0) * s, d * s)
  for (let i = 0; i < 4; i++) b('step', DARK, 0, i * 0.2, i * 0.2 + 0.2, 2.6 - i * 0.2, 1.2, 2 - i * 0.3)
  b('stone', STONE, 0, 0, 0.9, 5.6, 2.6); b('carved', STONE, 0, 0.9, 1.1, 5.2, 2.3)
  for (const [w, y0, y1, d] of [[4.3, 1.1, 2.2, 1.9], [3.7, 2.2, 3.3, 1.7], [3.2, 3.3, 4.9, 1.5]]) { b('stone', STONE, 0, y0, y1, w, d); b('carved', STONE, 0, y1 - 0.16, y1 + 0.06, w + 0.3, d + 0.3); b('stone', PALE, 0, y1 + 0.06, y1 + 0.1, w + 0.36, d + 0.36); for (const m of [-1, 1]) { b('brick', ORANGE, m * (w / 2 - 0.42), y0 + 0.2, y1 - 0.24, 0.5, d + 0.04); k.add('carved', carving(CURLS.crest, 1, 0.3), STONE, new THREE.Matrix4().compose(V(X + m * (w / 2 + 0.02) * s, (y1 + 0.1) * s, Z + (d / 2) * s), new THREE.Quaternion(), V(1.5 * s, 1.6 * s, 1))) } }
  b('brick', ORANGE, 0, 3.4, 4.6, 2.5, 1.56)
  // Door under a round arch, with a guardian face above it.
  b('stone', DARK, 0, 0.9, 3.1, 1.6, 2.1); b('gold', GOLD, 0, 0.95, 2.85, 0.95, 2.16); b('dark', c(0.02, 0.014, 0.01), 0, 0.95, 2.85, 0.03, 2.2)
  for (const m of [-1, 1]) { b('carved', STONE, m * 0.66, 0.9, 3.1, 0.3, 2.3); k.add('figure', lump(5), STONE, new THREE.Matrix4().compose(V(X + m * 1.05 * s, 1.75 * s, Z + 1.15 * s), new THREE.Quaternion(), V(0.24 * s, 0.6 * s, 0.24 * s))) }
  const f = figure(k, 1, V(X, 3.6 * s, Z + 0.95 * s), 0)
  f.ball(0, 0, 0, 0.55 * s, 0.42 * s, 0.25 * s); for (const m of [-1, 1]) { f.ball(m * 0.2 * s, 0.12 * s, 0.2 * s, 0.11 * s, 0.1 * s, 0.08 * s); for (let i = 0; i < 6; i++) f.curl(m * (0.5 + i * 0.09) * s, (0.1 - i * 0.13) * s, 0.05, 0.13 * s, 0.045 * s) } for (let i = 0; i < 7; i++) f.ball((i - 3) * 0.13 * s, (0.55 - Math.abs(i - 3) * 0.07) * s, 0.02, 0.07 * s, 0.17 * s, 0.07 * s)
  k.add('carved', carving(CURLS.crest, 1, 0.3), STONE, new THREE.Matrix4().compose(V(X, 3.9 * s, Z + 0.95 * s), new THREE.Quaternion(), V(3 * s, 2.4 * s, 1)))
  // Gilded frieze and roof.
  b('gold', GOLD, 0, 4.95, 5.2, 3.7, 1.95); b('stone', DARK, 0, 5.2, 5.34, 4, 2.3); for (let x = -1.8; x <= 1.8; x += 0.2) k.add('gold', carving(CURLS.leaf, 1, 0.05, 0.01), GOLD, new THREE.Matrix4().compose(V(X + x * s, 4.98 * s, Z + 1 * s), new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI), V(0.8 * s, 0.9 * s, 1)))
  const eave = (u: number, v: number) => { const x = u * 2.62, z = v * 1.75, up = 0.42 * Math.abs(u) ** 7 * Math.abs(v) ** 7; return V(X + x * s, (5.36 + up) * s, Z + z * s) }
  const ringAt = (w: number, d: number, y: number) => ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as P2[]).map(([u, v]) => V(X + u * w * s, y * s, Z + v * d * s)), upper = ringAt(1.25, 0.55, 6.15), corner: P2[] = [[-1, 1], [1, 1], [1, -1], [-1, -1]]
  for (let i = 0; i < 4; i++) {
    const a = corner[i], e = corner[(i + 1) % 4], out = V(X + (a[0] + e[0]) * 20, 40, Z + (a[1] + e[1]) * 20), low = line(24, (t) => eave(lerp(a[0], e[0], t), lerp(a[1], e[1], t))), high = line(24, (t) => upper[i].clone().lerp(upper[(i + 1) % 4], t)), mid = low.map((p, j) => p.clone().lerp(high[j], 0.5).add(V(0, -0.09 * s, 0)))
    sheetOf(k, 'tiles', c(0.055, 0.056, 0.062), [high, mid, low], out); sheetOf(k, 'stone', DARK, [high, mid, low].map((r) => r.map((p) => p.clone().add(V(0, -0.1 * s, 0)))), out, true)
    for (let j = 0; j < 24; j++) beam(k, 'stone', STONE, low[j], low[j + 1], 0.13 * s, 0.05 * s)
    beam(k, 'carved', STONE, upper[i], eave(a[0], a[1]), 0.16 * s, 0.13 * s)
    k.add('carved', carving(CURLS.ear2.map(([x, y]) => [x - 1.68, y - 4.5]), 1, 0.12, 0.03), STONE, new THREE.Matrix4().compose(eave(a[0], a[1]), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(-a[1], a[0])), V(1.9 * s, 1.7 * s, 1)))
  }
  const top: [number, number][] = [[1.25, 6.15], [0.86, 6.62], [0.62, 6.85]]
  for (let i = 0; i < 2; i++) { const g = new THREE.CylinderGeometry(top[i + 1][0] * s * 1.3, top[i][0] * s * 1.35, (top[i + 1][1] - top[i][1]) * s, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.5); k.add('tiles', g.toNonIndexed(), c(0.055, 0.056, 0.062), new THREE.Matrix4().makeTranslation(X, (top[i][1] + top[i + 1][1]) / 2 * s, Z)) }
  b('carved', STONE, 0, 6.8, 7, 1.5, 0.8); k.add('carved', carving(CURLS.crest, 1, 0.5), STONE, new THREE.Matrix4().compose(V(X, 6.95 * s, Z), new THREE.Quaternion(), V(3.4 * s, 2.5 * s, 1)))
  for (const m of [-1, 1]) for (let i = 0; i < 3; i++) f.curl(m * (0.42 + i * 0.1) * s, (3.55 + i * -0.12) * s, -0.95 * s, 0.17 * s, 0.06 * s)
  // Low wall on both sides, with pillars.
  for (const m of [-1, 1]) { b('stone', STONE, m * 6.4, 0, 1.5, 8, 0.5); b('stone', DARK, m * 6.4, 1.5, 1.62, 8.1, 0.8); for (const x of [2.8, 5, 7.4, 9.8]) { b('blocks', PALE, m * x, 0, 2, 0.75, 0.8); b('carved', STONE, m * x, 2, 2.25, 1, 1.05); k.add('carved', carving(CURLS.crest, 1, 0.3), STONE, new THREE.Matrix4().compose(V(X + m * x * s, 2.25 * s, Z), new THREE.Quaternion(), V(1.3 * s, 1.3 * s, 1))) } }
}

/** Shell with its visible side towards `eye`. */
function sheetOf(k: Mason, mat: string, color: THREE.Color, rows: THREE.Vector3[][], eye: THREE.Vector3, away = false) {
  const w = rows[0].length, all = rows.flat(), index: number[] = [], g = new THREE.BufferGeometry()
  let front = 0
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, d = a + w, e = d + 1; index.push(a, d, b, b, d, e); front += all[d].clone().sub(all[a]).cross(all[b].clone().sub(all[a])).dot(eye.clone().sub(all[a])) }
  if (front < 0 !== away) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]
  g.setAttribute('position', new THREE.Float32BufferAttribute(all.flatMap((p) => [p.x, p.y, p.z]), 3)); g.setIndex(index); g.computeVertexNormals()
  k.add(mat, g, color)
}

/** Height picture of Balinese carving: curled leaves side by side, each with a few round ridges, white is high. It repeats. */
function relief() {
  const N = 1024, el = document.createElement('canvas'), g = el.getContext('2d'), rnd = random(44), n = 8, u = N / n
  if (!g) throw new Error('2D canvas is not available')
  el.width = el.height = N
  const cells = Array.from({ length: n * n }, (_, i) => ({ x: ((i % n) + 0.5 + (Math.floor(i / n) % 2) * 0.5 + (rnd() - 0.5) * 0.42) * u, y: (Math.floor(i / n) + 0.5 + (rnd() - 0.5) * 0.42) * u, size: lerp(0.82, 1.2, rnd()), way: rnd() < 0.5 ? -1 : 1, tight: lerp(1.25, 1.9, rnd()), start: rnd() }))
  const image = g.createImageData(N, N), out = image.data, ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let near = 9, next = 9, best = cells[0], bx = 0, by = 0
    const cx = Math.floor(x / u), cy = Math.floor(y / u)
    for (let j = -1; j <= 1; j++) for (let i = -2; i <= 1; i++) {
      const one = cells[((cy + j + n) % n) * n + ((cx + i + n) % n)]
      let dx = x - one.x, dy = y - one.y
      dx -= Math.round(dx / N) * N; dy -= Math.round(dy / N) * N
      const d = Math.hypot(dx, dy) / u / one.size
      if (d < near) { next = near; near = d; best = one; bx = dx; by = dy } else if (d < next) next = d
    }
    const phase = best.way * Math.atan2(by, bx) / (Math.PI * 2) + best.tight * Math.log(near + 0.05) + best.start, ridge = Math.abs(Math.sin(Math.PI * phase)) ** 0.62
    const h = ease(0, 0.11, next - near) * (0.3 + 0.7 * Math.max(ridge * (1 - 0.35 * near), 1 - ease(0.05, 0.16, near)))
    out.set([h * 255, h * 255, h * 255, 255], (y * N + x) * 4)
  }
  g.putImageData(image, 0, 0)
  const t = new THREE.CanvasTexture(el)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace
  return t
}

const LOW = (GATE.court - 0.2).toFixed(2)
/** Weather on old stone: dark where water runs, pale lichen on top, moss near the ground. */
const AGED = `
  float wx = fbm(vWp.xy * 1.3 + vWp.z * 1.1), fine = vnoise(vec2(vWp.x * 1.3 + vWp.z, vWp.y) * 27.);
  diffuseColor.rgb *= (.55 + .75 * wx) * (.72 + .5 * fine);
  diffuseColor.rgb *= 1. - .5 * smoothstep(.5, .78, vnoise(vec2((vWp.x + vWp.z) * 7., vWp.y * .55))) * (1. - abs(wn.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21, .21, .19), .55 * smoothstep(.52, .8, fbm(vWp.xz * 2.3 + vWp.y * 1.4 + 3.)) * clamp(wn.y * .6 + .55, 0., 1.));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .062, .022), .75 * smoothstep(.42, .7, fbm(vWp.xz * 1.7 - 7. + vWp.y) + .25 * wn.y) * smoothstep(${LOW} + .9, ${LOW} - .9, vWp.y));`

export function buildBali(s: Surfaces, people: Visitor[], extra: Extra[]) {
  const k = new Mason(), carve = { uCarve: { value: relief() } }
  half(k, -1); half(k, 1); stairs(k); temple(k, -0.5, -28.4, 0.78)
  // Path across the court.
  k.box('step', c(0.12, 0.118, 0.112), 0, -0.05, -13.6, 3.2, 0.1, 24).box('step', c(0.12, 0.118, 0.112), 0, -0.052, -4.4, 24, 0.1, 5)
  // Flag on a tall pole, hanging still.
  k.rod('pole', c(0.5, 0.5, 0.5), V(-6.3, -0.4, -5.6), V(-6.3, 8.7, -5.6), 0.045, 10).drum('pole', c(0.5, 0.5, 0.5), -6.3, -5.6, 8.68, 8.74, 0.09, 0.09, 12)
  const cloth = new THREE.PlaneGeometry(1, 1, 36, 20), q = cloth.getAttribute('position') as THREE.BufferAttribute, tint = new Float32Array(q.count * 3)
  for (let i = 0; i < q.count; i++) { const u = q.getX(i) + 0.5, v = 0.5 - q.getY(i), slack = u * (0.55 + 0.45 * v); q.setXYZ(i, -6.26 + slack * 0.3 + 0.05 * Math.sin(v * 5), 8.45 - v * 1.05 - u * 1.05 * (1 - 0.28 * v), -5.6 + Math.sin(u * 15 + v * 2.2) * 0.085 * (0.3 + u)); tint.set(v < 0.5 ? [0.62, 0.012, 0.02] : [0.8, 0.79, 0.77], i * 3) }
  cloth.setAttribute('color', new THREE.BufferAttribute(tint, 3)); cloth.computeVertexNormals()

  const carved = (depth: number, size: number, deep: number) => ({
    uniforms: carve, shine: '.35',
    head: 'uniform sampler2D uCarve;',
    color: `vec3 ca = abs(wn); vec2 cq = (ca.y > .75 ? vWp.xz : ca.x > ca.z ? vWp.zy : vWp.xy) * ${size.toFixed(2)};
      vec3 c1 = ca.x > ca.z && ca.y <= .75 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), c2 = ca.y > .75 ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
      float ch = texture2D(uCarve, cq).r; diffuseColor.rgb *= mix(${deep.toFixed(2)}, 1.12, smoothstep(.06, .7, ch));${AGED}`,
    bump: `{ vec2 e = vec2(2.2 / 1024., 0.); float hx = texture2D(uCarve, cq + e.xy).r - texture2D(uCarve, cq - e.xy).r, hy = texture2D(uCarve, cq + e.yx).r - texture2D(uCarve, cq - e.yx).r;
      normal = normalize(normal - (viewMatrix * vec4(c1 * hx + c2 * hy, 0.)).xyz * ${depth.toFixed(2)}); }`,
  })
  const joints = `vec2 jq = vec2(ca.x > ca.z ? vWp.z : vWp.x, vWp.y) / vec2(.52, .27); jq.x += step(1., mod(floor(jq.y), 2.)) * .5; vec2 jf = abs(fract(jq) - .5) * 2.; diffuseColor.rgb *= (.8 + .32 * vnoise(floor(jq) * 7.3)) * mix(1., .68, max(smoothstep(.975, .99, jf.x), smoothstep(.955, .98, jf.y)));`
  const group = k.build({
    stone: s.plain(0.9, 0, { shine: '.4', color: AGED }), carved: s.plain(0.88, 0, carved(1.1, 1.2, 0.2)), figure: s.plain(0.86, 0, carved(0.16, 2.1, 0.72)),
    blocks: s.plain(0.92, 0, { shine: '.35', color: `vec3 ca = abs(wn); ${joints}${AGED}` }), brick: s.material('brick', { size: 1.1, bump: 1.2, macro: 0.5, shine: 0.4 }),
    step: s.plain(0.8, 0, { shine: '.6', color: `float sl = abs(fract(vWp.x / .6 + step(.5, fract(vWp.z * .61)) * .5) - .5) * 2.; diffuseColor.rgb *= mix(1., .55, smoothstep(.985, .995, sl)) * (.6 + .7 * fbm(vWp.xz * 2.1)) * (.8 + .35 * vnoise(vWp.xz * 31.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .125, .11), .5 * clamp(wn.y, 0., 1.) * smoothstep(.4, .7, fbm(vWp.xz * 1.2 + 5.))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.052, .06, .022), .7 * smoothstep(${(GATE.court - 0.9).toFixed(2)}, ${(GATE.court - 0.7).toFixed(2)}, vWp.y) * smoothstep(.8, 1.22, abs(vWp.x - ${GATE.x.toFixed(2)}) + .5 * fbm(vWp.xz * 3.)));` }),
    riser: s.plain(0.95, 0, { shine: '.3', color: 'diffuseColor.rgb *= .55 + .8 * fbm(vec2(vWp.x * 2.2, vWp.y * 6.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .06, .025), .45 * smoothstep(.5, .75, fbm(vWp.xy * 2. + 9.)));' }),
    kerb: s.plain(0.92, 0, { shine: '.3', color: 'diffuseColor.rgb *= (.62 + .62 * fbm(vWp.xz * 1.3 + vWp.y)) * (.86 + .28 * vnoise(vec2(vWp.x + vWp.z, vWp.y) * 37.)); diffuseColor.rgb *= 1. - .3 * smoothstep(.55, .8, vnoise(vec2(vWp.z * 5., vWp.y * .8))) * (1. - wn.y);' }), tiles: s.material('greytile', { size: 1.6, bump: 1.2, macro: 0.4 }), gold: s.plain(0.38, 0.75, { color: 'diffuseColor.rgb *= .5 + .8 * vnoise(vWp.xy * 23.);' }), dark: s.plain(0.9), leaf: s.plain(0.8, 0, { shine: '.3' }, { side: THREE.DoubleSide }), pole: s.plain(0.35, 0.6),
  })
  const flag = new THREE.Mesh(cloth, s.plain(0.85, 0, { shine: '.4', through: 'vec3(.5)' }, { side: THREE.DoubleSide }))
  flag.castShadow = true
  group.add(flag)
  group.position.copy(at(GATE.x, GATE.north, GATE.court))

  const plant = (type: number, x: number, z: number, height: number) => extra.push({ type, x: GATE.x + x, north: GATE.north - z, base: baliGround(GATE.x + x, GATE.north - z), height })
  // Coconut palms on both sides of the gate, dark trees round the court, shrubs on the lawn.
  for (const [type, x, z, h] of [[15, -10.6, -20, 18.4], [15, 9.3, -18.5, 19.6], [4, -7.2, -6, 3.6], [4, 7.4, -7, 3.2], [1, -14.5, -13, 8.5], [2, -20, -20, 10], [0, -15, -30, 9], [1, 13.5, -14, 7.5], [0, 19, -22, 9], [2, 14, -33, 8.5], [6, 4.9, -31.5, 3.7], [6, -4.8, -31.8, 4.8], [6, -6.4, -26, 4.2], [6, 7, -26.5, 4],
    [8, -3.9, 0.9, 1.5], [8, -4.4, 0.6, 1.8], [8, -4.9, 1.5, 1.4], [8, -5.6, 1.1, 1.5], [7, -5.6, 0.2, 1.2], [7, 4.2, 0.6, 0.95], [7, 4.8, 0.4, 0.9], [6, 5.8, 0.2, 1.7], [8, 5.3, 1.6, 0.7]] as const) plant(type, x, z, h)
  const stand = (x: number, z: number, turn: number) => people.push({ pos: at(GATE.x + x, GATE.north - z, GATE.court + 0.01), turn, pose: 'stand' })
  stand(-0.25, -13, 2.8); stand(0.3, -13.4, -2.9); stand(0.7, -20, 0.4)
  return group
}
