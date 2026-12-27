import * as THREE from 'three'
import { lerp, random } from '../engine/shared'
import { Mason, line, sheet } from './build'
import type { Visitor } from './folk'
import type { Extra } from './forest'
import { at, type P2 } from './land'
import { Thatch, beam, board, through } from './pavilion'
import type { Surfaces } from './surfaces'

/**
 * North Sumatra: two of the houses around its square. Places come from the map;
 * sizes from a photograph of 5 May 2025, whose camera was worked out from the
 * corners of three houses (they agree within 12 pixels). Parts that the
 * photograph hides, such as the middle of the carved front, follow the usual
 * form of such a house and are estimates.
 */
export const SQUARE = { ground: 3.85, box: [12, 206, 66, 276] as [number, number, number, number] }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const WHITE = c(1, 1, 1), RED = c(0.42, 0.026, 0.04), BROWN = c(0.165, 0.062, 0.03), POST = c(0.15, 0.085, 0.082), INK = c(0.011, 0.011, 0.012), PLASTER = c(0.5, 0.475, 0.425), GLASS = c(0.012, 0.014, 0.017), ROOF = c(0.0235, 0.0245, 0.0285)

/** Head of a water buffalo on a curved neck: black, looks along +x, rises from the tip of a gable. */
function buffalo(k: Mason, tip: THREE.Vector3, turn: number, size: number) {
  const m = new THREE.Matrix4().compose(tip, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), V(size, size, size)), put = (g: THREE.BufferGeometry) => k.add('horn', g, INK, m)
  const tube = (pts: [number, number, number, number][], n = 10) => {
    const rings = pts.map(([x, y, z, r], i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = V(0, 0, 0).crossVectors(d, Math.abs(d.z) > 0.8 ? V(1, 0, 0) : V(0, 0, 1)).normalize(), u = V(0, 0, 0).crossVectors(s, d)
      return Array.from({ length: n + 1 }, (_, j) => { const w = j / n * Math.PI * 2; return V(x, y, z).addScaledVector(s, Math.cos(w) * r).addScaledVector(u, Math.sin(w) * r) })
    }), pos: number[] = [], index: number[] = []
    rings.forEach((r) => r.forEach((p) => pos.push(p.x, p.y, p.z)))
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; index.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals()
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2))
    put(g)
  }
  tube([[-0.42, -0.42, 0, 0.27], [-0.2, 0.02, 0, 0.225], [0.06, 0.36, 0, 0.19], [0.3, 0.55, 0, 0.165], [0.44, 0.58, 0, 0.15]])
  tube([[0.34, 0.62, 0, 0.1], [0.45, 0.6, 0, 0.158], [0.58, 0.49, 0, 0.125], [0.72, 0.31, 0, 0.088], [0.79, 0.21, 0, 0.082], [0.815, 0.175, 0, 0.03]])
  for (const s of [-1, 1]) {
    tube([[0.42, 0.68, s * 0.08, 0.062], [0.4, 0.71, s * 0.26, 0.056], [0.36, 0.76, s * 0.46, 0.046], [0.31, 0.88, s * 0.6, 0.034], [0.27, 1.04, s * 0.65, 0.02], [0.26, 1.16, s * 0.63, 0.004]], 7)
    tube([[0.36, 0.6, s * 0.12, 0.02], [0.32, 0.6, s * 0.24, 0.05], [0.3, 0.57, s * 0.33, 0.006]], 6)
  }
}

/** Red bracket that curls up at the end of a beam. Lies in the plane of x and y, opens to -x. */
function curl(k: Mason, p: THREE.Vector3, turn: number, size: number, mat: string, color: THREE.Color, thick = 0.16) {
  const outer = (t: number) => { const a = lerp(-Math.PI / 2, -Math.PI * 1.62, t); return V(Math.cos(a) * 0.5 - 0.1, Math.sin(a) * 0.52 + 0.52, 0) }, inner = (t: number) => { const a = lerp(-Math.PI / 2, -Math.PI * 1.62, t), r = lerp(0.24, 0.42, t); return V(Math.cos(a) * r - 0.06 + t * 0.03, Math.sin(a) * r + 0.6, 0) }
  const pts = [V(0.5, 0, 0), ...line(26, outer), ...line(26, (t) => inner(1 - t)), V(0.5, 0.34, 0)], s = new THREE.Shape(pts.map((v) => new THREE.Vector2(v.x, v.y)))
  k.add(mat, new THREE.ExtrudeGeometry(s, { depth: thick / size, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }).translate(0, 0, -thick / size / 2), color, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), V(size, size, size)))
}

/** Board from a to b with a picture on its front. Up is `up`, the picture repeats every `size` metres. */
function strip(k: Mason, mat: string, a: THREE.Vector3, b: THREE.Vector3, up: THREE.Vector3, out: THREE.Vector3, size: number, color = WHITE, rows = 1) {
  const l = a.distanceTo(b), o = out.clone().normalize().multiplyScalar(0.02), q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [a.clone(), b.clone(), b.clone().add(up), a.clone().add(up)].map((v) => v.add(o)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]
  if (V(0, 0, 0).crossVectors(b.clone().sub(a), up).dot(out) < 0) { [q[0], q[1], q[2], q[3]] = [q[1], q[0], q[3], q[2]] }
  board(k, mat, color, q, Math.max(1, Math.round(l / size)), rows)
}

/** Rows of rails between stout posts with a flared foot, as below every house here. */
function stilts(k: Mason, pts: P2[], top: number, rails: number[], w = 0.27) {
  pts.forEach(([x, z], i) => {
    k.box('post', POST, x, top / 2 + 0.05, z, w, top - 0.1, w).box('post', POST, x, 0.16, z, w * 1.25, 0.32, w * 1.25).box('post', POST, x, 0.38, z, w * 1.12, 0.14, w * 1.12).box('concrete', c(0.2, 0.19, 0.175), x, 0.03, z, w * 1.7, 0.12, w * 1.7)
    const n = pts[i + 1]
    if (n) for (const y of rails) beam(k, 'post', POST, V(x, y, z), V(n[0], y, n[1]), 0.17, 0.09)
  })
}

