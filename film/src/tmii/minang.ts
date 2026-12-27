import * as THREE from 'three'
import { lerp, random, smooth } from '../engine/shared'
import { Mason, PAINT, line, sheet } from './build'
import type { Visitor } from './folk'
import type { Extra } from './forest'
import { at, type P2 } from './land'
import { BOARDS, Thatch, beam, board, clasp, finial, through, type BoardName } from './pavilion'
import type { Surfaces } from './surfaces'

/**
 * West Sumatra: the courtyard with its long house, two rice barns and a second
 * house at the end. Sizes are read from a photograph of 5 May 2025 whose camera
 * was worked out from the barns on the map; points agree within a few pixels.
 */
export const YARD = { x: -72.92, north: 236.6, ground: 3.3, box: [-106, 203, -20, 256] as [number, number, number, number] }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const WHITE = c(1, 1, 1), TIMBER = c(0.0125, 0.0125, 0.0145), SILVER = c(0.42, 0.43, 0.44), RED = c(0.125, 0.017, 0.015), DARKRED = c(0.075, 0.016, 0.013), TREAD = c(0.6, 0.44, 0.27), GREY = c(0.17, 0.165, 0.16)

/** Points of a ridge between two horns: steps get shorter where the horns rise. */
const spread = (n: number, a: number, b: number) => line(n, (t) => V(lerp(a, b, 0.5 - 0.5 * Math.cos(t * Math.PI)), 0, 0)).map((p) => p.x)
/** Roof coordinate that packs its columns towards both horns. */
const dense = (t: number) => 0.5 - 0.5 * Math.cos(t * Math.PI)


/** Rice barn on four leaning posts. Its ridge runs along x. */
function barn(k: Mason, straw: Thatch) {
  const slab = 1.46, ridge = through([[0, 6.44], [0.98, 6.58], [1.22, 6.71], [1.49, 6.88], [1.76, 7.23], [1.9, 7.4], [2.1, 7.72], [2.25, 8.02], [2.42, 8.32], [2.55, 8.62]])
  k.box('floor', c(0.34, 0.245, 0.165), 0, 0.055, 0, slab * 2, 0.15, slab * 2)
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { const p = -slab + (i + 0.5) * slab / 4; k.box('stone', c(0.03, 0.03, 0.032), p, 0.03, s * (slab + 0.03), 0.33, 0.16, 0.07).box('stone', c(0.03, 0.03, 0.032), s * (slab + 0.03), 0.03, p, 0.07, 0.16, 0.33) }
  const low = (x: number, z: number) => V(x * 1.06, 1.72, z * 0.78), top = (x: number, z: number) => V(x * 1.19, 3.76, z * 1.11)
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const foot = V(x * 0.84, 0.13, z * 0.74)
    beam(k, 'timber', TIMBER, foot, low(x, z), 0.165)
    beam(k, 'timber', TIMBER, low(x, z), top(x, z), 0.17)
    k.box('timber', c(0.05, 0.047, 0.045), foot.x, 0.17, foot.z, 0.24, 0.08, 0.24)
  }
  // Four walls of painted bamboo that lean outwards, with a border below and above.
  const corners: [number, number][] = [[-1, 1], [1, 1], [1, -1], [-1, -1]]
  corners.forEach(([x, z], i) => {
    const [p, q] = corners[(i + 1) % 4], a = low(x, z), b = low(p, q), d = top(p, q), e = top(x, z), out = V((x + p) / 2, 0, (z + q) / 2).multiplyScalar(0.02), wide = a.distanceTo(b), g = (u: number, v: number) => a.clone().lerp(b, u).lerp(e.clone().lerp(d, u), v).add(out)
    board(k, 'weave', WHITE, [g(0, 0.13), g(1, 0.13), g(1, 0.95), g(0, 0.95)], Math.round(wide / BOARDS.weave.size), 1.7 / BOARDS.weave.size, 6)
    board(k, 'trim', WHITE, [g(0, 0.015), g(1, 0.015), g(1, 0.105), g(0, 0.105)].map((v) => v.addScaledVector(out, 1.5)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], wide / 0.3, 1)
    board(k, 'trim', WHITE, [g(0, 0.945), g(1, 0.945), g(1, 1), g(0, 1)].map((v) => v.addScaledVector(out, 1.2)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], wide / 0.18, 1)
    for (const v of [0, 0.118]) beam(k, 'timber', TIMBER, g(0, v).addScaledVector(out, 1.6), g(1, v).addScaledVector(out, 1.6), 0.055)
  })
  for (const z of [-1, 1]) { beam(k, 'timber', TIMBER, V(-1.3, 1.68, z * 0.79), V(1.3, 1.68, z * 0.79), 0.15); beam(k, 'timber', TIMBER, V(z * 1.07, 1.62, -1), V(z * 1.07, 1.62, 1), 0.14) }
  // Cornice in three steps below the roof.
  for (let i = 0; i < 3; i++) { const o = 0.06 + i * 0.12; k.box(i % 2 ? 'timber' : 'dark', i % 2 ? c(0.06, 0.03, 0.022) : TIMBER, 0, 3.8 + i * 0.09, 0, 2.5 + o * 2, 0.1, 2.32 + o * 2) }
  for (const s of [-1, 1]) board(k, 'trim', WHITE, s > 0 ? [V(-1.4, 3.84, 1.32), V(1.4, 3.84, 1.32), V(1.5, 4.02, 1.44), V(-1.5, 4.02, 1.44)] : [V(1.4, 3.84, -1.32), V(-1.4, 3.84, -1.32), V(-1.5, 4.02, -1.44), V(1.5, 4.02, -1.44)], 14, 1)
  for (const s of [-1, 1]) board(k, 'vine', WHITE, s > 0 ? [V(1.46, 3.82, 1.3), V(1.46, 3.82, -1.3), V(1.72, 4.12, -1.42), V(1.72, 4.12, 1.42)] : [V(-1.46, 3.82, -1.3), V(-1.46, 3.82, 1.3), V(-1.72, 4.12, 1.42), V(-1.72, 4.12, -1.42)], 4.4, 0.5)

  for (const s of [-1, 1]) straw.slope((t) => { const x = lerp(-2.52, 2.52, dense(t)); return V(x, ridge(Math.abs(x)) - 0.03, 0) }, (t) => { const x = lerp(-1.96, 1.96, dense(t)); return V(x, 3.93 + 0.012 * x ** 4, s * 1.86) }, { sag: 0.78, thick: 0.17, cols: 40, rows: 14, loose: 320, fringe: 420 })
  straw.ridge(spread(44, -2.55, 2.55).map((x) => V(x, ridge(Math.abs(x)) + 0.02, 0)), (u) => 0.085 - 0.02 * Math.abs(u * 2 - 1) ** 3)
  for (const s of [-1, 1]) {
    finial(k, V(s * 2.545, 8.6, 0), V(s * 0.07, 1, 0), 0.92, Math.PI / 2 * 0.1)
    for (const z of [-1, 1]) { const edge = (q: number) => { const p = V(s * 2.52, 8.56, 0).lerp(V(s * 1.96, 4.03, z * 1.86), q); p.y -= 0.78 * 4 * q * (1 - q); return p }; for (const q of [0.2, 0.52, 0.96]) clasp(k, edge(q).add(V(-s * 0.05, -0.05, 0)), edge(q + 0.02).sub(edge(q - 0.02)), V(-s, 0, 0)) }
  }
  // Wall of slats that closes the gable, set back under the horns.
  for (const s of [-1, 1]) board(k, 'slat', c(0.09, 0.034, 0.02), s > 0 ? [V(1.55, 4, 1.5), V(1.55, 4, -1.5), V(1.75, 6.6, -0.12), V(1.75, 6.6, 0.12)] : [V(-1.55, 4, -1.5), V(-1.55, 4, 1.5), V(-1.75, 6.6, 0.12), V(-1.75, 6.6, -0.12)], 1, 1)
}

