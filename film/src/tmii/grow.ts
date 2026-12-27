import * as THREE from 'three'
import { lerp, random } from '../engine/shared'
import { cellUv, type CellName } from './leaves'

/** Shape of one kind of tree, in metres for a tree of average height. */
export interface Form {
  height: number
  /** where the first branches leave the trunk */
  trunk: number
  /** block: clipped flat by gardeners */
  crown: 'dome' | 'column' | 'block'
  radius: number
  /** height of the widest part of the crown, 0 at its foot and 1 at its top */
  widest: number
  /** foliage grows in flat layers: how many, and how wide and thick one is */
  layers: number
  layer: [radius: number, thick: number]
  /** how level the layers lie, 0..1 */
  level: number
  /** where the shell of foliage ends below: -1 closes it to a ball, 0 leaves a flat umbrella */
  foot?: number
  near: CellName
  far: CellName
  /** number and size of leaf cards at each distance, nearest first */
  cards: [number, number][]
  tone: [number, number, number]
  droop: number
  /** planted in beds, so all have the same green */
  even?: boolean
}

export const FORMS: Record<'rain' | 'umbrella' | 'round' | 'tall' | 'column' | 'small' | 'bush' | 'creeper' | 'fig' | 'mat' | 'pale' | 'hedge' | 'blossom', Form> = {
  rain: { height: 21, trunk: 5.5, crown: 'dome', radius: 11, widest: 0.4, layers: 190, layer: [1.95, 0.24], level: 0.75, near: 'feather', far: 'lace', cards: [[24000, 0.52], [10500, 0.8], [4300, 1.24], [1400, 2.15], [400, 3.8]], tone: [0.043, 0.051, 0.0165], droop: 0.12 },
  umbrella: { height: 17, trunk: 5.2, crown: 'dome', radius: 10.5, widest: 0.24, foot: -0.12, layers: 130, layer: [1.9, 0.2], level: 0.85, near: 'feather', far: 'lace', cards: [[16000, 0.5], [7000, 0.78], [2900, 1.2], [950, 2.05], [270, 3.6]], tone: [0.05, 0.056, 0.017], droop: 0.1 },
  round: { height: 16, trunk: 3.4, crown: 'dome', radius: 6.4, widest: 0.42, layers: 120, layer: [1.4, 0.24], level: 0.5, near: 'twig', far: 'clump', cards: [[15000, 0.42], [6400, 0.66], [2600, 1.02], [850, 1.75], [240, 3.1]], tone: [0.0285, 0.0385, 0.0135], droop: 0.35 },
  tall: { height: 20, trunk: 5, crown: 'dome', radius: 6, widest: 0.45, layers: 130, layer: [1.35, 0.26], level: 0.55, near: 'feather', far: 'clump', cards: [[15000, 0.44], [6400, 0.68], [2600, 1.06], [850, 1.82], [240, 3.2]], tone: [0.0335, 0.0455, 0.015], droop: 0.25 },
  column: { height: 12, trunk: 1.2, crown: 'column', radius: 1.35, widest: 0.3, layers: 60, layer: [0.62, 0.2], level: 0.2, near: 'twig', far: 'clump', cards: [[5200, 0.36], [2400, 0.54], [900, 0.86], [300, 1.5], [90, 2.5]], tone: [0.0245, 0.0395, 0.0125], droop: 1.1 },
  bush: { height: 1.7, trunk: 0.12, crown: 'dome', radius: 1.35, widest: 0.35, layers: 22, layer: [0.46, 0.12], level: 0.35, near: 'shrub', far: 'shrub', cards: [[1500, 0.26], [700, 0.38], [280, 0.6], [90, 1], [26, 1.7]], tone: [0.034, 0.046, 0.0145], droop: 0.1 },
  small: { height: 4.6, trunk: 1.1, crown: 'dome', radius: 1.8, widest: 0.42, layers: 34, layer: [0.62, 0.15], level: 0.4, near: 'shrub', far: 'shrub', cards: [[3000, 0.3], [1300, 0.46], [520, 0.72], [160, 1.25], [48, 2]], tone: [0.036, 0.0495, 0.015], droop: 0.15 },
  creeper: { height: 0.3, trunk: 0.02, crown: 'dome', radius: 0.42, widest: 0.3, layers: 14, layer: [0.17, 0.03], level: 0.6, near: 'shrub', far: 'shrub', cards: [[420, 0.13], [220, 0.18], [110, 0.26], [36, 0.46], [12, 0.8]], tone: [0.048, 0.07, 0.0085], droop: 0.1 },
  fig: { height: 5, trunk: 1.5, crown: 'block', radius: 4.7, widest: 0.5, layers: 1000, layer: [0.35, 0.07], level: 0.08, near: 'twig', far: 'clump', cards: [[27000, 0.3], [12000, 0.44], [5000, 0.68], [1500, 1.15], [430, 2]], tone: [0.0265, 0.0425, 0.0125], droop: 0.1, even: true },
  mat: { height: 0.15, trunk: 0.01, crown: 'dome', radius: 0.3, widest: 0.3, layers: 18, layer: [0.13, 0.02], level: 0.8, near: 'clover', far: 'clover', cards: [[340, 0.09], [190, 0.12], [80, 0.19], [28, 0.32], [10, 0.6]], tone: [0.05, 0.077, 0.0105], droop: 0.02, even: true },
  pale: { height: 0.6, trunk: 0.05, crown: 'dome', radius: 0.42, widest: 0.35, layers: 16, layer: [0.17, 0.05], level: 0.5, near: 'shrub', far: 'shrub', cards: [[620, 0.13], [300, 0.19], [130, 0.29], [44, 0.5], [14, 0.86]], tone: [0.155, 0.172, 0.098], droop: 0.1, even: true },
  hedge: { height: 0.65, trunk: 0.02, crown: 'block', radius: 0.36, widest: 0.5, layers: 130, layer: [0.1, 0.02], level: 0.12, near: 'shrub', far: 'shrub', cards: [[900, 0.085], [420, 0.125], [170, 0.2], [54, 0.36], [18, 0.62]], tone: [0.022, 0.036, 0.0115], droop: 0.05, even: true },
  blossom: { height: 2, trunk: 0.5, crown: 'dome', radius: 0.95, widest: 0.42, layers: 34, layer: [0.34, 0.09], level: 0.45, near: 'shrub', far: 'shrub', cards: [[1700, 0.17], [760, 0.26], [300, 0.41], [96, 0.72], [30, 1.2]], tone: [0.16, 0.052, 0.036], droop: 0.12, even: true },
}