/** Carved guardian at a corner of the front: head with a crest of curls, bulging eyes, beard and a chain on its chest. */
function figure(k: Mason, o: THREE.Vector3, turn: number, rnd: () => number, size = 1) {
  const m = new THREE.Matrix4().makeRotationY(turn).setPosition(o).scale(V(size, size, size)), put = (g: THREE.BufferGeometry, color: THREE.Color, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => k.add('carved', g, color, m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeScale(sx, sy, sz)))
  const dark = c(0.055, 0.04, 0.032), gold = c(0.2, 0.125, 0.055), grey = c(0.24, 0.225, 0.2), ball = () => new THREE.SphereGeometry(1, 18, 14), ring = (r: number, w: number) => new THREE.TorusGeometry(r, w, 7, 18)
  put(ball(), dark, 0, -0.12, -0.04, 0.24, 0.55, 0.2); put(ball(), gold, 0, 0.3, 0.02, 0.21, 0.27, 0.2); put(ball(), dark, 0, 0.1, 0.14, 0.13, 0.1, 0.14); put(ball(), gold, 0, 0.27, 0.21, 0.045, 0.085, 0.07)
  for (const e of [-1, 1]) {
    put(ball(), grey, e * 0.09, 0.36, 0.17, 0.052, 0.05, 0.04); put(ball(), c(0.01, 0.01, 0.01), e * 0.09, 0.355, 0.205, 0.022, 0.022, 0.018); put(ring(0.075, 0.014), dark, e * 0.09, 0.37, 0.175)
    put(new THREE.ConeGeometry(0.03, 0.1, 6), grey, e * 0.06, 0.1, 0.24); put(ball(), dark, e * 0.2, -0.22, 0.1, 0.08, 0.2, 0.09); put(ball(), gold, e * 0.17, -0.42, 0.14, 0.07, 0.07, 0.08)
    for (let i = 0; i < 6; i++) { const a = 0.35 + i * 0.36, r = 0.27 + 0.03 * rnd(); put(ring(0.065 - i * 0.004, 0.02), i % 2 ? grey : gold, e * Math.sin(a) * r, 0.36 + Math.cos(a) * r * 1.25, 0.06 - 0.02 * i) }
    for (let i = 0; i < 4; i++) put(ring(0.045, 0.015), i % 2 ? gold : grey, e * (0.05 + i * 0.045), -0.02 - i * 0.035, 0.2 - i * 0.02)
  }
  for (let i = 0; i < 5; i++) put(ball(), i % 2 ? grey : gold, 0, 0.64 + i * 0.05, 0.03 - i * 0.01, 0.05 - i * 0.006, 0.045, 0.05)
  for (let i = 0; i < 9; i++) { const a = i / 8 * Math.PI; put(ball(), grey, Math.cos(a) * 0.15, -0.14 - Math.sin(a) * 0.14, 0.17, 0.018, 0.018, 0.018) }
}

/** Window with a slatted head and two dark panes, on a wall whose outside looks along `out`. */
function window_(k: Mason, p: THREE.Vector3, across: THREE.Vector3, up: THREE.Vector3, w: number, h: number) {
  const out = V(0, 0, 0).crossVectors(across, up).normalize(), at_ = (u: number, v: number, o: number) => p.clone().addScaledVector(across, u * w).addScaledVector(up, v * h).addScaledVector(out, o), frame = c(0.03, 0.022, 0.02)
  board(k, 'glass', GLASS, [at_(-0.5, 0, 0.03), at_(0.5, 0, 0.03), at_(0.5, 1, 0.03), at_(-0.5, 1, 0.03)], 1, 1)
  for (const [a, b, t] of [[[-0.5, 0], [-0.5, 1], 0.075], [[0.5, 0], [0.5, 1], 0.075], [[-0.53, 0], [0.53, 0], 0.09], [[-0.53, 1], [0.53, 1], 0.08], [[-0.5, 0.72], [0.5, 0.72], 0.07], [[0, 0], [0, 0.72], 0.085]] as [P2, P2, number][]) beam(k, 'trim', frame, at_(a[0], a[1], 0.05), at_(b[0], b[1], 0.05), t, 0.08)
  for (let i = 1; i < 9; i++) beam(k, 'trim', frame, at_(-0.5 + i / 9, 0.73, 0.045), at_(-0.5 + i / 9, 1, 0.045), 0.032, 0.03)
}

/** Edge of a gable: a board of red squares or carving that follows the roof, with a dark lip above it. */
function verge(k: Mason, mat: string, path: THREE.Vector3[], drop: THREE.Vector3, out: THREE.Vector3, size: number, color = WHITE) {
  let run = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = a.distanceTo(b), o = out.clone().multiplyScalar(0.03), q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [a.clone().add(drop).add(o), b.clone().add(drop).add(o), b.clone().add(o), a.clone().add(o)]
    if (V(0, 0, 0).crossVectors(q[1].clone().sub(q[0]), q[3].clone().sub(q[0])).dot(out) < 0) { [q[0], q[1], q[2], q[3]] = [q[1], q[0], q[3], q[2]] }
    const g = new THREE.BufferGeometry(), flip = q[0].distanceTo(a.clone().add(drop).add(o)) > 0.001, u0 = run / size, u1 = (run + l) / size
    g.setAttribute('position', new THREE.Float32BufferAttribute(q.flatMap((v) => [v.x, v.y, v.z]), 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(flip ? [u1, 0, u0, 0, u0, 1, u1, 1] : [u0, 0, u1, 0, u1, 1, u0, 1], 2))
    g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals()
    k.add(mat, g, color)
    beam(k, 'lip', INK, a.clone().addScaledVector(out, -0.05), b.clone().addScaledVector(out, -0.05), 0.06, 0.16)
    run += l
  }
}

/** Shell between two rows of points: tiles above, boards or plaster below. */
function cover(k: Mason, rows: THREE.Vector3[][], eye: THREE.Vector3, under: [string, THREE.Color], thick = 0.1) {
  sheet(k, 'shingle', ROOF, rows, eye)
  sheet(k, under[0], under[1], rows.map((r) => r.map((p) => p.clone().add(V(0, -thick, 0)))), eye, true)
}

/**
 * Brown house with two leaning gables and a tower on the crossing. Local
 * frame: x to the east, z to the south, origin where the ridges cross.
 */