/** Lower edge of a carved board that hangs between two posts: cusps that rise to a point. */
function cusps(w: number, low: number, high: number) {
  const half: P2[] = [[0, 0.03], [0.03, 0], [0.065, 0.02], [0.088, 0.09], [0.094, 0.2], [0.09, 0.34], [0.104, 0.47], [0.135, 0.56], [0.158, 0.585], [0.175, 0.68], [0.215, 0.765], [0.262, 0.79], [0.29, 0.86], [0.345, 0.905], [0.402, 0.905], [0.44, 0.935], [0.475, 0.97], [0.5, 1.07]]
  return [...half, ...half.slice(0, -1).reverse().map(([x, y]): P2 => [1 - x, y])].map(([x, y]): P2 => [(x - 0.5) * w, lerp(low, high, y)])
}
/** Board cut from a shape in metres; one repeat of the picture keeps its real size. */
function cut(k: Mason, mat: 'vine' | 'square', shape: THREE.Shape, thick: number, m: THREE.Matrix4) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }), uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / BOARDS[mat].size, uv.getY(i) / BOARDS[mat].size)
  k.add(mat, g, WHITE, m)
}
/** Carved board with that edge and a pale rim along it. */
function hanging(k: Mason, x: number, w: number, low: number, high: number, top: number, z: number, place = (p: THREE.Vector3) => p, turn = 0) {
  const edge = cusps(w, low, high), s = new THREE.Shape(edge.map(([a, b]) => new THREE.Vector2(a, b)))
  s.lineTo(w / 2, top); s.lineTo(-w / 2, top); s.closePath()
  const o = place(V(x, 0, z))
  cut(k, 'vine', s, 0.05, new THREE.Matrix4().makeRotationY(turn).setPosition(o))
  const e = (i: number) => V(edge[i][0], edge[i][1], 0.055).applyAxisAngle(V(0, 1, 0), turn).add(o)
  for (let i = 1; i < edge.length; i++) k.rod('silver', SILVER, e(i - 1), e(i), 0.02, 5)
}

const BAY = 2.15
/** One window bay of the long wall. The wall stands at z = 0 and faces +z. */
function bay(k: Mason, x: number, sill: number, rnd: () => number) {
  hanging(k, x, BAY - 0.18, 1, 1.76, 2.2, 0.06)
  for (const s of [-1, 1]) { k.rod('silver', SILVER, V(x + s * (BAY / 2 - 0.085), 0.9, 0.12), V(x + s * (BAY / 2 - 0.085), 2.2, 0.12), 0.018, 5) }
  // Barred room below the floor.
  for (let i = 0; i < 17; i++) k.box('dark', c(0.03, 0.029, 0.03).multiplyScalar(0.6 + rnd() * 0.8), x + (i - 8) * 0.122, 1.36, -0.2, 0.055, 1.6, 0.03)
  // Shutters with posts of carving on both sides and a slanted red head.
  const y = sill, h = 1.24, w = 1.12
  board(k, 'shutter', WHITE, [V(x - w / 2, y, 0.045), V(x + w / 2, y, 0.045), V(x + w / 2, y + h, 0.045), V(x - w / 2, y + h, 0.045)], 1, 1)
  for (const s of [-1, 1]) {
    k.box('red', RED, x + s * (w / 2 + 0.035), y + h / 2, 0.05, 0.075, h + 0.1, 0.12)
    const u = x + s * (w / 2 + 0.2)
    board(k, 'scroll', WHITE, [V(u - 0.12, y - 0.05, 0.1), V(u + 0.12, y - 0.05, 0.1), V(u + 0.12, y + h + 0.3, 0.1), V(u - 0.12, y + h + 0.3, 0.1)], 1, 3.2)
    k.box('timber', TIMBER, u, y + h / 2 + 0.12, 0.045, 0.26, h + 0.4, 0.09)
    for (const e of [-1, 1]) k.box('trimline', c(0.2, 0.17, 0.13), u + e * 0.128, y + h / 2 + 0.12, 0.075, 0.018, h + 0.4, 0.1)
  }
  k.box('red', RED, x, y + h + 0.07, 0.1, w + 0.2, 0.09, 0.2).box('red', DARKRED, x, y - 0.05, 0.08, w + 0.2, 0.08, 0.16)
  for (let i = 0; i < 3; i++) k.box('silver', c(0.3, 0.3, 0.3), x, y - 0.13 - i * 0.055, 0.135 - i * 0.02, w - i * 0.1, 0.026, 0.05)
}

