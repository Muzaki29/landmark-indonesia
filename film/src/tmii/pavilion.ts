import * as THREE from 'three'
import { paint } from '../engine/kit'
import { lerp, random } from '../engine/shared'
import { Mason, PAINT, line, sheet } from './build'
import { real } from './light'

/** What the houses of the provinces share: roofs of palm fibre with horns, and carved and painted boards. */

export type Curve = (t: number) => THREE.Vector3
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b)

/** Smooth line through measured points of rising x. */
export function through(points: [number, number][]) {
  const n = points.length, slope = points.map((_, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]) })
  return (x: number) => {
    let i = 0
    while (i < n - 2 && x > points[i + 1][0]) i++
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], w = x1 - x0, t = THREE.MathUtils.clamp((x - x0) / w, 0, 1), u = t * t, v = u * t
    return y0 * (2 * v - 3 * u + 1) + slope[i] * w * (v - 2 * u + t) + y1 * (3 * u - 2 * v) + slope[i + 1] * w * (v - u)
  }
}

/** Dark fibre of the sugar palm (ijuk), as skin and as loose strands. */
const FIBRE = c(0.0215, 0.0205, 0.0215), SLAT = c(0.05, 0.021, 0.014)

interface Slope { sag: number; thick?: number; cols?: number; rows?: number; /** share of the way from ridge to eave that is covered */ to?: number; /** strands per square metre */ loose?: number; fringe?: number; ends?: [boolean, boolean]; /** lets the lower edge dive into a roof below it, by this many metres */ sink?: number }

/** Loose fibres: half their width and their length in metres, how far they turn, how bright a bleached one is, and their gloss. */
interface Fibres { wide: [number, number]; long: [number, number]; turn: number; pale: number; shine: string }
const CLOSE: Fibres = { wide: [0.0018, 0.0046], long: [0.18, 0.62], turn: 1.3, pale: 3, shine: '.45' }

/**
 * Thatch as it is really laid: a thick mat that hangs through between ridge and
 * eave, with thousands of single fibres on it. They break up every edge, which
 * is what tells thatch from a painted board.
 */
export class Thatch {
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private readonly rnd: () => number

  constructor(private k: Mason, seed: number, private tone = FIBRE, private look: Fibres = CLOSE) { this.rnd = random(seed) }

  private strand(p: THREE.Vector3, dir: THREE.Vector3, n: THREE.Vector3, length: number, lift: number, droop: number) {
    const { rnd } = this, side = V(0, 0, 0).crossVectors(dir, n).normalize(), w = lerp(...this.look.wide, rnd()), m = p.clone().addScaledVector(dir, length * 0.5).addScaledVector(n, lift), e = p.clone().addScaledVector(dir, length).addScaledVector(n, lift * 0.6)
    m.y -= droop * length * 0.12; e.y -= droop * length * 0.45
    const a = p.clone().addScaledVector(side, -w), b = p.clone().addScaledVector(side, w), d = m.clone().addScaledVector(side, w * 0.85), f = m.clone().addScaledVector(side, -w * 0.85)
    const face = n.clone().addScaledVector(side, (rnd() - 0.5) * this.look.turn).addScaledVector(dir, (rnd() - 0.5) * 0.4 * this.look.turn).normalize(), old = rnd() < 0.05 ? this.look.pale : lerp(0.4, 1.8, rnd() ** 1.6), warm = lerp(-0.06, 0.1, rnd())
    for (const q of [a, b, d, a, d, f, f, d, e]) { this.pos.push(q.x, q.y, q.z); this.nor.push(face.x, face.y, face.z); this.col.push(this.tone.r * old * (1 + warm), this.tone.g * old, this.tone.b * old * (1 - warm)) }
  }