function brownHouse(k: Mason) {
  const L = 11, W = 5.95, EAVE = 5.95, BASE = 6.85, bl = 9.48, bw = 4.17, up = V(0, 60, 0), soffit: [string, THREE.Color] = ['plaster', PLASTER]
  const ridge = through([[0, 10.45], [2.8, 10.56], [4.26, 10.7], [5.78, 10.92], [7.84, 11.36], [8.55, 11.55], [9.9, 12.05], [10.97, 12.6], [11.33, 12.85]])
  // Long roof from east to west.
  for (const s of [-1, 1]) {
    const row = (q: number) => line(48, (t) => { const u = t * 2 - 1, r = V(u * 11.33, ridge(Math.abs(u) * 11.33), 0), e = V(u * bl, BASE, s * bw); r.lerp(e, q); r.y -= 0.34 * 4 * q * (1 - q) * (1 - 0.6 * u * u); return r })
    cover(k, line(10, (t) => V(t, 0, 0)).map((v) => row(v.x)), V(0, 60, s * 40), soffit)
  }
  // Skirt all round, with a red carved edge.
  const ring = (l: number, w: number, y: number) => [V(-l, y, w), V(l, y, w), V(l, y, -w), V(-l, y, -w), V(-l, y, w)], inner = ring(bl, bw, BASE), outer = ring(L, W, EAVE)
  for (let i = 0; i < 4; i++) {
    const n = 12, mid = outer[i].clone().add(outer[i + 1]).multiplyScalar(0.5), out = mid.clone().setY(0).normalize()
    cover(k, [0, 0.5, 1].map((q) => line(n, (t) => { const p = inner[i].clone().lerp(inner[i + 1], t).lerp(outer[i].clone().lerp(outer[i + 1], t), q); p.y -= 0.05 * 4 * q * (1 - q); return p })), mid.clone().addScaledVector(out, 40).add(up), ['boards', c(0.07, 0.032, 0.02)])
    strip(k, 'redband', outer[i].clone().add(V(0, -0.3, 0)), outer[i + 1].clone().add(V(0, -0.3, 0)), V(0, 0.27, 0), out, 0.34)
    beam(k, 'lip', INK, outer[i].clone().add(V(0, 0.01, 0)), outer[i + 1].clone().add(V(0, 0.01, 0)), 0.07, 0.12)
    beam(k, 'lip', INK, outer[i].clone().add(V(0, -0.31, 0)), outer[i + 1].clone().add(V(0, -0.31, 0)), 0.05, 0.06)
  }
  // Leaning gables at both ends. The boarded wall behind them stops below the ridge.
  const TOP = ridge(bl - 0.95) - 0.22
  for (const s of [-1, 1]) {
    const tip = V(s * 11.33, 12.85, 0), out = V(s, -0.12, 0).normalize(), foot = (z: number) => V(s * bl, BASE, z * bw), edge = (z: number, q: number) => { const p = tip.clone().lerp(foot(z), q); p.y -= 0.34 * 0.4 * 4 * q * (1 - q); return p }
    for (const z of [-1, 1]) {
      verge(k, 'bricks', line(12, (t) => edge(z, t)), V(0, -0.24, 0).addScaledVector(V(0, 0, -z), 0.13), out, 0.42)
      // Pale panels between the edge and the wall behind it, with thin battens.
      const back = (q: number) => V(s * (bl - 0.95), lerp(TOP, BASE + 0.1, q), z * lerp(0.05, bw - 0.25, q)), eye = V(s * 40, -10, 0)
      sheet(k, 'plaster', PLASTER, [line(12, (t) => edge(z, t).add(V(-s * 0.05, -0.3, -z * 0.1))), line(12, back)], eye)
    }
    const x = s * (bl - 0.9), tri = (y: number) => (TOP - y) / (TOP - BASE) * (bw - 0.3)
    const wallAt = (y0: number, y1: number, mat: string, color: THREE.Color, o: number, size = 1) => { const q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [V(x + s * o, y0, -s * tri(y0)), V(x + s * o, y0, s * tri(y0)), V(x + s * o, y1, s * tri(y1)), V(x + s * o, y1, -s * tri(y1))]; if (s > 0) { [q[0], q[1], q[2], q[3]] = [q[1], q[0], q[3], q[2]] } board(k, mat, color, q, Math.max(1, Math.round(tri(y0) * 2 / size)), 1, 4) }
    wallAt(BASE, TOP - 0.02, 'boards', BROWN, 0)
    wallAt(9.42, 9.74, 'signs', WHITE, 0.07, 1.3)
    // Red carved beam at the foot, a hanging ornament of beads under the tip.
    k.box('red', RED, s * (bl - 0.07), BASE + 0.13, 0, 0.14, 0.4, bw * 1.8)
    strip(k, 'scrolls', V(s * bl, BASE - 0.03, -bw * 0.89), V(s * bl, BASE - 0.03, bw * 0.89), V(0, 0.32, 0), V(s, 0, 0), 1.35)
    const crest = new THREE.Shape(([[-0.52, 0], [-0.3, 0.1], [-0.4, 0.3], [-0.2, 0.25], [-0.17, 0.46], [0.17, 0.46], [0.2, 0.25], [0.4, 0.3], [0.3, 0.1], [0.52, 0]] as P2[]).map(([x, y]) => new THREE.Vector2(x, y)))
    k.add('red', new THREE.ExtrudeGeometry(crest, { depth: 0.09, bevelEnabled: false }).rotateY(Math.PI / 2), RED, new THREE.Matrix4().makeTranslation(s * (bl - 0.06) - 0.045, BASE + 0.32, 0))
    const bead = (x: number, y: number, z: number, r: number, color: THREE.Color) => k.add('bead', new THREE.SphereGeometry(r, 6, 5), color, new THREE.Matrix4().makeTranslation(x, y, z))
    for (let i = 0; i < 24; i++) bead(s * 10.75, 12 - i * 0.078, Math.sin(i * 1.3) * 0.012, i > 19 ? 0.05 : 0.034, c(0.6, 0.58, 0.52))
    for (const z of [-1, 1]) for (let i = 0; i < 22; i++) { const u = i / 21; bead(s * 10.72, lerp(11.75, 10.95, u) - 0.62 * 4 * u * (1 - u) * 0.6, z * 0.34 * Math.sin(u * Math.PI * 0.94), 0.026, i % 3 ? c(0.05, 0.04, 0.035) : c(0.55, 0.53, 0.47)) }
    buffalo(k, tip.clone().add(V(s * 0.06, 0.14, 0)), s > 0 ? 0 : Math.PI, 0.76)
  }
  // Short roof to the south over the stairs.
  const south = through([[0, 10.3], [1.12, 10.13], [3.63, 9.5], [4.97, 9.32], [6.25, 9.5], [7.1, 9.85]])
  for (const s of [-1, 1]) cover(k, line(8, (t) => V(t, 0, 0)).map((v) => line(20, (t) => { const r = V(0, south(t * 7.1), t * 7.1).lerp(V(s * 1.95, 6.55, lerp(1, 5.6, t)), v.x); r.y -= 0.5 * v.x * (1 - v.x); return r })), V(s * 40, 60, 10), soffit)
  for (const s of [-1, 1]) verge(k, 'bricks', line(8, (t) => { const r = V(0, 9.85, 7.1).lerp(V(s * 1.95, 6.55, 5.6), t); r.y -= 0.5 * t * (1 - t); return r }), V(-s * 0.12, -0.22, 0), V(0, -0.1, 1).normalize(), 0.42)
  board(k, 'boards', BROWN, [V(-1.7, 6.6, 5.1), V(1.7, 6.6, 5.1), V(0.02, 9.4, 5.6), V(-0.02, 9.4, 5.6)], 1, 1)
  buffalo(k, V(0, 9.98, 7.14), -Math.PI / 2, 0.68)

  // Walls lean outwards. South and west have windows.
  const F = 2.72, lo = [9.35, 4.35], hi = [9.7, 4.68], corner = (x: number, z: number, y: number) => { const t = (y - F) / (EAVE - F); return V(x * lerp(lo[0], hi[0], t), y, z * lerp(lo[1], hi[1], t)) }
  for (const [a, b] of [[[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]]] as [P2, P2][]) board(k, 'boards', BROWN, [corner(a[0], a[1], F - 0.1), corner(b[0], b[1], F - 0.1), corner(b[0], b[1], EAVE + 0.2), corner(a[0], a[1], EAVE + 0.2)], 1, 1, 6)
  for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) beam(k, 'trim', c(0.1, 0.04, 0.022), corner(x, z, F), corner(x, z, EAVE), 0.14)
  const lean = V(-(hi[0] - lo[0]), EAVE - F, 0).normalize(), leanS = V(0, EAVE - F, hi[1] - lo[1]).normalize()
  for (const z of [-2.55, 0.35, 3.05]) window_(k, V(-lerp(lo[0], hi[0], 0.29), 3.62, z), V(0, 0, 1), lean, 1.36, 1.5)
  for (const x of [-7.75, -5.1, 2.6, 5.2, 7.8]) window_(k, V(x, 3.55, lerp(lo[1], hi[1], 0.27)), V(1, 0, 0), leanS, 1.34, 1.42)
  // Red carved beam below the wall, which curls up at the corners; posts and rails under it.
  const B = 2.14, bh = 0.56, bx = 9.72, bz = 4.72
  for (const [a, b, out] of [[V(-bx, B, bz), V(bx, B, bz), V(0, 0, 1)], [V(-bx, B, -bz), V(-bx, B, bz), V(-1, 0, 0)], [V(bx, B, bz), V(bx, B, -bz), V(1, 0, 0)]] as [THREE.Vector3, THREE.Vector3, THREE.Vector3][]) {
    beam(k, 'red', RED, a.clone().add(V(0, bh / 2, 0)).addScaledVector(out, -0.07), b.clone().add(V(0, bh / 2, 0)).addScaledVector(out, -0.07), bh, 0.15, Math.abs(out.x) > 0.5 ? Math.PI / 2 : 0)
    strip(k, 'scrolls', a.clone().add(V(0, 0.06, 0)), b.clone().add(V(0, 0.06, 0)), V(0, bh - 0.12, 0), out, 1.72)
  }
  curl(k, V(-bx - 0.42, B + 0.02, bz - 0.1), 0, 0.98, 'red', RED); curl(k, V(-bx + 0.06, B + 0.02, -bz - 0.5), -Math.PI / 2, 0.98, 'red', RED); curl(k, V(bx + 0.42, B + 0.02, bz - 0.1), Math.PI, 0.98, 'red', RED)
  k.box('dark', INK, 0, 2.05, 0, 18.6, 0.12, 8.7)
  const south_: P2[] = Array.from({ length: 8 }, (_, i) => [-9.55 + i * 2.73, 4.55]), west_: P2[] = Array.from({ length: 6 }, (_, i) => [-9.55, 4.55 - i * 1.84])
  stilts(k, south_, B, [0.36, 1.12, 1.88]); stilts(k, west_, B, [0.36, 1.12, 1.88]); stilts(k, south_.map(([x]) => [x, 1.5]), B, [1.12]); stilts(k, south_.map(([x]) => [x, -1.6]), B, [1.12])

  // Tower: a boarded shaft, a small roof with four leaning gables, a lantern and a cap.
  const X = -0.3, Z = -0.35
  k.box('boards', BROWN, X, 11.4, Z, 2.1, 2.7, 2.1)
  const hip = (y: number, w: number, y1: number, w1: number, mat = 'bricks') => {
    const low = ring(w, w, y).map((p) => p.add(V(X, 0, Z))), top = ring(w1, w1, y1).map((p) => p.add(V(X, 0, Z)))
    for (let i = 0; i < 4; i++) { const m = low[i].clone().add(low[i + 1]).multiplyScalar(0.5), o = m.clone().sub(V(X, y, Z)).normalize(); cover(k, [line(4, (t) => top[i].clone().lerp(top[i + 1], t)), line(4, (t) => low[i].clone().lerp(low[i + 1], t))], m.clone().addScaledVector(o, 30).add(up), ['boards', c(0.06, 0.03, 0.02)], 0.07); strip(k, mat, low[i].clone().add(V(0, -0.17, 0)), low[i + 1].clone().add(V(0, -0.17, 0)), V(0, 0.16, 0), o, 0.42); beam(k, 'lip', INK, low[i], low[i + 1], 0.05, 0.09) }
  }
  hip(12.62, 1.6, 13.12, 0.95)
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, d = V(Math.cos(a), 0, Math.sin(a)), n = V(-Math.sin(a), 0, Math.cos(a)), o = V(X, 0, Z), tip = o.clone().addScaledVector(d, 2.32).setY(14.75), mid = o.clone().setY(13.75), foot = (s: number) => o.clone().addScaledVector(d, 1.42).addScaledVector(n, s * 1.05).setY(12.72)
    for (const s of [-1, 1]) {
      cover(k, [line(6, (t) => { const p = mid.clone().lerp(tip, t); p.y -= 0.18 * 4 * t * (1 - t) * 0.5; return p }), line(6, (t) => o.clone().addScaledVector(n, s * 1.05).setY(12.72).lerp(foot(s), t))], o.clone().addScaledVector(n, s * 30).add(up), soffit, 0.05)
      verge(k, 'bricks', line(5, (t) => tip.clone().lerp(foot(s), t)), V(0, -0.17, 0).addScaledVector(n, -s * 0.07), d, 0.42)
    }
    const w = o.clone().addScaledVector(d, 1.02)
    board(k, 'boards', BROWN, [w.clone().addScaledVector(n, -0.95).setY(12.8), w.clone().addScaledVector(n, 0.95).setY(12.8), w.clone().addScaledVector(n, 0.04).setY(14.2), w.clone().addScaledVector(n, -0.04).setY(14.2)].reverse() as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], 1, 1)
    buffalo(k, tip.clone().add(V(0, 0.08, 0)), -a, 0.5)
  }
  k.box('boards', BROWN, X, 14.5, Z, 1.12, 1.9, 1.12)
  hip(15.36, 1.08, 16.25, 0.02)
}