/** Long wall between two x, with its base of painted stone. `gap` is left open for the porch. */
function wall(k: Mason, x0: number, x1: number, first: number, gap: [number, number], sill: number, rnd: () => number) {
  const mid = (x0 + x1) / 2, w = x1 - x0
  k.box('timber', c(0.035, 0.022, 0.02), mid, 3.1, -0.09, w, 4.4, 0.16)
  k.box('dark', c(0.006, 0.006, 0.007), mid, 1.3, -0.5, w, 1.8, 0.05)
  for (const [a, b] of [[x0, gap[0]], [gap[1], x1]]) {
    board(k, 'joints', WHITE, [V(a, -0.1, 0.5), V(b, -0.1, 0.5), V(b, 0.5, 0.46), V(a, 0.5, 0.46)], (b - a) / BOARDS.joints.size, 0.55)
    k.box('grey', GREY, (a + b) / 2, 0.53, 0.2, b - a, 0.085, 0.74)
    // Painted bands between the two floors.
    for (const [y0, y1, z, t] of [[2.2, 2.33, 0.13, 0.13], [2.79, 2.9, 0.13, 0.11]]) { board(k, 'trim', WHITE, [V(a, y0, z), V(b, y0, z), V(b, y1, z + 0.02), V(a, y1, z + 0.02)], (b - a) / t / 2.2, 1); k.box('timber', TIMBER, (a + b) / 2, (y0 + y1) / 2, z / 2, b - a, y1 - y0 + 0.03, z - 0.02) }
    k.rod('silver', SILVER, V(a, 2.19, 0.15), V(b, 2.19, 0.15), 0.024, 5).rod('silver', SILVER, V(a, 2.36, 0.15), V(b, 2.36, 0.15), 0.018, 5)
    board(k, 'trim', WHITE, [V(a, 4.44, 0.12), V(b, 4.44, 0.12), V(b, 4.6, 0.2), V(a, 4.6, 0.2)], (b - a) / 0.34, 1)
  }
  for (const side of [-1, 1]) for (let i = 0; i < 12; i++) {
    const x = side < 0 ? first - i * BAY : -first + i * BAY
    if (x < x0 + BAY / 2 || x > x1 - BAY / 2) continue
    bay(k, x, sill, rnd)
    k.box('timber', TIMBER, x + BAY / 2, 2.6, 0.03, 0.17, 4.1, 0.15).box('timber', TIMBER, x - BAY / 2, 2.6, 0.03, 0.17, 4.1, 0.15)
    // Field of carving with a pale frame below each window.
    board(k, 'vine', WHITE, [V(x - 0.92, 2.42, 0.1), V(x + 0.92, 2.42, 0.1), V(x + 0.92, 2.72, 0.1), V(x - 0.92, 2.72, 0.1)], 2.9, 0.48)
    for (const y of [2.42, 2.72]) k.rod('silver', SILVER, V(x - 0.92, y, 0.11), V(x + 0.92, y, 0.11), 0.014, 4)
    for (const s of [-1, 1]) k.rod('silver', SILVER, V(x + s * 0.92, 2.42, 0.11), V(x + s * 0.92, 2.72, 0.11), 0.014, 4)
  }
}

/** Air conditioners on the ledge, as in every public building. */
const cooler = (k: Mason, x: number, z: number, y = 0.59) => {
  k.box('paint', c(0.46, 0.46, 0.45), x, y + 0.22, z, 0.62, 0.43, 0.25).add('dark', new THREE.CircleGeometry(0.17, 22), c(0.045, 0.045, 0.047), new THREE.Matrix4().makeTranslation(x + 0.1, y + 0.22, z + 0.128))
  for (let i = 0; i < 6; i++) k.add('paint', new THREE.TorusGeometry(0.03 + i * 0.027, 0.004, 4, 20), c(0.4, 0.4, 0.39), new THREE.Matrix4().makeTranslation(x + 0.1, y + 0.22, z + 0.132)).box('dark', c(0.05, 0.05, 0.05), x - 0.312, y + 0.08 + i * 0.055, z, 0.004, 0.018, 0.19)
  k.rod('dark', TIMBER, V(x + 0.3, y + 0.2, z - 0.1), V(x + 0.34, 2.1, 0.12), 0.018, 5)
}

/** One saddle of the big roof with its two horns. `profile` gives the height of the ridge from its lowest point outwards. */
function saddle(k: Mason, straw: Thatch, x0: number, x1: number, ridge: (x: number) => number, back: number, eave: (x: number) => number, o: { flare: [number, number]; horns: [boolean, boolean]; to?: number; sink?: number; sag?: number; loose?: number; lower?: number; cols?: number }) {
  const u = (t: number) => o.horns[0] && o.horns[1] ? dense(t) : o.horns[1] ? Math.sin(t * Math.PI / 2) : 1 - Math.cos(t * Math.PI / 2), drop = o.lower ?? 0
  const top = (t: number) => { const x = lerp(x0, x1, u(t)); return V(x, ridge(x) - drop, back) }
  for (const s of [1, -1]) straw.slope(top, (t) => { const x = lerp(x0 - o.flare[0], x1 + o.flare[1], u(t)); return V(x, eave(x) - drop * 0.4, back + s * (1.3 - back)) }, { sag: o.sag ?? 0.85, thick: 0.24, cols: o.cols ?? 60, rows: 16, loose: s > 0 ? o.loose ?? 26 : 0, fringe: s > 0 ? 120 : 0, to: o.to, sink: o.sink, ends: o.horns })
  straw.ridge(line(48, (t) => top(t).add(V(0, 0.03, 0))), () => 0.11, 7)
  o.horns.forEach((on, i) => {
    if (!on) return
    const t = i ? 1 : 0, tip = top(t), s = i ? 1 : -1
    finial(k, tip.clone().add(V(0, 0.02, 0)), V(s * 0.05, 1, 0), 1.12)
    for (const q of [0.16, 0.36, 0.62]) if (q < (o.to ?? 1)) { const p = top(t).lerp(V(i ? x1 + o.flare[1] : x0 - o.flare[0], eave(i ? x1 : x0), 1.3), q); p.y -= (o.sag ?? 0.85) * 4 * q * (1 - q) - 0.05; clasp(k, p.add(V(-s * 0.05, -0.12, 0)), V(0, -7.5, 8.5), V(-s, 0, 0), 1.35) }
  })
}