export interface Grown { leaves: THREE.BufferGeometry; wood: THREE.BufferGeometry | null }

/** Leaf cards of one tree: flat pictures of twigs that are lit as part of a round crown. */
export class Cards {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private col: number[] = []
  private index: number[] = []

  /** A number of its own for every card. Cards behind each other must not let light through at the same spots. */
  private own() { return (this.pos.length / 12 * 0.7548777) % 1 }

  /** `up` runs from the stalk to the tip; `flip` mirrors the picture; `even` plants of one kind all have the same green. */
  add(cell: CellName, stalk: THREE.Vector3, up: THREE.Vector3, side: THREE.Vector3, w: number, h: number, normal: THREE.Vector3, tone: THREE.Color, flip = false, even = false) {
    const { u0, u1, low, high } = cellUv(cell), k = this.pos.length / 3, own = this.own() + (even ? 1 : 0)
    for (const [a, b] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
      const p = stalk.clone().addScaledVector(side, a * w).addScaledVector(up, b * h)
      this.pos.push(p.x, p.y, p.z)
      this.nor.push(normal.x, normal.y, normal.z)
      this.uv.push((a < 0) !== flip ? u0 : u1, b ? high : low)
      this.col.push(tone.r, tone.g, tone.b, own)
    }
    this.index.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }

  /** Free quad with its own picture coordinates, for bent palm leaves. */
  quad(p: THREE.Vector3[], n: THREE.Vector3[], uv: [number, number][], tone: THREE.Color) {
    const k = this.pos.length / 3, own = this.own()
    p.forEach((q, i) => { this.pos.push(q.x, q.y, q.z); this.nor.push(n[i].x, n[i].y, n[i].z); this.uv.push(...uv[i]); this.col.push(tone.r, tone.g, tone.b, own) })
    this.index.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }

  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 4))
    g.setIndex(this.index)
    return g
  }
}