/**
 * Batak Toba house. Local frame: x to the right as one faces the front, z to
 * the viewer, the front of the roof outline at z = 0. The front leans out and
 * the tip of the ridge stands far in front of it.
 */
function tobaHouse(k: Mason, straw: Thatch, rnd: () => number) {
  const D = 24.8, H = 7.1, ridge = through([[-12.4, 13.05], [-10.16, 13.25], [-7.86, 13.83], [-5.77, 14.39], [-3.8, 15.05], [-1.88, 15.84], [-0.14, 16.51], [1.5, 17.1], [2.45, 17.5]]), up = (z: number) => ridge(z > -D / 2 ? z : -D - z)
  const span = (t: number) => { const u = t * 2 - 1; return -D / 2 + Math.sign(u) * (1 - (1 - Math.abs(u)) ** 1.35) * (D / 2 + 2.45) }, top = (t: number) => V(0, up(span(t)), span(t)), foot = (t: number, s: number) => { const u = (span(t) + D / 2) / (D / 2 + 2.45); return V(s * (H + 0.35 * u * u), 5.75 + 0.25 * u * u, -D / 2 + u * (D / 2 - 0.35)) }
  for (const s of [-1, 1]) straw.slope(top, (t) => foot(t, s), { sag: 0.55, thick: 0.26, cols: 64, rows: 18, loose: 60, fringe: 60 })
  straw.ridge(line(50, (t) => top(t).add(V(0, 0.03, 0))), () => 0.12, 7)
  const edge = (s: number, q: number) => { const p = top(1).lerp(foot(1, s), q); p.y -= 0.55 * 4 * q * (1 - q); return p }, out = V(0, -0.25, 1).normalize()
  // Carved board along the edge and pale panels behind it.
  for (const s of [-1, 1]) {
    verge(k, 'red', line(20, (t) => edge(s, t)), V(-s * 0.4, -0.5, -0.04), V(0, -0.25, 0.9), 1, RED)
    verge(k, 'gorga', line(20, (t) => edge(s, t).add(V(-s * 0.05, -0.06, 0.04))), V(-s * 0.3, -0.38, -0.04), out, 1.3)
    verge(k, 'red', line(20, (t) => edge(s, t).add(V(-s * 0.4, -0.5, -0.14))), V(-s * 0.26, -0.32, 0), V(0, -0.25, 0.9), 1, RED)
    verge(k, 'gorga', line(20, (t) => edge(s, t).add(V(-s * 0.43, -0.54, -0.12))), V(-s * 0.18, -0.22, 0), out, 1.3)
    const back = (q: number) => { const e = edge(s, lerp(0.16, 1, q)); return V(e.x * 0.8, e.y - 0.9, lerp(-0.3, -1.9, q)) }
    sheet(k, 'plaster', PLASTER, [line(18, (t) => edge(s, t).add(V(-s * 0.3, -0.4, -0.1))), line(18, back)], V(0, 4, 40))
    for (const q of [0.3, 0.55, 0.8]) beam(k, 'gorgared', RED, edge(s, q).add(V(-s * 0.36, -0.46, -0.12)), back(q), 0.09)
  }
  const wide = (y: number) => { let q = 0.5; for (let i = 0, d = 0.25; i < 14; i++, d /= 2) q += edge(1, q).y > y ? d : -d; const e = edge(1, q); return { x: e.x, z: e.z } }
  const face = (y0: number, y1: number, mat: string, back: number, inset: number, size: number, color = WHITE) => { const a = wide(y0), b = wide(y1), xa = Math.max(0.03, a.x - inset), xb = Math.max(0.03, b.x - inset); board(k, mat, color, [V(-xa, y0, a.z - back), V(xa, y0, a.z - back), V(xb, y1, b.z - back), V(-xb, y1, b.z - back)], Math.max(1, Math.round(xa * 2 / size)), Math.max(1, Math.round((y1 - y0) / size)), 4) }
  // Tip of the gable: carved field with a round sign, closed by a red beam.
  face(14.75, 17, 'gorga', 0.16, 0.42, 1.25)
  const sign = wide(15.75), disc = (r: number, o: number, mat: string, color: THREE.Color) => k.add(mat, new THREE.CylinderGeometry(r, r, 0.05, 34).rotateX(Math.PI / 2 - 0.25), color, new THREE.Matrix4().makeTranslation(0, 15.72, sign.z - 0.1 + o))
  disc(0.62, 0, 'bead', c(0.62, 0.61, 0.58)); disc(0.3, 0.04, 'bead', c(0.68, 0.67, 0.64)); disc(0.17, 0.07, 'red', RED)
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; k.add('horn', new THREE.CylinderGeometry(0.085, 0.085, 0.05, 14).rotateX(Math.PI / 2 - 0.25), INK, new THREE.Matrix4().makeTranslation(Math.cos(a) * 0.46, 15.72 + Math.sin(a) * 0.45, sign.z - 0.05 - Math.sin(a) * 0.11)) }
  const bar = (y: number, h: number, back: number, inset = 0.3) => { const a = wide(y); beam(k, 'red', RED, V(-a.x + inset, y, a.z - back), V(a.x - inset, y, a.z - back), h + 0.1, 0.16); strip(k, 'gorga', V(-a.x + inset, y - h / 2, a.z - back + 0.09), V(a.x - inset, y - h / 2, a.z - back + 0.09), V(0, h, 0), V(0, 0, 1), 1.3) }
  bar(14.62, 0.34, 0.2); bar(11.35, 0.44, 0.75)
  // Behind it the gable stands back: carved wall, posts and a balcony with a railing.
  const wallZ = -2.3
  board(k, 'gorga', WHITE, [V(-5.6, 7.35, wallZ), V(5.6, 7.35, wallZ), V(0.35, 14.3, wallZ + 1.1), V(-0.35, 14.3, wallZ + 1.1)], 9, 5, 4)
  for (const x of [-2.6, -0.9, 0.9, 2.6]) { const y = 14.2 - Math.abs(x) * 1.25; beam(k, 'red', RED, V(x, 7.3, -1.35), V(x * 0.96, y - 0.4, -1), 0.24); strip(k, 'gorga', V(x - 0.1, 7.4, -1.22), V(x * 0.96 - 0.1, y - 0.5, -0.87), V(0.2, 0, 0), V(0, 0, 1), 1.3) }
  for (const y of [8.35, 9.6]) { const w = lerp(5.1, 3.2, (y - 7.35) / 3.8); beam(k, 'red', RED, V(-w, y, -1.3), V(w, y, -1.3), 0.2); strip(k, 'gorga', V(-w, y - 0.09, -1.19), V(w, y - 0.09, -1.19), V(0, 0.18, 0), V(0, 0, 1), 1.3) }
  for (let i = -13; i <= 13; i++) k.box('red', RED, i * 0.36, 7.85, -1.1, 0.07, 0.8, 0.07)
  beam(k, 'red', RED, V(-5.2, 8.28, -1.1), V(5.2, 8.28, -1.1), 0.12)
  // Front wall in five carved rows between red rails; it leans out as it rises.
  const y0 = 2.95, y1 = 7.2, half = (y: number) => lerp(5.9, 6.75, (y - y0) / (y1 - y0)), zed = (y: number) => lerp(-1.75, -0.95, (y - y0) / (y1 - y0)), p = (u: number, y: number, o = 0) => V(u * half(y), y, zed(y) + o)
  board(k, 'red', RED, [p(-1, y0), p(1, y0), p(1, y1), p(-1, y1)], 1, 1)
  for (const [a, b, n] of [[3.3, 3.95, 8], [4.1, 5, 7], [5.12, 5.62, 9], [5.76, 6.26, 9], [6.4, 7.05, 9]]) for (let i = 0; i < n; i++) {
    const u0 = (i + 0.06) / n * 2 - 1, u1 = (i + 0.94) / n * 2 - 1
    board(k, rnd() < 0.5 ? 'gorga' : 'gorgapale', WHITE, [p(u0, a, 0.03), p(u1, a, 0.03), p(u1, b, 0.03), p(u0, b, 0.03)], 1, 1)
  }
  for (const y of [3.22, 4.02, 5.06, 5.69, 6.33, 7.12]) beam(k, 'red', RED, p(-1.01, y, 0.03), p(1.01, y, 0.03), 0.11, 0.1)
  // Small carved heads between the panels and two large ones at the corners.
  for (let i = 1; i < 7; i++) figure(k, p(i / 7 * 2 - 1, 4.5, 0.1), 0, rnd, 0.5)
  for (const s of [-1, 1]) {
    beam(k, 'red', RED, p(s, y0 - 0.2), p(s, 6.35), 0.3)
    figure(k, p(s * 0.985, 4.35, 0.3), s * 0.35, rnd)
    // Long side walls under the thatch.
    board(k, 'gorga', WHITE, s > 0 ? [V(half(y0), y0, zed(y0)), V(half(y0), y0, -D + 1.8), V(half(y1) - 0.2, 6.1, -D + 1), V(half(y1) - 0.2, 6.1, zed(6.1))] : [V(-half(y0), y0, -D + 1.8), V(-half(y0), y0, zed(y0)), V(-half(y1) + 0.2, 6.1, zed(6.1)), V(-half(y1) + 0.2, 6.1, -D + 1)], 17, 2)
  }
  // Great beam below with black and white scrolls, on stone-footed posts.
  k.box('red', RED, 0, 2.6, -1.72, 13.3, 0.98, 0.5).box('red', RED, 0, 3.08, -1.5, 13.6, 0.1, 0.8)
  strip(k, 'gorgadark', V(-6.6, 2.27, -1.46), V(6.6, 2.27, -1.46), V(0, 0.66, 0), V(0, 0, 1), 1.9)
  for (const s of [-1, 1]) { strip(k, 'gorgadark', V(s * 6.45, 2.27, -1.5), V(s * 6.45, 2.27, -D + 1.8), V(0, 0.66, 0), V(s, 0, 0), 1.9); beam(k, 'red', RED, V(s * 6.3, 2.6, -1.6), V(s * 6.3, 2.6, -D + 1.8), 0.98, 0.3, Math.PI / 2) }
  stilts(k, Array.from({ length: 8 }, (_, i): P2 => [-6.3 + i * 1.8, -1.75]), 2.15, [0.5, 1.15, 1.8], 0.32)
  for (const s of [-1, 1]) stilts(k, Array.from({ length: 11 }, (_, i): P2 => [s * 6.3, -1.75 - i * 2.05]), 2.15, [0.5, 1.15, 1.8], 0.32)
  for (const z of [-6, -11, -16]) stilts(k, Array.from({ length: 6 }, (_, i): P2 => [-4.6 + i * 1.84, z]), 2.15, [1.15], 0.32)
  k.box('dark', INK, 0, 2.2, -D / 2 - 0.4, 12.3, 0.12, D - 4)
}