/** Stair porch with its own horned roof that points to the courtyard (+z). */
function porch(k: Mason, straw: Thatch) {
  const F = 2.27, posts = (s: number) => [V(s * 1.54, 0.55, 1.6), V(s * 1.62, 4.55, 1.88)] as const, across = Math.PI / 2
  // Stair with dark sides, pale treads and carved rails.
  const n = 13, run = 0.25, z0 = 3.16
  for (let i = 0; i < n; i++) {
    const y = (i + 1) * F / n, z = z0 - i * run - run / 2
    k.box('tread', TREAD, 0, y - 0.02, z, 2.66, 0.045, run + 0.035).box('tread', c(0.4, 0.28, 0.165), 0, y - F / n / 2 - 0.02, z + run / 2 - 0.004, 2.66, F / n, 0.03).box('dark', c(0.022, 0.022, 0.025), 0, y - 0.05 - Math.min(y - 0.05, 0.62) / 2, z, 2.63, Math.min(y - 0.05, 0.62), run + 0.004)
  }
  for (const s of [-1, 1]) {
    const x = s * 1.33, low = V(x, 0.12, z0 + 0.02), high = V(x, F + 0.1, z0 - n * run + 0.02)
    // Painted squares below the stair.
    cut(k, 'square', new THREE.Shape([new THREE.Vector2(-1.9, 0.55), new THREE.Vector2(0, 0.55), new THREE.Vector2(0, F - 0.35), new THREE.Vector2(-0.3, F - 0.35)]), 0.05, new THREE.Matrix4().makeRotationY(across).setPosition(s * 1.3 - 0.025, 0, 0))
    // Rails: newels, two bars and a carved field between them.
    for (let i = 0; i < 4; i++) { const p = low.clone().lerp(high, 0.12 + i * 0.27); k.box('red', DARKRED, p.x, p.y + 0.48, p.z, 0.12, 1.06, 0.12).box('red', RED, p.x, p.y + 1.03, p.z, 0.16, 0.05, 0.16) }
    const rail = (y: number) => [low.clone().lerp(high, 0.1).add(V(0, y, 0)), low.clone().lerp(high, 0.95).add(V(0, y, 0))] as const
    beam(k, 'red', DARKRED, ...rail(0.9), 0.07); beam(k, 'red', DARKRED, ...rail(0.32), 0.05)
    for (const d of [-1, 1]) {
      const [a, b] = rail(0.35), [e, f] = rail(0.86), o = V(d * 0.022, 0, 0), q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = d > 0 ? [a.clone().add(o), b.clone().add(o), f.clone().add(o), e.clone().add(o)] : [b.clone().add(o), a.clone().add(o), e.clone().add(o), f.clone().add(o)]
      board(k, 'vine', WHITE, q, 5.2, 0.8, 2)
    }
    const [foot, head] = posts(s)
    beam(k, 'timber', c(0.03, 0.03, 0.033), foot, head, 0.2)
    beam(k, 'timber', c(0.03, 0.03, 0.033), V(s * 1.54, 0.55, 0.12), V(s * 1.6, 4.6, 0.12), 0.18)
    // Plinth with painted joints at the foot of the post.
    k.box('grey', GREY, s * 1.62, 0.53, 1.75, 0.95, 0.08, 1.5)
    for (const [a, b] of s < 0 ? [[V(-2.08, -0.1, 1.02), V(-2.08, -0.1, 2.48)], [V(-2.08, -0.1, 2.48), V(-1.4, -0.1, 2.48)]] : [[V(2.08, -0.1, 2.48), V(2.08, -0.1, 1.02)], [V(1.4, -0.1, 2.48), V(2.08, -0.1, 2.48)]]) board(k, 'joints', WHITE, [a, b, b.clone().setY(0.5), a.clone().setY(0.5)], a.distanceTo(b) / 1.1, 0.55)
    // Carved boards under the frieze, seen from the side.
    hanging(k, 0, 1.62, 3.32, 3.74, 4.55, 0, () => V(s * 1.64, 0, 0.98), s > 0 ? across : -across)
  }
  hanging(k, 0, 3.05, 3.2, 4.1, 4.6, 1.87)
  k.box('floor', c(0.2, 0.12, 0.08), 0, F - 0.05, -0.2, 3.1, 0.1, 0.5)
  // Frieze that widens in steps up to the roof.
  for (let i = 0; i < 5; i++) {
    const o = i * 0.13, y = 4.55 + i * 0.16, w = 1.68 + o, d = 1.98 + o
    k.box('timber', i % 2 ? c(0.052, 0.027, 0.02) : TIMBER, 0, y + 0.08, d / 2 - 0.2, w * 2, 0.17, d + 0.4)
    if (i % 2) { board(k, 'trim', WHITE, [V(-w - 0.006, y + 0.01, -0.3), V(-w - 0.006, y + 0.01, d + 0.006), V(-w - 0.006, y + 0.15, d + 0.006), V(-w - 0.006, y + 0.15, -0.3)], 7, 1); board(k, 'trim', WHITE, [V(-w, y + 0.01, d + 0.006), V(w, y + 0.01, d + 0.006), V(w, y + 0.15, d + 0.006), V(-w, y + 0.15, d + 0.006)], 11, 1) }
  }
  k.rod('silver', SILVER, V(-1.7, 4.56, 0), V(-1.7, 4.56, 2), 0.02, 5).rod('silver', SILVER, V(-1.7, 4.56, 2), V(1.7, 4.56, 2), 0.02, 5)

  // Roof: the ridge runs towards the courtyard and ends in one horn.
  const ridge = through([[-6.2, 7.75], [-2.85, 7.88], [-0.95, 8.02], [0, 8.2], [0.93, 8.4], [1.87, 8.7], [2.57, 9.05], [3.04, 9.5], [3.27, 9.98], [3.4, 10.5], [3.46, 10.9]]), top = (t: number) => { const z = lerp(-6, 3.45, Math.sin(t * Math.PI / 2)); return V(0, ridge(z), z) }
  for (const s of [-1, 1]) straw.slope(top, (t) => V(s * 2.86, 5.4 + 0.1 * t ** 6, lerp(-3.4, 2.78, Math.sin(t * Math.PI / 2))), { sag: 0.42, thick: 0.2, cols: 52, rows: 14, loose: 190, fringe: 300, ends: [false, true] })
  straw.ridge(line(44, (t) => top(t).add(V(0, 0.03, 0))), (u) => 0.1 - 0.02 * u ** 4)
  finial(k, V(0, 10.9, 3.46), V(0, 1, 0.2), 0.86, 0)
  for (const s of [-1, 1]) { const edge = (q: number) => { const p = V(0, 10.87, 3.45).lerp(V(s * 2.86, 5.5, 2.78), q); p.y -= 0.42 * 4 * q * (1 - q); return p }; for (const q of [0.14, 0.34, 0.56, 0.96]) clasp(k, edge(q).add(V(0, -0.06, -0.05)), edge(q + 0.02).sub(edge(q - 0.02)), V(0, 0, -1), 1.15) }
  // Gable of carved boards, set back below the horn.
  board(k, 'vine', WHITE, [V(-2.35, 5.4, 2.1), V(2.35, 5.4, 2.1), V(0.12, 8.6, 2.3), V(-0.12, 8.6, 2.3)], 7, 5, 4)
  k.box('timber', TIMBER, 0, 5.42, 2.2, 5, 0.14, 0.3)
}