interface Node { p: THREE.Vector3; parent: number; r: number }

/** Tapered bars for every branch thicker than `least`. */
function timber(nodes: Node[], least: number, tone: [number, number, number]) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], index: number[] = [], up = new THREE.Vector3(0, 1, 0)
  nodes.forEach((n, i) => {
    if (n.parent < 0 || n.r < least) return
    const a = nodes[n.parent], d = n.p.clone().sub(a.p).normalize(), sides = a.r > 0.22 ? 9 : a.r > 0.07 ? 6 : a.r > 0.03 ? 4 : 3
    const s = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize(), t = new THREE.Vector3().crossVectors(s, d), k = pos.length / 3
    for (const [q, r] of [[a, a.r], [n, n.r]] as const) for (let j = 0; j < sides; j++) {
      const w = j / sides * Math.PI * 2, o = s.clone().multiplyScalar(Math.cos(w)).addScaledVector(t, Math.sin(w)), p = q.p.clone().addScaledVector(o, Math.min(r, a.r)), shade = lerp(0.8, 1.1, ((i * 37) % 17) / 17)
      pos.push(p.x, p.y, p.z); nor.push(o.x, o.y, o.z); col.push(tone[0] * shade, tone[1] * shade, tone[2] * shade)
    }
    for (let j = 0; j < sides; j++) { const p = k + j, q = k + (j + 1) % sides; index.push(p, q, q + sides, p, q + sides, p + sides) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3))
  g.setIndex(index)
  return g
}

interface Layer { c: THREE.Vector3; up: THREE.Vector3; e1: THREE.Vector3; e2: THREE.Vector3; out: THREE.Vector3; r: number; phase: number; tone: number }

/**
 * Grows a broad-leaved tree. Its crown is a rounded shell of foliage layers, as
 * leaves seek the light at the outside. Branches reach for those layers the way
 * real shoots compete for space (space colonisation, Runions 2007).
 */