type Pen = CanvasRenderingContext2D
const canvas = (w: number, h: number, draw: (g: Pen) => void) => { const el = document.createElement('canvas'); el.width = w; el.height = h; const g = el.getContext('2d'); if (!g) throw new Error('2D canvas is not available'); draw(g); const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; return t }

/** Batak carving (gorga): tendrils in several rows that wind into each other, cut in white, red and black. */
function gorga(w: number, h: number, ground: string, main: string, second: string, rows: number, frame?: string) {
  return canvas(w, h, (g) => {
    const rnd = random(w + rows * 7), unit = h / rows, wide = unit * 0.085
    g.fillStyle = ground; g.fillRect(0, 0, w, h)
    g.lineCap = g.lineJoin = 'round'
    const coils: [number, number, number, number, number, number][] = [], nx = Math.round(w / unit)
    for (let j = 0; j < rows; j++) for (let i = 0; i < nx; i++) coils.push([(i + 0.5) * w / nx, (j + 0.5) * unit, unit * (0.44 + 0.06 * rnd()), Math.PI * ((i + j) % 2 ? 0.5 : -0.5) + (rnd() - 0.5) * 0.9, (i + j) % 2 ? 1 : -1, 1.25 + 0.5 * rnd()])
    const coil = ([x, y, r, from, way, turns]: typeof coils[number]) => {
      g.beginPath()
      for (let i = 0; i <= 50; i++) { const t = i / 50, a = from + way * t * turns * Math.PI * 2, q = r * (1 - t * 0.84); if (i) g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); else g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q) }
      // The tail runs on into the next coil.
      g.moveTo(x + Math.cos(from) * r, y + Math.sin(from) * r); g.quadraticCurveTo(x + way * r * 0.9, y + Math.sin(from) * r * 1.25, x + way * unit, y - Math.sin(from) * r * 0.5); g.stroke()
    }
    for (const [colour, k] of [[main, 2.5], [ground, 1.35], [second, 0.7]] as const) { g.strokeStyle = colour; g.lineWidth = wide * k; for (const q of coils) for (const dx of [-w, 0, w]) if (q[0] + dx > -unit * 2 && q[0] + dx < w + unit * 2) coil([q[0] + dx, ...q.slice(1)] as typeof q) }
    if (frame) { g.strokeStyle = frame; g.lineWidth = h * 0.06; g.strokeRect(0, 0, w, h) }
  })
}