/** The long house: wall with windows, porch in the middle, a roof with six horns. */
function longHouse(k: Mason, straw: Thatch, rnd: () => number) {
  wall(k, -18.4, 18.4, -6.14, [-5.05, 5.05], 3, rnd)
  // Beside the porch: a pointed door to the store below and dark panels above.
  for (const s of [-1, 1]) {
    const o = new THREE.Shape([[-1.62, 0.57], [1.62, 0.57], [1.62, 2.2], [-1.62, 2.2]].map(([x, y]) => new THREE.Vector2(x, y))), door = [[-0.3, 0.57], [-0.32, 1.35], [-0.25, 1.6], [-0.1, 1.78], [0, 2.02], [0.1, 1.78], [0.25, 1.6], [0.32, 1.35], [0.3, 0.57]].map(([x, y]) => new THREE.Vector2(x - s * 0.55, y))
    o.holes.push(new THREE.Path(door))
    cut(k, 'vine', o, 0.05, new THREE.Matrix4().makeTranslation(s * 3.4, 0, 0.05))
    door.forEach((p, i) => { if (i) k.rod('silver', SILVER, V(s * 3.4 + door[i - 1].x, door[i - 1].y, 0.11), V(s * 3.4 + p.x, p.y, 0.11), 0.017, 5) })
    for (let i = 0; i < 5; i++) k.box('gilt', c(0.17, 0.115, 0.045), s * 3.4 - s * 0.55 + (i - 2) * 0.13, 1.25, 0, 0.055, 1.4, 0.03)
    for (const x of [1.72, 5.02]) for (const d of [-0.045, 0.045]) k.rod('silver', SILVER, V(s * x + d, 0.57, 0.12), V(s * x + d, 2.2, 0.12), 0.016, 5)
    board(k, 'joints', WHITE, [V(s * 3.4 - 1.65, -0.1, 0.5), V(s * 3.4 + 1.65, -0.1, 0.5), V(s * 3.4 + 1.65, 0.5, 0.46), V(s * 3.4 - 1.65, 0.5, 0.46)], 3, 0.55)
    k.box('grey', GREY, s * 3.4, 0.53, 0.2, 3.3, 0.085, 0.74)
    hanging(k, s * 3.4, 3.1, 3.5, 4.05, 4.5, 0.08)
    board(k, 'trim', WHITE, [V(s * 3.4 - 1.65, 2.2, 0.13), V(s * 3.4 + 1.65, 2.2, 0.13), V(s * 3.4 + 1.65, 2.33, 0.15), V(s * 3.4 - 1.65, 2.33, 0.15)], 11, 1)
    board(k, 'vine', WHITE, [V(s * 3.4 - 1.5, 2.42, 0.1), V(s * 3.4 + 1.5, 2.42, 0.1), V(s * 3.4 + 1.5, 2.86, 0.1), V(s * 3.4 - 1.5, 2.86, 0.1)], 4.8, 0.7)
    for (const y of [2.19, 2.4, 2.88]) k.rod('silver', SILVER, V(s * 3.4 - 1.6, y, 0.13), V(s * 3.4 + 1.6, y, 0.13), 0.018, 5)
    for (let i = 0; i < 6; i++) k.box('red', i % 2 ? RED : c(0.3, 0.27, 0.22), s * (0.25 + i * 0.25), 3.3, -0.02, 0.09, 2, 0.06)
  }
  for (const x of [-11.6, -6.25, 7.4]) cooler(k, x, 0.3)
  // Beside the porch the eave climbs until it meets the roof there.
  const eave = (x: number) => 4.4 + 0.0032 * x * x + 0.92 * smooth(3.7, 2.8, Math.abs(x))
  // Soffit and dark beams under the eave.
  sheet(k, 'slat', c(0.05, 0.022, 0.015), [line(20, (t) => V(lerp(-19, 19, t), eave(lerp(-19, 19, t)) + 0.02, 1.15)), line(20, (t) => V(lerp(-19, 19, t), 4.75 + 0.0032 * lerp(-19, 19, t) ** 2, 0))], V(0, 40, 0), true)
  const middle = through([[0, 12.6], [1.65, 12.62], [3.12, 12.84], [4.75, 13.25], [5.89, 13.85], [6.43, 14.5], [6.75, 15.1], [6.98, 15.75]]), side = through([[0, 12.1], [3, 12.35], [5, 12.95], [7.4, 13.35], [9, 13.02], [10.48, 12.95], [11.7, 13.3], [12.5, 14], [12.95, 14.8], [13.25, 15.75]]), far = through([[11, 13.3], [13.6, 13.05], [15.69, 12.86], [17.2, 13.25], [18.1, 14], [18.5, 14.8], [18.78, 15.65]])
  saddle(k, straw, -6.98, 6.98, (x) => middle(Math.abs(x)), -7.2, eave, { flare: [0.75, 0.75], horns: [true, true], loose: 60, to: 0.44, sink: 0.62 })
  saddle(k, straw, 0, 13.25, side, -7.2, eave, { flare: [0, 1.2], horns: [false, true], lower: 0.28, cols: 56, loose: 45 })
  saddle(k, straw, 11.8, 18.78, far, -7.2, eave, { flare: [0, 1.2], horns: [false, true], lower: 0.5, cols: 44 })
  saddle(k, straw, -13.25, 0, (x) => side(-x), -7.2, eave, { flare: [1.2, 0], horns: [true, false], lower: 0.28, cols: 56, loose: 45 })
  saddle(k, straw, -18.78, -11.8, (x) => far(-x), -7.2, eave, { flare: [1.2, 0], horns: [true, false], lower: 0.5, cols: 44, loose: 40 })
}