  /** One slope of a roof between its ridge and its eave. Both lines run from one end of the roof to the other. */
  slope(ridge: Curve, eave: Curve, o: Slope) {
    const { rnd, k } = this, cols = o.cols ?? 44, rows = o.rows ?? 12, thick = o.thick ?? 0.16, to = o.to ?? 1, wave = Array.from({ length: 6 }, () => rnd() * 6.3)
    const p = (t: number, q: number) => { const v = ridge(t).lerp(eave(t), q); v.y -= o.sag * 4 * q * (1 - q) + (o.sink ?? 0) * (q / to) ** 3; return v }
    const middle = ridge(0.5).lerp(eave(0.5), 0.5), out = eave(0.5).sub(ridge(0.5)).setY(0).normalize(), eye = middle.clone().addScaledVector(out, 60).add(V(0, 60, 0))
    const normal = (t: number, q: number) => {
      const t0 = Math.max(0, t - 0.01), t1 = Math.min(1, t + 0.01), q0 = Math.max(0, q - 0.03), q1 = Math.min(1, q + 0.03), n = V(0, 0, 0).crossVectors(p(t1, q).sub(p(t0, q)), p(t, q1).sub(p(t, q0))).normalize()
      return n.dot(eye.clone().sub(middle)) < 0 ? n.negate() : n
    }
    // The mat is not even: it has settled here and there.
    const rough = (t: number, q: number) => 0.022 * Math.sin(t * 31 + wave[0] + q * 3) * Math.sin(q * 13 + wave[1]) + 0.014 * Math.sin(t * 74 + wave[2]) * Math.sin(q * 23 + wave[3])
    const top = Array.from({ length: rows + 1 }, (_, j) => line(cols, (t) => { const q = j / rows * to; return p(t, q).addScaledVector(normal(t, q), rough(t, q)) })), low = Array.from({ length: rows + 1 }, (_, j) => line(cols, (t) => { const q = j / rows * to; return p(t, q).addScaledVector(normal(t, q), -thick * Math.min(1, q * 2.6)) }))
    sheet(k, 'thatch', this.tone, top, eye)
    sheet(k, 'slat', SLAT, low, eye, true)
    sheet(k, 'thatch', this.tone, [top[rows], low[rows]], middle.clone().addScaledVector(out, 90))
    const ends = [[0, ridge(0).sub(ridge(1))], [cols, ridge(1).sub(ridge(0))]] as const
    ends.forEach(([i, away], e) => { if (o.ends?.[e] !== false) sheet(k, 'thatch', this.tone, [top.map((r) => r[i]), low.map((r) => r[i])], middle.clone().addScaledVector(away, 30)) })

    // Loose strands, spread evenly over the surface.
    const share: number[] = []
    let area = 0
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { area += top[j][i + 1].clone().sub(top[j][i]).cross(top[j + 1][i].clone().sub(top[j][i])).length(); share.push(area) }
    const down = (t: number, q: number) => p(t, Math.min(1.02, q + 0.03)).sub(p(t, q)).normalize()
    let cell = 0
    for (let n = 0, all = area * (o.loose ?? 60); n < all; n++) {
      while (share[cell] < (n + 0.5) / all * area) cell++
      const t = ((cell % cols) + rnd()) / cols, q = (Math.floor(cell / cols) + rnd()) / rows * to, m = normal(t, q), length = lerp(...this.look.long, rnd()), d = down(t, q).applyAxisAngle(m, (rnd() + rnd() - 1) * 0.3)
      this.strand(p(t, q).addScaledVector(m, rough(t, q) + 0.004), d, m, length, lerp(0.004, 0.034, rnd() ** 2) + length * length * 0.05, 0)
    }
    // At the eave and along the gables the strands hang free.
    const edge = o.fringe ?? 110, along = (f: (s: number) => [number, number], pull: THREE.Vector3) => {
      let long = 0
      for (let i = 0; i < 40; i++) long += p(...f(i / 40)).distanceTo(p(...f((i + 1) / 40)))
      for (let i = 0; i < long * edge; i++) {
        const [t, q] = f(rnd()), m = normal(t, q), d = down(t, q).lerp(V(0, -1, 0), lerp(0.1, 0.85, rnd())).addScaledVector(pull, rnd() * 0.32).add(V((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3)).normalize()
        this.strand(p(t, q).addScaledVector(m, -thick * rnd()), d, m, lerp(0.06, 0.26, rnd() ** 1.6), 0, 0.3)
      }
    }
    along((s) => [s, to], out.clone().multiplyScalar(0.4))
    for (const [e, t] of [[0, 0], [1, 1]] as const) if (o.ends?.[e] !== false) along((s) => [t, s * to], ends[e][1].clone().normalize())
    return this
  }

  /** Rolled bundle that covers a ridge; it gets thinner towards the horns. */
  ridge(path: THREE.Vector3[], r: (u: number) => number, sides = 9) {
    const { rnd } = this, n = path.length - 1, ring = (i: number) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(n, i + 1)], d = b.clone().sub(a).normalize(), s = V(0, 0, 0).crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), u = V(0, 0, 0).crossVectors(s, d)
      return { d, s, u, row: Array.from({ length: sides + 1 }, (_, j) => { const w = j / sides * Math.PI * 2; return path[i].clone().addScaledVector(s, Math.cos(w) * r(i / n)).addScaledVector(u, Math.sin(w) * r(i / n)) }) }
    }
    const rings = path.map((_, i) => ring(i))
    for (let i = 0; i < n; i++) sheet(this.k, 'thatch', this.tone, [rings[i].row, rings[i + 1].row], path[i].clone().lerp(path[i + 1], 0.5), true)
    for (let i = 0; i < n; i++) for (let j = path[i].distanceTo(path[i + 1]) * 150 * rnd(); j > 0; j--) {
      const w = rnd() * Math.PI * 2, { d, s, u } = rings[i], m = s.clone().multiplyScalar(Math.cos(w)).addScaledVector(u, Math.sin(w)), q = path[i].clone().lerp(path[i + 1], rnd()).addScaledVector(m, r(i / n))
      this.strand(q, d.clone().multiplyScalar(rnd() < 0.5 ? -1 : 1).add(V(0, -0.5, 0)).addScaledVector(m, 0.2 + rnd() * 0.25).normalize(), m, lerp(0.08, 0.3, rnd()), 0.004, 0.25)
    }
    return this
  }

  get used() { return this.pos.length > 0 }

  /** The strands as one mesh. */
  mesh() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3))
    const m = new THREE.Mesh(g, real(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), { shine: this.look.shine }))
    m.castShadow = m.receiveShadow = true
    return m
  }
}