/** White scrolls that mirror each other in panels of 1.7 m, on a red board. */
function butterfly() {
  return canvas(1024, 256, (g) => {
    g.fillStyle = '#a81d30'; g.fillRect(0, 0, 1024, 256)
    g.lineCap = g.lineJoin = 'round'
    const half = (mx: number, my: number) => {
      const X = (x: number) => 512 + mx * x, Y = (y: number) => 128 + my * y
      g.beginPath(); g.moveTo(X(30), Y(8)); g.bezierCurveTo(X(90), Y(118), X(230), Y(118), X(250), Y(56)); g.bezierCurveTo(X(256), Y(10), X(176), Y(8), X(178), Y(52)); g.bezierCurveTo(X(182), Y(78), X(216), Y(74), X(214), Y(54)); g.stroke()
      g.beginPath(); g.moveTo(X(280), Y(6)); g.bezierCurveTo(X(290), Y(112), X(410), Y(122), X(446), Y(84)); g.bezierCurveTo(X(474), Y(48), X(420), Y(10), X(384), Y(38)); g.bezierCurveTo(X(360), Y(66), X(398), Y(88), X(412), Y(64)); g.stroke()
      g.beginPath(); g.moveTo(X(60), Y(6)); g.bezierCurveTo(X(100), Y(62), X(140), Y(70), X(146), Y(30)); g.bezierCurveTo(X(142), Y(10), X(112), Y(14), X(118), Y(34)); g.stroke()
    }
    for (const [colour, w] of [['#d9cfd0', 13], ['#a81d30', 4.5]] as const) { g.strokeStyle = colour; g.lineWidth = w; for (const mx of [-1, 1]) for (const my of [-1, 1]) half(mx, my) }
    g.fillStyle = '#d9cfd0'; for (const x of [512, 252, 772]) { g.beginPath(); g.moveTo(x, 108); g.lineTo(x + 13, 128); g.lineTo(x, 148); g.lineTo(x - 13, 128); g.fill() }
    g.strokeStyle = '#8b1526'; g.lineWidth = 10; g.strokeRect(0, 0, 1024, 256)
  })
}