/** House at the end of the yard: a long low roof with a horned saddle on top and a gabled door. */
function endHouse(k: Mason, straw: Thatch, rnd: () => number) {
  wall(k, -17, 17, -3.2, [-1.9, 1.9], 2.72, rnd)
  const eave = (x: number) => 4.9 + 0.0012 * x * x, flat = through([[-16.6, 15.2], [-16.2, 14.3], [-15.4, 13.1], [-14, 12.35], [-12, 12.1], [0, 12], [12, 12.1], [14, 12.35], [15.4, 13.1], [16.2, 14.3], [16.6, 15.2]]), high = through([[0, 11.95], [2, 12.02], [4, 12.35], [6, 13], [7.4, 13.8], [8.3, 14.7], [8.8, 15.5], [9.05, 16.1]])
  saddle(k, straw, -16.6, 16.6, flat, -7, eave, { flare: [0.9, 0.9], horns: [true, true], loose: 34, cols: 80 })
  saddle(k, straw, -9.05, 9.05, (x) => high(Math.abs(x)) + 0.5, -7, (x) => eave(x) + 0.45, { flare: [0.7, 0.7], horns: [true, true], loose: 40, to: 0.56, sag: 0.6, cols: 56 })
  // Door under a steep gable of carved boards.
  for (const s of [-1, 1]) { beam(k, 'timber', TIMBER, V(s * 1.62, 0, 3), V(s * 1.7, 4.3, 3.05), 0.2); beam(k, 'timber', TIMBER, V(s * 1.62, 0, 1.4), V(s * 1.7, 4.3, 1.4), 0.18); k.box('vineflat', c(0.09, 0.04, 0.03), s * 1.66, 2.2, 1.5, 0.08, 4.4, 2.9) }
  for (let i = 0; i < 9; i++) k.box('tread', c(0.36, 0.105, 0.045), 0, 0.09 + i * 0.13, 3.1 - i * 0.3, 2.9, 0.13, 0.34)
  k.box('red', RED, 0, 2.6, 0.2, 2.4, 2.9, 0.1)
  board(k, 'shutter', WHITE, [V(-1, 1.3, 0.27), V(1, 1.3, 0.27), V(1, 3.8, 0.27), V(-1, 3.8, 0.27)], 1, 1)
  hanging(k, 0, 3.1, 3.3, 3.85, 4.6, 3.06)
  board(k, 'vine', WHITE, [V(-2, 4.6, 3.1), V(2, 4.6, 3.1), V(0.1, 8.1, 3.25), V(-0.1, 8.1, 3.25)], 6, 5.4, 3)
  for (let i = 0; i < 5; i++) k.box('silver', c(0.3, 0.3, 0.3), 0, 4.62 + i * 0.6, 3.16 + i * 0.022, 3.9 - i * 0.68, 0.045, 0.05)
  const top = (t: number) => { const z = lerp(-3.5, 3.6, t); return V(0, 8.3 + 1 * Math.max(0, (z - 1.5) / 2.1) ** 3, z) }
  for (const s of [-1, 1]) straw.slope(top, (t) => V(s * 2.5, 4.95 + 0.1 * t ** 6, lerp(-1.5, 3.35, t)), { sag: 0.5, thick: 0.16, cols: 20, rows: 12, loose: 24, fringe: 70, ends: [false, true] })
  finial(k, V(0, 9.25, 3.6), V(0, 1, 0.12), 1.25)
  for (const s of [-1, 1]) board(k, 'lace', PAINT.white, [V(-0.3 * s - 0.05, 8.2, 3.66), V(-0.3 * s + 0.05, 8.2, 3.66), V(0.04, 9.3, 3.7), V(-0.04, 9.3, 3.7)], 1, 3)
  for (const x of [-5.6, 3.6, 9.4]) cooler(k, x, 0.3)
  // Small tower with two black roofs that rises behind the ridge.
  k.box('timber', c(0.06, 0.03, 0.022), 5.6, 13.6, -7.5, 3, 4, 3)
  for (const [y, r] of [[14.6, 2.7], [16.6, 1.65]]) {
    const ring = (h: number, w: number, up: number) => line(24, (t) => { const a = t * Math.PI * 2 + Math.PI / 4, m = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) / m, z = Math.sin(a) / m; return V(5.6 + x * w, h + up * (Math.abs(x * z)) ** 5, -7.5 + z * w) })
    sheet(k, 'thatch', c(0.036, 0.033, 0.032), [ring(y + 1.7, r * 0.4, 0), ring(y + 0.7, r * 0.62, 0.05), ring(y, r, 0.42)], V(5.6, y - 3, -7.5), true)
  }
}