/** Turned metal ornament on the tip of a horn: beads, discs and a ring with a star, 1.6 m tall. */
export function finial(k: Mason, tip: THREE.Vector3, lean: THREE.Vector3, size = 1, face = 0) {
  const m = new THREE.Matrix4().compose(tip, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), lean.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), face)), V(size, size, size)), add = (mat: string, color: THREE.Color, g: THREE.BufferGeometry) => k.add(mat, g, color, m)
  const lathe = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([r, h]) => new THREE.Vector2(r, h)), 14)
  add('lace', PAINT.white, lathe([[0.085, -0.02], [0.066, 0.3]]))
  add('metal', c(0.2, 0.19, 0.18), lathe([[0.062, 0.3], [0.05, 0.46], [0.12, 0.5], [0.125, 0.52], [0.05, 0.54], [0.074, 0.6], [0.078, 0.64], [0.05, 0.7], [0.095, 0.73], [0.095, 0.75], [0.035, 0.77], [0.058, 0.82], [0.06, 0.85], [0.03, 0.89], [0.07, 0.915], [0.07, 0.93], [0.025, 0.95], [0.044, 1], [0.024, 1.05], [0.05, 1.07], [0.02, 1.09], [0.014, 1.26], [0.04, 1.29], [0.011, 1.31], [0.004, 1.37]]))
  add('metal', c(0.42, 0.41, 0.38), new THREE.TorusGeometry(0.115, 0.021, 7, 26, Math.PI * 1.62).rotateZ(Math.PI * 0.69).translate(0, 1.49, 0))
  add('metal', c(0.46, 0.45, 0.42), new THREE.OctahedronGeometry(0.045).scale(1, 1, 0.4).translate(0, 1.58, 0))
}

/** Pierced metal clip over the edge of the thatch. `along` follows that edge, `inward` points over the roof. */
export function clasp(k: Mason, p: THREE.Vector3, along: THREE.Vector3, inward: THREE.Vector3, size = 1) {
  const y = along.clone().normalize(), z = V(0, 0, 0).crossVectors(inward, y).normalize(), x = V(0, 0, 0).crossVectors(y, z)
  k.add('lace', new THREE.BoxGeometry(0.2 * size, 0.075 * size, 0.2 * size), PAINT.white, new THREE.Matrix4().makeBasis(x, y, z).setPosition(p))
}