/** Square of North Sumatra with its two houses, the edge of the stage, planting and visitors. */
export function buildBatak(s: Surfaces, people: Visitor[], extra: Extra[]) {
  const group = new THREE.Group(), rnd = random(91), G = SQUARE.ground, both = THREE.DoubleSide
  const picture = {
gorga: gorga(1024, 512, '#1d1012', '#b9b1ac', '#8e1b2a', 3), gorgapale: gorga(1024, 512, '#3a1216', '#c2b8b4', '#a02233', 3, '#a02233'), gorgadark: gorga(1024, 256, '#121012', '#b3b0b0', '#8e1b2a', 2), scrolls: butterfly(),
    redband: canvas(256, 128, (g) => { g.fillStyle = '#1a0c0e'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#b2505c'; g.fillRect(9, 8, 238, 112); g.strokeStyle = '#d3a0a4'; g.lineWidth = 7; g.beginPath(); g.arc(74, 64, 27, 0.7, 5.6); g.stroke(); g.beginPath(); g.arc(182, 64, 27, -2.4, 2.5); g.stroke(); g.strokeStyle = '#7e2a35'; g.lineWidth = 6; g.beginPath(); g.moveTo(104, 100); g.lineTo(128, 28); g.lineTo(152, 100); g.stroke() }),
    bricks: canvas(256, 128, (g) => { g.fillStyle = '#170b0b'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#b9716c'; g.fillRect(13, 10, 230, 108); g.strokeStyle = '#8b3f3f'; g.lineWidth = 7; g.strokeRect(36, 32, 184, 64) }),
    cloth: canvas(512, 256, (g) => { g.fillStyle = '#d9a90c'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#a87c06'; for (let i = 0; i < 16; i++) { for (const y of [40, 210]) { g.beginPath(); g.ellipse(i * 32 + 16, y, 6, 15, 0, 0, 7); g.fill() } g.beginPath(); g.arc(i * 32, 24, 7, 0, 7); g.arc(i * 32, 232, 7, 0, 7); g.fill() } g.fillStyle = '#c4960a'; for (let i = 0; i < 40; i++) g.fillRect(i * 13, 70, 5, 110) }),
    signs: canvas(1024, 256, (g) => { g.fillStyle = '#1b1e20'; g.fillRect(0, 0, 1024, 256); g.strokeStyle = '#8f9290'; g.lineWidth = 13; for (let i = 0; i < 8; i++) { const x = i * 128 + 64; g.beginPath(); if (i % 2) { g.arc(x, 96, 32, 0, 7); g.moveTo(x, 128); g.lineTo(x, 216) } else { g.moveTo(x - 36, 60); g.lineTo(x + 36, 188); g.moveTo(x + 36, 60); g.lineTo(x - 36, 188); g.moveTo(x, 40); g.lineTo(x, 210) } g.stroke() } }),
    weave: canvas(1024, 256, (g) => { g.fillStyle = '#181313'; g.fillRect(0, 0, 1024, 256); for (let i = 0; i < 8; i++) { const x = i * 128 + 64; for (const [r, colour] of [[62, '#c9c2b6'], [48, '#8d1c28'], [34, '#1c4a38'], [20, '#d8d2c6'], [10, '#15100f']] as const) { g.fillStyle = colour; g.beginPath(); g.moveTo(x, 118 - r * 1.6); g.lineTo(x + r, 118); g.lineTo(x, 118 + r * 1.6); g.lineTo(x - r, 118); g.fill() } g.fillStyle = '#d5cfc4'; g.beginPath(); g.moveTo(x - 64, 256); g.lineTo(x, 214); g.lineTo(x + 64, 256); g.fill() } }),
  }
  const painted = (map: THREE.Texture, rough = 0.55, deep = 0.008) => s.plain(rough, 0, { shine: '.55', color: 'diffuseColor.rgb *= .76 + .38 * fbm(vWp.xz * .7 + vWp.y * .8);' }, { map, bumpMap: map, bumpScale: deep, side: both })
  const planks = 'float row = vWp.y * 4.9, gap = abs(fract(row) - .5) * 2.; vec2 grain = vec2((vWp.x + vWp.z) * 1.4 + floor(row) * 7.3, row * 5.); diffuseColor.rgb *= mix(.18, 1., smoothstep(1., .88, gap)) * (.66 + .34 * vnoise(vec2(floor(row) * 3.7, (vWp.x + vWp.z) * .31)) + .32 * vnoise(grain * vec2(1., 3.)));'
  const materials = {
    thatch: s.material('ijuk', { size: 1.5, bump: 1.8, macro: 0.35, loose: true, shine: 0.2, side: both, patch: { color: `
      vec2 run = vec2(dot(vWp, skT), dot(vWp, skB)); float lock = vnoise(vec2(run.x * 11., run.y * .9)) * .6 + vnoise(vec2(run.x * 31. + 7., run.y * 1.9)) * .4;
      diffuseColor.rgb *= .35 + 1.4 * lock * lock * 1.6; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .12, .122), .6 * smoothstep(.6, .9, vnoise(vec2(run.x * 23. + 3., run.y * .8))));` } }),
    slat: s.plain(0.72, 0, { color: 'float slat = abs(fract(vWp.y * 9.) - .5) * 2.; diffuseColor.rgb *= mix(.25, 1.1, smoothstep(.04, .3, slat));' }),
    // Bitumen shingles: rows of 14 cm with short joints, dusty on top.
    shingle: s.plain(0.86, 0, { shine: '.6', color: 'float r = vWp.y / .062 / max(.35, 1.); float line = abs(fract(vWp.y * 9.5) - .5) * 2.; float cell = vnoise(vec2(floor(vWp.y * 9.5) * 5.1, floor((vWp.x + vWp.z * 1.3) * 5.5))); diffuseColor.rgb *= mix(.45, 1., smoothstep(1., .8, line)) * (.78 + .4 * cell) * (.8 + .4 * fbm(vWp.xz * .5)); diffuseColor.rgb += vec3(.012, .011, .01) * smoothstep(.45, .8, fbm(vWp.xz * .35 + 7.)) + r * 0.;' }, { side: both }),
    boards: s.plain(0.5, 0, { shine: '.8', color: planks, bump: '{ float g = fract(vWp.y * 4.9); normal = normalize(normal + (viewMatrix * vec4(0., 1., 0., 0.)).xyz * (smoothstep(.12, 0., g) - smoothstep(.88, 1., g)) * .5); }' }, { side: both }),
    plaster: s.plain(0.8, 0, { color: 'diffuseColor.rgb *= .72 + .42 * fbm(vWp.xz * .9 + vWp.y * .7);' }, { side: both }),
    post: s.plain(0.7, 0, { color: 'diffuseColor.rgb *= .6 + .5 * fbm(vWp.xz * 1.9 + vWp.y * 2.3) + .25 * vnoise(vec2((vWp.x + vWp.z) * 24., vWp.y * 2.));' }), concrete: s.material('concrete', { macro: 0.4 }), trim: s.plain(0.55), lip: s.plain(0.6), dark: s.plain(0.9), horn: s.plain(0.42, 0, { shine: '.9' }), glass: s.plain(0.1, 0, { shine: '.45' }),
    red: s.plain(0.45, 0, { shine: '.8', color: 'diffuseColor.rgb *= .72 + .42 * fbm(vWp.xz * .9 + vWp.y * 1.1);' }, { side: both }), gorgared: s.plain(0.5), bead: s.plain(0.5), carved: s.plain(0.6),
    gorga: painted(picture.gorga), gorgapale: painted(picture.gorgapale), gorgadark: painted(picture.gorgadark), scrolls: painted(picture.scrolls, 0.45), redband: painted(picture.redband, 0.45), bricks: painted(picture.bricks), signs: painted(picture.signs), weave: painted(picture.weave), cloth: painted(picture.cloth, 0.85, 0.002),
  }
  const put = (make: (k: Mason, straw: Thatch) => void, x: number, north: number, turn: number, seed: number) => {
    const k = new Mason(), straw = new Thatch(k, seed, c(0.112, 0.103, 0.09), { wide: [0.007, 0.018], long: [0.5, 1.6], turn: 0.6, pale: 2.4, shine: '.15' })
    make(k, straw)
    const g = k.build(materials)
    if (straw.used) g.add(straw.mesh())
    g.position.copy(at(x, north, G)); g.rotation.y = turn
    group.add(g)
  }
  put((k) => brownHouse(k), 51.31, 243.1, 0, 21)
  // The front looks west-south-west: local +z points along (-0.951, -0.310).
  put((k, t) => tobaHouse(k, t, rnd), 37.1, 256.35, Math.atan2(-0.951, 0.31), 22)

  // Near corner of the open stage: red floor and pillars, a slab with a painted edge.
  const k = new Mason(), W0 = 11.7, E0 = 35.6, S0 = 243.5, N0 = 253.5
  k.box('red', RED, (W0 + E0) / 2, G + 0.55, -(S0 + N0) / 2, E0 - W0, 1.1, N0 - S0)
  for (const x of [E0 - 1.1, E0 - 8.4, E0 - 15.7, W0 + 1.1]) for (const n of [S0 + 1.1, N0 - 1.1]) k.box('red', RED, x, G + 2.7, -n, 0.62, 3.3, 0.62)
  k.box('plaster', PLASTER, (W0 + E0) / 2, G + 4.62, -(S0 + N0) / 2, E0 - W0 + 1.6, 0.6, N0 - S0 + 1.6).box('concrete', c(0.42, 0.42, 0.41), (W0 + E0) / 2, G + 5.22, -(S0 + N0) / 2, E0 - W0 + 1.9, 0.12, N0 - S0 + 1.9)
  strip(k, 'weave', V(W0 - 0.8, G + 4.3, -(S0 - 0.82)), V(E0 + 0.82, G + 4.3, -(S0 - 0.82)), V(0, 0.86, 0), V(0, 0, 1), 2.4); strip(k, 'weave', V(E0 + 0.82, G + 4.3, -(S0 - 0.82)), V(E0 + 0.82, G + 4.3, -(N0 + 0.8)), V(0, 0.86, 0), V(1, 0, 0), 2.4)
  for (const [a, b] of [[V(W0, G + 5.3, -S0 + 0.5), V(E0 + 0.5, G + 5.3, -S0 + 0.5)], [V(E0 + 0.5, G + 5.3, -S0 + 0.5), V(E0 + 0.5, G + 5.3, -N0)]]) {
    const n = Math.round(a.distanceTo(b) / 2)
    for (const y of [0.12, 1]) beam(k, 'trim', c(0.03, 0.1, 0.17), a.clone().add(V(0, y, 0)), b.clone().add(V(0, y, 0)), 0.045)
    for (let i = 0; i <= n; i++) { const q = a.clone().lerp(b, i / n); beam(k, 'trim', c(0.03, 0.1, 0.17), q, q.clone().add(V(0, 1.02, 0)), 0.045) }
    strip(k, 'cloth', a.clone().add(V(0, 0.16, 0)), b.clone().add(V(0, 0.16, 0)), V(0, 0.8, 0), Math.abs(b.x - a.x) > 1 ? V(0, 0, 1) : V(1, 0, 0), 2)
  }
  // Square: grey and red blocks laid in rings, worn earth towards the houses.
  const flat = (ring: P2[], up: number, mat: string, color: THREE.Color) => k.add(mat, new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x, n]) => new THREE.Vector2(x, n))), 8).rotateX(-Math.PI / 2), color, new THREE.Matrix4().makeTranslation(0, G + up, 0))
  const round = (r: number, up: number, color: THREE.Color) => k.add('paver', new THREE.CircleGeometry(r, 90).rotateX(-Math.PI / 2), color, new THREE.Matrix4().makeTranslation(22, G + up, -229))
  flat([[13, 207], [41, 207], [38.4, 226], [38, 236], [36.2, 243.4], [12.5, 243.4]], 0.03, 'paver', c(0.3, 0.285, 0.265))
  round(9.6, 0.036, c(0.27, 0.115, 0.1)); round(7.2, 0.042, c(0.31, 0.295, 0.275)); round(5.6, 0.048, c(0.27, 0.115, 0.1))
  for (const [a, b] of [[[41, 207], [38.4, 226]], [[38.4, 226], [38, 236]], [[38, 236], [36.2, 243.4]]] as [P2, P2][]) beam(k, 'concrete', c(0.24, 0.23, 0.215), V(a[0], G + 0.03, -a[1]), V(b[0], G + 0.03, -b[1]), 0.12, 0.14)
  flat([[41.1, 207], [38.5, 226], [38.1, 236], [36.3, 243.4], [35.9, 262], [58, 274], [66, 268], [66, 207]], 0.022, 'soil', c(0.135, 0.108, 0.082))
  const ground = k.build({ ...materials, paver: s.material('pavers', { size: 1.1, bump: 1.2, macro: 0.4, rough: 0.95, shine: 0.4 }),
    // Grass has worn away in patches, most of all along the houses.
    soil: s.material('litter', { size: 2.3, bump: 0.7, macro: 0.5, rough: 1, shine: 0.2, patch: { color: 'if(smoothstep(.36, .62, fbm(vWp.xz * .55) * .7 + vnoise(vWp.xz * 2.7) * .2 + vnoise(vWp.xz * 13.) * .16 + .12 * smoothstep(38., 42., vWp.x)) < sieve()) discard; diffuseColor.rgb *= .6 + .8 * fbm(vWp.xz * .9 + 4.);' } }) })
  group.add(ground)
  // Flower pots at the edge of the square, shrubs and a young palm before the houses.
  const p = new Mason()
  for (const [x, n, r] of [[39.6, 246.2, 0.2], [39.9, 247.1, 0.17], [42.6, 233.4, 0.2], [43.3, 233.2, 0.18]]) { p.drum('pot', c(0.035, 0.035, 0.036), x, -n, G, G + r * 1.5, r * 0.75, r, 18); extra.push({ type: 8, x, north: n, base: G + r * 1.35, height: 0.55 }) }
  group.add(p.build({ pot: s.plain(0.55) }))
  for (const [type, x, n, h] of [[14, 40.2, 249.4, 0.9], [6, 46.4, 235.6, 2.3], [3, 48.6, 235.9, 6.2], [8, 39.6, 241.8, 0.32], [8, 40.4, 239.1, 0.28], [8, 41.9, 236.6, 0.34], [8, 40.9, 235.3, 0.26], [8, 43.8, 236.2, 0.3], [8, 39.2, 244.6, 0.3], [8, 45.2, 234.6, 0.36], [0, 27, 279, 15], [1, 15, 281, 13], [2, 41, 283, 16], [1, 66, 275, 14], [0, 70, 262, 15]] as const) extra.push({ type, x, north: n, base: G, height: h })
  const walk = (pts: P2[], speed: number, from: number) => people.push({ pos: at(pts[0][0], pts[0][1], G + 0.05), turn: 0, pose: 'walk', speed, from, path: pts.map(([x, n]) => at(x, n, G + 0.05)) })
  walk([[33, 229], [36.9, 246], [36.4, 249]], 0.75, 0); walk([[36.9, 246.4], [30, 226]], 0.8, 3)
  for (const [x, n, turn] of [[37.4, 243.6, 2.9], [38, 244.1, -2.4], [36.7, 240.6, 2.2]]) people.push({ pos: at(x, n, G + 0.05), turn, pose: 'stand' })
  return group
}