/** West Sumatra pavilion with its courtyard, planting and visitors. */
export function buildMinang(s: Surfaces, people: Visitor[], extra: Extra[]) {
  const group = new THREE.Group(), rnd = random(77), G = YARD.ground
  const map = new Map((Object.keys(BOARDS) as BoardName[]).map((name) => [name, BOARDS[name].draw()] as const))
  const painted = (name: BoardName, rough: number, deep = 0.006) => s.plain(rough, 0, { shine: '.55', color: 'diffuseColor.rgb *= .8 + .34 * fbm(vWp.xz * .8 + vWp.y * .9);' }, { map: map.get(name), bumpMap: map.get(name), bumpScale: deep })
  const both = THREE.DoubleSide, materials = {
    thatch: s.material('ijuk', { size: 1.15, bump: 1.7, macro: 0.4, loose: true, shine: 0.45, side: both, patch: { color: `
      // Bundles of fibre run down the slope; some have bleached in the sun. Every half metre a thin tie holds them.
      vec2 run = vec2(dot(vWp, skT), dot(vWp, skB)); float lock = vnoise(vec2(run.x * 17., run.y * 1.3)) * .6 + vnoise(vec2(run.x * 43. + 7., run.y * 2.6)) * .4;
      diffuseColor.rgb *= .38 + 1.3 * lock * lock * 1.6;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.062, .06, .058), .55 * smoothstep(.62, .9, vnoise(vec2(run.x * 29. + 3., run.y * .9))) * smoothstep(.35, .7, fbm(vWp.xz * .5 + vWp.y * .6)));
      float tie = smoothstep(.988, .998, abs(sin(run.y * 5.7 + vnoise(run * 1.1) * .5))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.06, .055, .05), .4 * tie * step(.42, vnoise(run * vec2(1.7, 5.7))));` } }),
    slat: s.plain(0.72, 0, { color: 'float slat = abs(fract(vWp.y * 13.) - .5) * 2.; diffuseColor.rgb *= mix(.25, 1.1, smoothstep(.04, .3, slat)) * (.7 + .5 * vnoise(vec2(floor(vWp.y * 13.) * 3.1, (vWp.x + vWp.z) * 1.7)));' }), timber: s.plain(0.5, 0, { color: 'diffuseColor.rgb *= .7 + .55 * vnoise(vec2((vWp.x + vWp.z) * 46., vWp.y * 2.4)) + .2 * vnoise(vWp.xy * 3.);' }), dark: s.plain(0.6), grey: s.material('concrete', { macro: 0.4, stain: 0.3 }), stone: s.plain(0.7),
    red: s.plain(0.42), paint: s.plain(0.5), silver: s.plain(0.4, 0.15), trimline: s.plain(0.55), gilt: s.plain(0.45, 0.3), metal: s.plain(0.34, 0.75, { shine: '1.' }), vineflat: s.plain(0.6),
    lace: s.plain(0.5, 0, { color: 'vec2 q = vec2(dot(vWp.xz, vec2(.71)), vWp.y) * 62.; diffuseColor.rgb *= mix(.2, 1., smoothstep(.08, .3, abs(sin(q.x + q.y) * sin(q.x - q.y)))) * .62;' }),
    floor: s.material('granite', { size: 0.9, rough: 0.42, shine: 0.9, macro: 0.25 }), tread: s.material('granite', { size: 1.2, rough: 0.55, macro: 0.3 }),
    vine: painted('vine', 0.55), scroll: painted('scroll', 0.5), weave: painted('weave', 0.6, 0.003), trim: painted('trim', 0.55, 0.004), shutter: painted('shutter', 0.45), square: painted('square', 0.5), joints: painted('joints', 0.7, 0.012),
  }
  const put = (make: (k: Mason, straw: Thatch) => void, x: number, north: number, turn: number, seed: number) => {
    const k = new Mason(), straw = new Thatch(k, seed)
    make(k, straw)
    const g = k.build(materials)
    g.add(straw.mesh())
    g.position.copy(at(x, north, G))
    g.rotation.y = turn
    group.add(g)
  }
  const deg = Math.PI / 180, west = -90 * deg
  put((k, t) => { longHouse(k, t, rnd); porch(k, t) }, YARD.x, YARD.north, 2.4 * deg, 5)
  put(barn, -81.23, 224.84, west + 3.5 * deg, 6)
  put(barn, -64.8, 226.05, west + 3.5 * deg, 7)
  put((k, t) => endHouse(k, t, rnd), -39.2, 233.4, west + 3.9 * deg, 8)

  // Courtyard of dark six-sided pavers with a kerb on the garden side.
  const k = new Mason(), flat = (ring: P2[], up: number, mat: string, color: THREE.Color) => k.add(mat, new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x, n]) => new THREE.Vector2(x, n)))).rotateX(-Math.PI / 2), color, new THREE.Matrix4().makeTranslation(0, G + up, 0))
  const south = (x: number) => 222.75 + (x + 84) * 0.082
  flat([[-105, 206], [-93.5, 206], [-91.5, south(-91.5)], [-43, south(-43)], [-41.5, 206], [-37, 206], [-37, 252], [-54, 243], [-54, 236], [-105, 234]], 0.03, 'yard', c(0.1, 0.094, 0.086))
  for (let x = -90.5; x < -43.5; x += 1) k.box('grey', c(0.2, 0.195, 0.185), x + 0.5, G + 0.06, -south(x + 0.5) + 0.06, 1.01, 0.2, 0.12, 0.082)
  // Pool with a pale blue rim and dark boulders behind the hedge.
  for (const [x, n, w, d] of [[-66, 220.9, 15, 0.3], [-66, 215.4, 15, 0.3], [-73.4, 218.1, 0.3, 5.8], [-58.6, 218.1, 0.3, 5.8]]) k.box('paint', c(0.13, 0.27, 0.36), x, G + 0.22, -n, w, 0.62, d)
  k.box('pool', c(0.02, 0.05, 0.06), -66, G + 0.2, -218.1, 14.6, 0.1, 5.4)
  const boulder = (x: number, n: number, r: number, tall: number, seed: number) => {
    const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position, q = new THREE.Vector3(), h = random(seed), w = Array.from({ length: 9 }, () => V(h() - 0.5, h() - 0.5, h() - 0.5).normalize()), cut = w.map(() => lerp(0.62, 0.9, h()))
    for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); let s = 1; w.forEach((d, j) => { const e = q.dot(d); if (e * s > cut[j]) s = cut[j] / e }); q.multiplyScalar(s * (1 + 0.035 * Math.sin(q.x * 9 + seed) * Math.sin(q.y * 11) * Math.sin(q.z * 8))); p.setXYZ(i, q.x * r, q.y * tall, q.z * r * 0.85) }
    g.computeVertexNormals()
    k.add('rock', g, c(0.075, 0.078, 0.085), new THREE.Matrix4().makeRotationY(seed).setPosition(x, G + tall * 0.55, -n))
  }
  boulder(-76.6, 219.9, 1.5, 1.25, 3); boulder(-77.9, 220.6, 0.9, 0.55, 5); boulder(-73.8, 219.2, 0.7, 0.45, 8)
  // Lamp post with four globes near the end of the yard.
  k.drum('lampiron', c(0.03, 0.09, 0.07), -60.5, -235.4, G, G + 3.3, 0.09, 0.05, 10)
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, p = V(-60.5 + Math.cos(a) * 0.45, G + 3.25, -235.4 + Math.sin(a) * 0.45); k.rod('lampiron', c(0.03, 0.09, 0.07), V(-60.5, G + 2.9, -235.4), p, 0.022, 5).add('globe', new THREE.SphereGeometry(0.15, 14, 10), c(0.75, 0.75, 0.7), new THREE.Matrix4().makeTranslation(p.x, p.y + 0.17, p.z)) }
  const yard = k.build({
    yard: s.material('hexpaver', { macro: 0.55, bump: 1.3, rough: 0.92, shine: 0.45, patch: { color: `
      // Damp, moss in the joints and paths worn pale by feet.
      float damp = fbm(vWp.xz * .23 + 4.); diffuseColor.rgb *= .72 + .5 * damp; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.04, .048, .022), .45 * smoothstep(.45, .2, arm.r) * smoothstep(.42, .7, fbm(vWp.xz * .6)));`, rough: 'roughnessFactor *= mix(.72, 1., smoothstep(.35, .55, damp));' } }),
    grey: s.material('concrete', { macro: 0.4 }), paint: s.plain(0.55, 0, { color: 'diffuseColor.rgb *= .7 + .5 * fbm(vWp.xz * 1.1 + vWp.y);' }), pool: s.plain(0.08), rock: s.material('concrete', { size: 1.4, bump: 2, macro: 0.6 }), lampiron: s.plain(0.4, 0.3), globe: s.plain(0.3),
  })
  for (const m of yard.children) if (m instanceof THREE.Mesh && m.name === 'yard') m.castShadow = false
  group.add(yard)

  // Clipped hedges, flowering shrubs and trees where the photographs show them.
  const hedge = (a: P2, b: P2, tall: number, rows = 2) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (b[0] - a[0]) / l, v = (b[1] - a[1]) / l; for (let d = 0; d < l; d += 0.36) for (let r = 0; r < rows; r++) { const o = (r - (rows - 1) / 2) * 0.4; extra.push({ type: 13, x: a[0] + u * d - v * o + (rnd() - 0.5) * 0.08, north: a[1] + v * d + u * o + (rnd() - 0.5) * 0.08, base: G - 0.02, height: tall * lerp(0.93, 1.06, rnd()) }) } }
  hedge([-92, 234.7], [-75.6, 235.3], 0.62); hedge([-90.8, south(-90.8) - 0.62], [-43.6, south(-43.6) - 0.62], 0.68, 3)
  hedge([-69, 235.9], [-55, 236.5], 0.6); hedge([-67.5, 234.6], [-62.5, 234.9], 0.5, 2); hedge([-61, 233.9], [-56, 234.1], 0.55, 2)
  hedge([-42.4, 246], [-41.6, 236.4], 0.55); hedge([-41.2, 230.6], [-40.4, 219], 0.55); hedge([-75, 213.4], [-46, 214.6], 0.7)
  for (const [x, n, h] of [[-66.2, 235.4, 1.9], [-64.7, 235.6, 2.2], [-63.2, 235.7, 1.8], [-57.4, 235.2, 1.6]]) extra.push({ type: 14, x, north: n, base: G, height: h })
  for (const [x, n, h] of [[-42.6, 236.1, 2.3], [-42.1, 230.8, 2.2], [-88.4, 235.3, 1.7], [-90.4, 235, 1.4], [-55.4, 221.9, 1.3], [-79.2, 220.6, 0.9]]) extra.push({ type: 7, x, north: n, base: G, height: h })
  extra.push({ type: 10, x: -69.5, north: 212.6, base: G, height: 2.7 })
  for (const [type, x, n, h] of [[0, -58, 206, 15], [1, -47, 209.5, 13], [0, -44, 200, 17], [2, -70, 199, 16], [1, -80, 203, 13], [0, -30, 205, 16], [1, -24, 222, 14], [0, -12, 230, 17], [2, -18, 214, 18], [0, -14, 246, 16]]) extra.push({ type, x, north: n, base: G, height: h })

  const walk = (pts: P2[], speed: number, from: number) => people.push({ pos: at(pts[0][0], pts[0][1], G + 0.03), turn: 0, pose: 'walk', speed, from, path: pts.map(([x, n]) => at(x, n, G + 0.03)) })
  walk([[-88, 229.4], [-56, 230.4]], 0.95, 25.4); walk([[-88, 230.1], [-56, 231.1]], 0.95, 25.1); walk([[-50, 228.4], [-84, 226.9]], 0.9, 1)
  for (const [x, n, turn] of [[-62.6, 229, -1.9], [-62.1, 228.1, -1.2], [-49.5, 232.6, 1.5], [-50.4, 233.4, 2.4], [-71.6, 232.6, 0.6]]) people.push({ pos: at(x, n, G + 0.03), turn, pose: 'stand' })
  return group
}