export function growTree(f: Form, seed: number): Grown[] {
  const rnd = random(seed), span = (a: number, b: number) => a + (b - a) * rnd(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const middle = lerp(f.trunk, f.height, f.widest), core = V(0, middle, 0), squash = V(span(0.9, 1.1), 1, span(0.9, 1.1)), p = Array.from({ length: 6 }, () => rnd() * Math.PI * 2)
  // Big limbs push the crown out here and there, so no two outlines are alike.
  const swell = (a: number, y: number) => 1 + 0.13 * Math.sin(a * 2 + p[0]) * Math.cos(y * 2.2 + p[1]) + 0.1 * Math.sin(a * 3 + p[2]) * Math.sin(y * 3.4 + p[3]) + 0.06 * Math.sin(a * 5 + p[4] + y * 3)
  const layers = Array.from({ length: f.layers }, (_, i): Layer => {
    const a = i * 2.399963 + span(-0.25, 0.25), t = (i + 0.5) / f.layers
    let c: THREE.Vector3, r = f.layer[0] * span(0.7, 1.25)
    if (f.crown === 'column') {
      const slim = Math.min(1, t * 6 + 0.35) * (1 - 0.72 * t ** 2.4)
      c = V(Math.cos(a) * f.radius * 0.62 * slim, lerp(f.trunk, f.height - 0.4, t), Math.sin(a) * f.radius * 0.62 * slim)
      r *= 0.55 + 0.45 * slim
    } else if (f.crown === 'block') {
      // Under side, flank and flat top of a loaf with rounded edges.
      const q = t < 0.18 ? 0.35 + 0.65 * Math.sqrt(t / 0.18) : t < 0.56 ? 1 : Math.sqrt((1 - t) / 0.44), y = t < 0.18 ? -1 : t < 0.56 ? lerp(-0.95, 0.95, (t - 0.18) / 0.38) : 1, round = (q ** 4 + Math.abs(y) ** 4) ** 0.25, deep = i % 9 === 4 ? span(0.5, 0.75) : span(0.965, 1.01)
      c = V(Math.cos(a) * q / round * deep * (f.radius - r * 0.4), middle + y / round * deep * (f.height - f.trunk) / 2, Math.sin(a) * q / round * deep * (f.radius - r * 0.4))
    } else {
      const y = lerp(f.foot ?? -0.7, 0.99, t), q = Math.sqrt(1 - y * y), deep = (i % 9 === 4 ? span(0.45, 0.72) : span(0.88, 1.02)) * swell(a, y), edge = 1 - r * 0.62 / f.radius
      c = V(Math.cos(a) * q * f.radius * edge * deep, middle + y * (y > 0 ? f.height - middle - 0.3 : middle - f.trunk) * Math.min(1, deep), Math.sin(a) * q * f.radius * edge * deep).multiply(squash)
    }
    const out = c.clone().sub(core)
    if (f.crown === 'column') out.set(c.x, 0.1, c.z)
    if (f.crown === 'block') out.set((c.x / f.radius) ** 3, ((c.y - middle) * 2 / (f.height - f.trunk)) ** 3, (c.z / f.radius) ** 3).multiplyScalar(9)
    out.normalize()
    const up = V(0, f.level, 0).addScaledVector(out, 1 - f.level).add(V(span(-0.14, 0.14), 0.12, span(-0.14, 0.14))).normalize(), e1 = V(0, 0, 0).crossVectors(up, Math.abs(up.x) > 0.8 ? V(0, 0, 1) : V(1, 0, 0)).normalize()
    return { c, up, e1, e2: V(0, 0, 0).crossVectors(up, e1), out, r, phase: rnd() * 6.3, tone: span(-1, 1) }
  })
  /** A place for one bunch of leaves in a layer: a shallow, drooping, ragged disc. */
  const spot = () => {
    const l = layers[Math.floor(rnd() * layers.length)], q = Math.sqrt(rnd()), a = rnd() * Math.PI * 2, wave = 1 + 0.22 * Math.sin(a * 3 + l.phase) + 0.12 * Math.sin(a * 5 + l.phase * 2)
    const dir = l.e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(l.e2, Math.sin(a))
    return { l, q, dir, p: l.c.clone().addScaledVector(dir, q * l.r * wave).addScaledVector(l.up, l.r * (0.16 - 0.34 * q * q) + span(-1, 1) * f.layer[1]) }
  }

  // Trunk, then branches that grow towards the crown.
  const step = f.height / 34, nodes: Node[] = [{ p: V(0, -0.3, 0), parent: -1, r: 0 }], lean = V(span(-0.5, 0.5), 0, span(-0.5, 0.5))
  for (let y = step; y < f.trunk; y += step) nodes.push({ p: V(0, y, 0).addScaledVector(lean, (y / f.trunk) ** 2).add(V(span(-0.05, 0.05), 0, span(-0.05, 0.05))), parent: nodes.length - 1, r: 0 })
  if (f.crown === 'column') for (let y = f.trunk; y < f.height - 1; y += step) nodes.push({ p: V(lean.x, y, lean.z), parent: nodes.length - 1, r: 0 })
  const goals = Array.from({ length: 560 }, () => { const s = spot(); return { p: s.p.addScaledVector(s.l.up, -f.layer[1]), near: 0, d: Infinity } })
  let fresh = 0
  for (let round = 0; round < 120 && goals.length && nodes.length < 1900; round++) {
    for (const g of goals) for (let i = fresh; i < nodes.length; i++) { const d = g.p.distanceToSquared(nodes[i].p); if (d < g.d) { g.d = d; g.near = i } }
    fresh = nodes.length
    const pull = new Map<number, THREE.Vector3>()
    for (const g of goals) {
      const v = pull.get(g.near) ?? V(0, 0, 0)
      v.add(g.p.clone().sub(nodes[g.near].p).normalize())
      pull.set(g.near, v)
    }
    for (const [i, v] of pull) {
      const before = nodes[i].parent >= 0 ? nodes[i].p.clone().sub(nodes[nodes[i].parent].p).normalize() : V(0, 1, 0)
      v.normalize().addScaledVector(before, 0.55).add(V(span(-0.16, 0.16), 0.08 + span(-0.12, 0.12), span(-0.16, 0.16))).normalize()
      nodes.push({ p: nodes[i].p.clone().addScaledVector(v, step), parent: i, r: 0 })
    }
    for (let i = goals.length - 1; i >= 0; i--) if (goals[i].d < (step * 1.5) ** 2) goals.splice(i, 1)
  }
  // Pipe model: a branch is as thick as everything it carries, and the trunk fits the height of the tree.
  const load = new Float64Array(nodes.length)
  for (let i = nodes.length - 1; i > 0; i--) { load[i] ||= 1; load[nodes[i].parent] += load[i] }
  const girth = f.height * 0.0165
  nodes.forEach((n, i) => { n.r = girth * (load[i] / load[0]) ** (1 / 2.25) * (1 + 0.55 * Math.exp(-Math.max(0, n.p.y) / (f.height * 0.03))) })

  const shade = shading(Array.from({ length: 9000 }, () => spot().p), f.cards[1][0] * f.cards[1][1] ** 2 * 0.4, f.height / 28)
  const bark: [number, number, number] = [0.105, 0.086, 0.066], Y = V(0, 1, 0)
  return f.cards.map(([count, size], lod) => {
    const cards = new Cards(), fine = lod < 3, cell = fine ? f.near : f.far
    for (let i = 0; i < count; i++) {
      const { l, q, dir, p } = spot(), any = V(span(-1, 1), span(-1, 1), span(-1, 1)), face = V(0, 0, 0), tip = V(0, 0, 0)
      if (fine) {
        // Half of the twigs lie in their layer, the others tilt up towards the light outside.
        tip.copy(dir).multiplyScalar(0.35 + q * 0.6).addScaledVector(l.out, 0.55).addScaledVector(any, 0.5).addScaledVector(Y, -f.droop * (0.25 + q)).normalize()
        face.copy(l.up).multiplyScalar(i % 2 ? 1 : 0.35).addScaledVector(l.out, i % 2 ? 0.25 : 0.9).addScaledVector(any, 0.5)
      } else {
        tip.copy(Y).addScaledVector(l.out, 0.25).addScaledVector(any, 0.22).normalize()
        face.copy(l.out).multiplyScalar(0.9).addScaledVector(Y, 0.35).addScaledVector(any, 0.45)
      }
      const side = V(0, 0, 0).crossVectors(tip, face).normalize(), w = size * span(0.78, 1.22), h = fine ? w : w * 0.72, warm = l.tone * 0.05 + span(-0.05, 0.05) + (rnd() < 0.02 ? 0.35 : 0)
      const normal = l.up.clone().multiplyScalar(0.75).addScaledVector(dir, q * 0.45).addScaledVector(l.out, 0.45).addScaledVector(any, 0.16).normalize()
      const light = lerp(0.24, 1.15, shade(p) ** 0.75) * (1 + 0.09 * l.tone) * span(0.92, 1.08)
      const tone = new THREE.Color(f.tone[0] * light * (1 + warm * 1.8), f.tone[1] * light * (1 + warm * 0.6), f.tone[2] * light * (1 - warm * 0.5))
      cards.add(cell, p.clone().addScaledVector(tip, -h * (fine ? 0.35 : 0.5)), tip, side, w, h, normal, tone, rnd() < 0.5, f.even)
    }
    const least = [0.011, 0.018, 0.034, 0.08, 0.15][lod]
    return { leaves: cards.build(), wood: timber(nodes, least, bark) }
  })
}

/** Share of the sky that reaches a point inside a crown, worked out from how thickly leaves stand around it. */
function shading(points: THREE.Vector3[], leafArea: number, cell: number) {
  const low = new THREE.Vector3(Infinity, Infinity, Infinity), top = low.clone().negate()
  for (const p of points) { low.min(p); top.max(p) }
  const n = top.clone().sub(low).divideScalar(cell).addScalar(1).floor(), grid = new Float32Array((n.x + 1) * (n.y + 1) * (n.z + 1))
  const at = (x: number, y: number, z: number) => { const i = Math.floor((x - low.x) / cell), j = Math.floor((y - low.y) / cell), k = Math.floor((z - low.z) / cell); return i < 0 || j < 0 || k < 0 || i > n.x || j > n.y || k > n.z ? -1 : i + j * (n.x + 1) + k * (n.x + 1) * (n.y + 1) }
  for (const p of points) grid[at(p.x, p.y, p.z)] += leafArea / points.length / cell ** 3
  const ways = Array.from({ length: 14 }, (_, i) => { const y = lerp(0.97, -0.12, i / 13), a = i * 2.399963, q = Math.sqrt(1 - y * y); return [Math.cos(a) * q, y, Math.sin(a) * q, 0.35 + 0.65 * Math.max(0, y)] })
  const weight = ways.reduce((a, w) => a + w[3], 0)
  return (p: THREE.Vector3) => {
    let seen = 0
    for (const [x, y, z, w] of ways) {
      let depth = 0
      for (let t = cell * 0.8; t < 14 && depth < 5; t += cell) { const i = at(p.x + x * t, p.y + y * t, p.z + z * t); if (i >= 0) depth += grid[i] * cell * 0.5 }
      seen += w * Math.exp(-depth)
    }
    return seen / weight
  }
}

/** Coconut or royal palm: a ringed trunk and long bent leaves with hanging leaflets. An old one is tall and thin, with few and tired leaves. */
export function growPalm(royal: boolean, seed: number, old = false): Grown[] {
  const rnd = random(seed), span = (a: number, b: number) => a + (b - a) * rnd(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const height = royal ? 10 : old ? 18.6 : 12.5, lean = royal ? V(0, 0, 0) : V(span(-1.6, 1.6), 0, span(-1.6, 1.6)), nodes: Node[] = []
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, r = royal ? lerp(0.23, 0.15, t) * (1 + 0.35 * Math.exp(-(((t - 0.4) / 0.25) ** 2))) : lerp(0.17, 0.11, t) * (1 + 0.9 * Math.exp(-t * 14))
    nodes.push({ p: V(0, -0.2 + t * height, 0).addScaledVector(lean, t ** 1.7), parent: i - 1, r })
  }
  const top = nodes[14].p, tone0: [number, number, number] = royal ? [0.2, 0.19, 0.165] : [0.13, 0.112, 0.09], fronds = royal ? 15 : old ? 17 : 25
  const plan = Array.from({ length: fronds }, (_, i) => ({ a: i * 2.399963 + span(-0.2, 0.2), rise: lerp(1.25, -0.62, (i / (fronds - 1)) ** 0.8), length: (royal ? 3.3 : old ? 2.7 * span(0.75, 1.1) : 4.3) * span(0.9, 1.08), old: old ? lerp(0.35, 1, i / fronds) : i / fronds }))
  const { u0, u1, low, high } = cellUv('frond'), mid = (low + high) / 2
  return [12, 9, 6, 4, 3].map((parts, lod) => {
    const cards = new Cards()
    for (const f of plan) {
      const dir = V(Math.cos(f.a) * Math.cos(f.rise), Math.sin(f.rise), Math.sin(f.a) * Math.cos(f.rise)), side = V(-Math.sin(f.a), 0, Math.cos(f.a)), sag = f.length * lerp(0.34, old ? 0.95 : 0.5, f.old)
      const at = (t: number) => top.clone().addScaledVector(dir, f.length * t).add(V(0, -sag * t * t, 0)), tone = new THREE.Color(0.036, 0.053, 0.014).lerp(new THREE.Color(0.1, 0.075, 0.036), f.old > 0.86 ? 0.8 : f.old * 0.16).multiplyScalar(span(0.85, 1.15))
      if (lod < 3) {
        // Close by, every leaflet is there: it leaves the rib at an angle and bends down under its own weight.
        const n = [58, 36, 22][lod], half = [0.021, 0.034, 0.055][lod], blade = cellUv('blade'), Y = V(0, 1, 0)
        const strip = (a: THREE.Vector3, b: THREE.Vector3, w: THREE.Vector3, ra: number, rb: number, va: number, vb: number, up: THREE.Vector3, shade: THREE.Color) => cards.quad([a.clone().addScaledVector(w, -ra), a.clone().addScaledVector(w, ra), b.clone().addScaledVector(w, rb), b.clone().addScaledVector(w, -rb)], [up, up, up, up], [[blade.u0, va], [blade.u1, va], [blade.u1, vb], [blade.u0, vb]], shade)
        for (let i = 0; i < 9; i++) {
          const a = at(i / 9), b = at((i + 1) / 9), w = V(0, 0, 0).crossVectors(b.clone().sub(a), Y).normalize()
          strip(a, b, w, lerp(0.045, 0.012, i / 9), lerp(0.045, 0.012, (i + 1) / 9), blade.low, blade.low + (blade.high - blade.low) * 0.3, Y, tone.clone().multiplyScalar(1.5))
        }
        for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
          const t = lerp(0.1, 1, (i + rnd() * 0.5) / n), root = at(t), along = at(Math.min(1, t + 0.02)).sub(at(t - 0.02)).normalize(), open = lerp(1.05, 0.35, t ** 1.6) + span(-0.07, 0.07)
          const length = (royal ? 0.62 : 0.86) * Math.min(1, 0.38 + t * 2.4) * (1 - 0.62 * t ** 4) * span(0.88, 1.08), hang = lerp(0.35, 0.95, f.old) + span(-0.12, 0.12)
          const out = along.clone().multiplyScalar(Math.cos(open)).addScaledVector(side, s * Math.sin(open)).addScaledVector(Y, 0.22 - hang * 0.5).normalize()
          const knee = root.clone().addScaledVector(out, length * 0.5), tip = knee.clone().addScaledVector(out.clone().addScaledVector(Y, -hang).normalize(), length * 0.5)
          const w = V(0, 0, 0).crossVectors(out, Y).normalize().addScaledVector(Y, span(-0.5, 0.5)).normalize(), up = V(0, 0, 0).crossVectors(w, out).normalize()
          if (up.y < 0) up.negate()
          const shade = tone.clone().multiplyScalar(span(0.78, 1.22)), mid = lerp(blade.low, blade.high, 0.5)
          strip(root, knee, w, half * 0.7, half, blade.low, mid, up, shade)
          strip(knee, tip, w, half, half * 0.12, mid, blade.high, up, shade)
        }
        continue
      }
      for (let i = 0; i < parts; i++) {
        const t0 = i / parts, t1 = (i + 1) / parts, a = at(t0), b = at(t1), along = b.clone().sub(a).normalize(), up = new THREE.Vector3().crossVectors(along, side).normalize()
        if (up.y < 0) up.negate()
        for (const s of [-1, 1]) {
          const hang = lerp(0.5, 1.1, f.old), wide = 0.62, edge = (t: number, p: THREE.Vector3) => p.clone().addScaledVector(side, s * wide * Math.cos(hang * (0.6 + t * 0.4))).addScaledVector(up, -wide * Math.sin(hang * (0.6 + t * 0.4)))
          const n = up.clone().addScaledVector(side, s * 0.55).normalize(), v = s < 0 ? low : high, u = (t: number) => lerp(u0, u1, t)
          cards.quad([a, b, edge(t1, b), edge(t0, a)], [n, n, n, n], [[u(t0), mid], [u(t1), mid], [u(t1), v], [u(t0), v]], tone)
        }
      }
    }
    return { leaves: cards.build(), wood: lod < 4 ? timber(nodes, 0.01, tone0) : timber(nodes.filter((_, i) => i % 7 === 0).map((n, i) => ({ ...n, parent: i - 1 })), 0.01, tone0) }
  })
}

/** A tussock of longer grass: a few crossed pictures of blades, 1 m high at scale 1. */
export function growTuft(seed: number): Grown[] {
  const rnd = random(seed), up = new THREE.Vector3(0, 1, 0)
  return [9, 7, 5, 3, 2].map((n) => {
    const cards = new Cards()
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI + rnd() * 0.5, side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), lean = new THREE.Vector3((rnd() - 0.5) * 0.5, 1, (rnd() - 0.5) * 0.5).normalize(), off = new THREE.Vector3((rnd() - 0.5) * 0.5, -0.06, (rnd() - 0.5) * 0.5)
      cards.add('tuft', off, lean, side, 1.25, 0.8 + rnd() * 0.35, up, new THREE.Color(0.112, 0.102, 0.0085).lerp(new THREE.Color(0.22, 0.15, 0.045), rnd() < 0.15 ? 0.7 : 0).multiplyScalar(0.75 + rnd() * 0.5), rnd() < 0.5)
    }
    return { leaves: cards.build(), wood: null }
  })
}