/** Square bar between two points. */
export function beam(k: Mason, mat: string, color: THREE.Color, a: THREE.Vector3, b: THREE.Vector3, w: number, d = w, turn = 0) {
  const v = b.clone().sub(a), l = v.length()
  k.add(mat, new THREE.BoxGeometry(w, l, d), color, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), v.normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn)), V(1, 1, 1)))
}

/** Board between four corners, seen from outside from the lower left anticlockwise. The picture repeats `across` and `up` times and follows the sides. */
export function board(k: Mason, mat: string, color: THREE.Color, q: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], across: number, up: number, n = 1) {
  const pos: number[] = [], uv: number[] = [], index: number[] = [], at = (u: number, v: number) => q[0].clone().lerp(q[1], u).lerp(q[3].clone().lerp(q[2], u), v)
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const p = at(i / n, j / n); pos.push(p.x, p.y, p.z); uv.push(i / n * across, j / n * up) }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = i + j * (n + 1); index.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  k.add(mat, g, color)
}

type Pen = CanvasRenderingContext2D
const tile = (w: number, h: number, draw: (g: Pen) => void) => { const t = paint(w, h, draw); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; return t }
/** Draw so that everything that leaves the picture on one side comes back on the other. */
const wrapped = (g: Pen, size: number, draw: () => void) => { for (const x of [-size, 0, size]) for (const y of [-size, 0, size]) { g.save(); g.translate(x, y); draw(); g.restore() } }

/** A shoot that winds into a spiral, with leaves along its outer side. */
function shoot(g: Pen, x: number, y: number, heading: number, size: number, way: number, stem: string, leaf: string[], wide: number) {
  const pts: [number, number, number][] = []
  let a = heading, px = x, py = y
  for (let i = 0; i < 46; i++) { const s = size * 0.075 * (1 - i / 60); a += way * (0.045 + i * 0.0068); px += Math.cos(a) * s; py += Math.sin(a) * s; pts.push([px, py, a]) }
  pts.forEach(([u, v, d], i) => {
    if (i % 6 !== 3 || i > 34) return
    const l = size * 0.2 * (1 - i / 60), t = d - way * 0.75
    g.fillStyle = leaf[(i / 6 | 0) % leaf.length]
    g.beginPath(); g.moveTo(u, v)
    g.quadraticCurveTo(u + Math.cos(t - 0.75) * l * 0.75, v + Math.sin(t - 0.75) * l * 0.75, u + Math.cos(t) * l, v + Math.sin(t) * l)
    g.quadraticCurveTo(u + Math.cos(t + 0.75) * l * 0.75, v + Math.sin(t + 0.75) * l * 0.75, u, v); g.fill()
  })
  g.strokeStyle = stem; g.lineCap = 'round'
  for (let i = 1; i < pts.length; i++) { g.lineWidth = wide * (1.15 - i / 70); g.beginPath(); g.moveTo(pts[i - 1][0], pts[i - 1][1]); g.lineTo(pts[i][0], pts[i][1]); g.stroke() }
  g.fillStyle = stem; g.beginPath(); g.arc(px, py, wide * 1.1, 0, 7); g.fill()
}

function flower(g: Pen, x: number, y: number, r: number, petal: string, heart: string, n = 8) {
  g.fillStyle = petal
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.42, r * 0.2, a, 0, 7); g.fill() }
  g.fillStyle = heart; g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill()
}

/** Pictures of carved and painted wood. One repeat is `size` metres wide. */
export const BOARDS = {
  /** leaves on winding shoots in tan and pink on dark red-brown, as on the walls of a rumah gadang */
  vine: { size: 0.5, draw: () => tile(512, 512, (g) => {
    g.fillStyle = '#2c1311'; g.fillRect(0, 0, 512, 512)
    const rnd = random(52), colours = ['#8c6257', '#9b7a60', '#6d2622', '#8c6257', '#ab9880', '#74452f']
    const leaf = (x: number, y: number, a: number, l: number, colour: string) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = colour; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.3, -l * 0.42, l * 0.75, -l * 0.3, l, 0); g.bezierCurveTo(l * 0.75, l * 0.3, l * 0.3, l * 0.42, 0, 0); g.fill(); g.strokeStyle = '#2c1311'; g.lineWidth = 3; g.beginPath(); g.moveTo(4, 0); g.lineTo(l * 0.8, 0); g.stroke(); g.restore() }
    const marks: [number, number, number, number, string][] = [], stems: [number, number, number, number, number, number][] = []
    for (let i = 0; i < 36; i++) {
      const x = (i % 6 + 0.5 + ((i / 6 | 0) % 2) * 0.5) * 512 / 6 + (rnd() - 0.5) * 16, y = ((i / 6 | 0) + 0.5) * 512 / 6 + (rnd() - 0.5) * 16, a = rnd() * 6.3, n = 2 + Math.floor(rnd() * 2)
      stems.push([x, y, a, 58, 1, 0], [x, y, a + 2.5, 52, -1, 0])
      for (let j = 0; j < n; j++) marks.push([x + Math.cos(a) * 8, y + Math.sin(a) * 8, a + (j - (n - 1) / 2) * 1.35, 34 + rnd() * 14, colours[Math.floor(rnd() * colours.length)]])
      marks.push([x, y, a + Math.PI, 24, colours[Math.floor(rnd() * colours.length)]])
    }
    wrapped(g, 512, () => {
      g.lineCap = 'round'
      for (const [x, y, a, l, way] of stems) { g.strokeStyle = '#6f4c3e'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.6, y + Math.sin(a) * l * 0.6, x + Math.cos(a + way * 0.9) * l, y + Math.sin(a + way * 0.9) * l); g.stroke() }
      for (const m of marks) leaf(...m)
    })
  }) },
  /** upright chain of pale and gold leaves on black, beside the windows */
  scroll: { size: 0.25, draw: () => tile(256, 512, (g) => {
    g.fillStyle = '#100c0d'; g.fillRect(0, 0, 256, 512)
    g.lineCap = 'round'
    for (const y of [-256, 0, 256, 512]) for (const [dy, s] of [[0, 1], [128, -1]]) {
      const v = y + dy + 64
      g.strokeStyle = '#8f7a55'; g.lineWidth = 9; g.beginPath(); g.moveTo(128, v + 66); g.bezierCurveTo(128 + s * 96, v + 40, 128 + s * 96, v - 40, 128, v - 62); g.stroke()
      for (const [a, l, colour] of [[-0.5, 62, '#a9a08c'], [0.55, 56, '#9a6f34'], [Math.PI + 0.3, 66, '#a9a08c'], [Math.PI - 0.7, 58, '#7d3126']] as const) { g.save(); g.translate(128 + s * 26, v); g.rotate(a * s); g.fillStyle = colour; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.3, -l * 0.4, l * 0.8, -l * 0.3, l, 0); g.bezierCurveTo(l * 0.8, l * 0.3, l * 0.3, l * 0.4, 0, 0); g.fill(); g.restore() }
    }
    g.fillStyle = '#7d7466'; g.fillRect(4, 0, 9, 512); g.fillRect(243, 0, 9, 512)
  }) },
  /** split bamboo painted in lines and lozenges, as on a rice barn */
  weave: { size: 0.25, draw: () => tile(512, 512, (g) => {
    g.fillStyle = '#33241b'; g.fillRect(0, 0, 512, 512)
    for (const x of [0, 256]) {
      g.fillStyle = '#453226'; g.fillRect(x + 8, 0, 34, 512); g.fillStyle = '#21160f'; g.fillRect(x + 42, 0, 7, 512)
      g.fillStyle = '#8297ab'; g.fillRect(x + 54, 0, 17, 512); g.fillRect(x + 206, 0, 17, 512)
      g.fillStyle = '#0d0b0b'; g.fillRect(x + 84, 0, 108, 512)
      g.fillStyle = '#5d6f80'; g.fillRect(x + 78, 0, 6, 512); g.fillRect(x + 192, 0, 6, 512)
      for (let i = 0; i < 4; i++) {
        const y = i * 128 + 64
        g.fillStyle = '#a58850'; g.beginPath(); g.moveTo(x + 138, y - 40); g.lineTo(x + 162, y); g.lineTo(x + 138, y + 40); g.lineTo(x + 114, y); g.fill()
        g.fillStyle = '#1b1512'; g.beginPath(); g.moveTo(x + 138, y - 17); g.lineTo(x + 148, y); g.lineTo(x + 138, y + 17); g.lineTo(x + 128, y); g.fill()
        g.fillStyle = '#8b8577'; for (const s of [-1, 1]) { g.beginPath(); g.arc(x + 138 + s * 36, y + 64, 7, 0, 7); g.fill() }
      }
    }
  }) },
  /** row of bamboo shoots between two pale lines */
  trim: { size: 0.24, draw: () => tile(512, 256, (g) => {
    g.fillStyle = '#1b0d0b'; g.fillRect(0, 0, 512, 256)
    g.fillStyle = '#a9a294'; g.fillRect(0, 0, 512, 20); g.fillRect(0, 236, 512, 20)
    for (let i = 0; i < 4; i++) {
      const x = i * 128 + 64
      g.fillStyle = '#85704c'; g.beginPath(); g.moveTo(x - 54, 214); g.lineTo(x, 48); g.lineTo(x + 54, 214); g.fill()
      g.fillStyle = '#35120f'; g.beginPath(); g.moveTo(x - 30, 204); g.lineTo(x, 104); g.lineTo(x + 30, 204); g.fill()
      g.fillStyle = '#a59a88'; g.beginPath(); g.arc(x + 64, 70, 15, 0, 7); g.arc(x - 64, 70, 15, 0, 7); g.fill()
    }
  }) },
  /** pair of red shutters with carved fields; one picture is one window */
  shutter: { size: 1, draw: () => tile(512, 512, (g) => {
    g.fillStyle = '#5b1319'; g.fillRect(0, 0, 512, 512)
    for (const x of [0, 256]) for (const [y, h] of [[34, 262], [330, 148]]) {
      const l = x + 44, w = 168
      g.fillStyle = '#371014'; g.fillRect(l, y, w, h)
      g.strokeStyle = '#a08c7c'; g.lineWidth = 5; g.strokeRect(l + 4, y + 4, w - 8, h - 8)
      g.save(); g.beginPath(); g.rect(l + 10, y + 10, w - 20, h - 20); g.clip()
      for (let v = y + 44; v < y + h; v += 58) { for (const s of [-1, 1]) shoot(g, l + w / 2, v, s > 0 ? -0.5 : Math.PI + 0.5, 60, s, '#80594a', ['#8f6b4a', '#6e221f'], 4.5); flower(g, l + w / 2, v, 13, '#a08c72', '#7e231d') }
      g.restore()
    }
    g.fillStyle = '#1d070a'; g.fillRect(251, 0, 10, 512)
    g.fillStyle = '#6d1a1d'; g.fillRect(0, 306, 512, 10)
  }) },
  /** painted squares beside a stair */
  square: { size: 0.36, draw: () => tile(256, 256, (g) => {
    g.fillStyle = '#17110f'; g.fillRect(0, 0, 256, 256)
    g.strokeStyle = '#b6ae9f'; g.lineWidth = 11; g.strokeRect(12, 12, 232, 232)
    for (let i = 0; i < 4; i++) shoot(g, 128, 128, i * Math.PI / 2, 74, 1, '#a89b83', ['#7d2a1f', '#8d6a34'], 8)
    flower(g, 128, 128, 26, '#d6cab4', '#8d2a1d')
  }) },
  /** black stones with white painted joints */
  joints: { size: 1.1, draw: () => tile(512, 512, (g) => {
    const rnd = random(61), n = 4, sites = Array.from({ length: n * n }, (_, i): [number, number] => [(i % n + 0.15 + rnd() * 0.7) * 512 / n, ((i / n | 0) + 0.15 + rnd() * 0.7) * 512 / n]), d = g.createImageData(512, 512)
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
      let one = 1e9, two = 1e9
      for (const [u, v] of sites) for (const a of [-512, 0, 512]) for (const b of [-512, 0, 512]) { const l = Math.hypot(u + a - x, v + b - y); if (l < one) { two = one; one = l } else if (l < two) two = l }
      const pale = THREE.MathUtils.smoothstep(24 - (two - one), 0, 7)
      d.data.set([lerp(20, 205, pale), lerp(20, 203, pale), lerp(22, 196, pale), 255], (x + y * 512) * 4)
    }
    g.putImageData(d, 0, 0)
  }) },
} as const
export type BoardName = keyof typeof BOARDS
