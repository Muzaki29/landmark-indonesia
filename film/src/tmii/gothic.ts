import * as THREE from 'three'
import { Face } from '../engine/kit'
import { Mason, PAINT, gothic } from './build'

export type P = [number, number]
const W = PAINT.white, G = PAINT.ochre, V = THREE.Vector3

/** Outline of a leaf ornament with n round lobes; the first lobe points up. */
export function leaves(n: number, r: number, x: number, y: number) {
  const c = r * 0.56, q = r - c, pts: THREE.Vector2[] = []
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2
    let far = r * 0.3
    for (let j = 0; j < n; j++) { const d = a - Math.PI / 2 - j / n * Math.PI * 2, s = q * q - (c * Math.sin(d)) ** 2; if (s > 0) far = Math.max(far, c * Math.cos(d) + Math.sqrt(s)) }
    pts.push(new THREE.Vector2(x + Math.cos(a) * far, y + Math.sin(a) * far))
  }
  return new THREE.Path(pts)
}

/** Pointed arch as a line of points from foot to foot. Its two circles have their centres `c` beyond the axis; lobes cut cusps into it. */
export function ogive(half: number, spring: number, c: number, n = 10, lobes = 0, deep = 0): P[] {
  const r = half + c, end = Math.acos(c / r), left = Array.from({ length: n + 1 }, (_, i): P => { const a = end * i / n, q = r - deep * (1 - Math.abs(Math.sin(Math.PI * lobes * i / n))) ** 1.6; return [c - Math.cos(a) * q, spring + Math.sin(a) * q] })
  return [...left, ...left.slice(0, -1).reverse().map(([x, y]): P => [-x, y])]
}

/** Closed outline through points. */
export const shape = (pts: P[]) => new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)))

/** Parts of brick castles with painted stone trim: brackets, galleries, tracery, gilded finials. */
export class Works extends Mason {
  private base: THREE.Matrix4 | null = null

  add(material: string, geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, matrix?: THREE.Matrix4) {
    return super.add(material, geometry, color, this.base ? (matrix ? this.base.clone().multiply(matrix) : this.base) : matrix)
  }

  /** Everything built by `make` is moved or scaled as one piece. */
  within(base: THREE.Matrix4, make: () => void) {
    this.base = base
    make()
    this.base = null
    return this
  }

  /** Outline given as distance from the wall and height, `w` wide. `turn` is the direction it points to. */
  bracket(x: number, y: number, z: number, turn: number, w: number, profile: P[], mat = 'white', color: THREE.Color = W) {
    return this.add(mat, new THREE.ExtrudeGeometry(shape(profile), { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2), color, new THREE.Matrix4().makeRotationY(turn - Math.PI / 2).setPosition(x, y, z))
  }

  /** Upright body with n flat sides, one of which faces the front. `r` is the distance to a side. */
  poly(mat: string, color: THREE.Color, x: number, z: number, y0: number, y1: number, r0: number, r1 = r0, n = 8, turn = 0) {
    const k = 1 / Math.cos(Math.PI / n)
    const g = new THREE.CylinderGeometry(r1 * k, r0 * k, y1 - y0, n).rotateY(Math.PI / n + Math.PI / 2 + turn).toNonIndexed()
    g.computeVertexNormals()
    return this.add(mat, g, color, new THREE.Matrix4().makeTranslation(x, (y0 + y1) / 2, z))
  }

  /** Upside-down flight of steps that carries a turret; it grows from r0 below to r1 above. */
  steps(x: number, z: number, y0: number, y1: number, r0: number, r1: number, n: number, sides = 8, turn = 0) {
    for (let i = 0; i < n; i++) {
      const a = y0 + (y1 - y0) * i / n, b = y0 + (y1 - y0) * (i + 1) / n, r = r0 + (r1 - r0) * i / (n - 1)
      this.poly('white', W, x, z, a, b - (b - a) * 0.28, r * 0.94, r, sides, turn)
      this.poly('white', W, x, z, b - (b - a) * 0.28, b, r * 1.045, r * 1.045, sides, turn)
    }
    return this
  }

  /** Bars along a line of points on a wall; x and y are measured on the wall. */
  bars(pts: P[], w: number, deep: number, x: number, y: number, z: number, turn: number, out = 0, mat = 'white', color: THREE.Color = W) {
    const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z)
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (l < 1e-4) continue
      this.add(mat, new THREE.BoxGeometry(l + w * 0.45, w, deep).rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, out + deep / 2), color, m)
    }
    return this
  }

  /** Upright bars whose tops part into arcs that cross each other, cut off where `inside` ends. */
  tracery(w: number, n: number, y0: number, spring: number, r: number, inside: (x: number, y: number) => boolean, bar: number, deep: number, x: number, y: number, z: number, turn: number, out = 0) {
    for (let i = 0; i <= n; i++) {
      const q = -w / 2 + w * i / n
      if (i > 0 && i < n) this.bars([[q, y0], [q, spring]], bar, deep, x, y, z, turn, out)
      for (const s of [-1, 1]) {
        const run: P[] = []
        for (let t = 0; t <= 24; t++) {
          const a = t / 24 * 1.45, p: P = [q + s * (r - Math.cos(a) * r), spring + Math.sin(a) * r]
          if (inside(p[0], p[1])) run.push(p)
          else if (run.length) break
        }
        if (run.length > 1) this.bars(run, bar * 0.86, deep * 0.9, x, y, z, turn, out)
      }
    }
    return this
  }

  /** Moulded pointed arch: ribs between neighbouring half widths, each with its own depth. */
  arch(half: number[], c: number, spring: number, foot: number, ribs: number[], x: number, y: number, z: number, turn: number, mat = 'white', color: THREE.Color = W) {
    ribs.forEach((deep, i) => this.plate(mat, color, shape([[-half[i + 1], foot], ...ogive(half[i + 1], spring, c), [half[i + 1], foot], [half[i], foot], ...ogive(half[i], spring, c).reverse(), [-half[i], foot]]), deep, x, y, z, turn))
    return this
  }

  /**
   * Broad window with a crown of one whole and two half gables, as on the front
   * of the castle. `w` by `h` with its foot at y; crossing bars fill it.
   */
  crownWindow(x: number, y: number, z: number, w: number, h: number, turn: number, lights = 4) {
    // Height of the upper edge for u from -1 to 1: low between the gables, high in the middle and at both sides.
    const edge = (u: number) => { const v = Math.abs(u) < 0.5 ? 1 - Math.abs(u) * 2 : (Math.abs(u) - 0.5) * 2; return h - 0.62 * (1 - v ** 1.25) }
    const rim = (q: number, foot: number): P[] => [[-w / 2 + q, foot], ...Array.from({ length: 33 }, (_, i): P => { const x0 = (i / 16 - 1) * (w / 2 - q); return [x0, edge(x0 / (w / 2)) - q * 1.6] }), [w / 2 - q, foot]]
    const o = new V(Math.sin(turn), 0, Math.cos(turn)), inner = rim(0.21, 0.12)
    this.plate('glass', PAINT.glass, shape(inner), 0.02, x + o.x * 0.01, y, z + o.z * 0.01, turn)
    ;[[0, 0.07, 0.24], [0.07, 0.14, 0.17], [0.14, 0.215, 0.1]].forEach(([a, b, deep]) => { const s = shape(rim(a, 0)); s.holes.push(new THREE.Path(rim(b, 0.12).map(([p, q]) => new THREE.Vector2(p, q)))); this.plate('white', W, s, deep, x, y, z, turn) })
    this.tracery(w - 0.42, lights, 0.1, h * 0.52, (w - 0.42) / lights * 1.55, (p, q) => Math.abs(p) < w / 2 - 0.2 && q < edge(p / (w / 2)) - 0.27, 0.085, 0.09, x, y, z, turn, 0.015)
    // Cusps: a small round eye in every opening of the net.
    const n = (w - 0.42) / lights
    for (let i = 0; i < lights; i++) this.bars(ogive(n * 0.36, h * 0.49, n * 0.3, 7, 1.5, 0.05), 0.045, 0.06, x + Math.cos(turn) * ((i + 0.5) * n - w / 2 + 0.21), y, z - Math.sin(turn) * ((i + 0.5) * n - w / 2 + 0.21), turn, 0.02)
    this.box('white', W, x + o.x * 0.14, y - 0.05, z + o.z * 0.14, w + 0.16, 0.14, 0.34, turn)
    return this
  }

  /** Row of equal pierced slabs between two heights on a wall. `pierce` gets the size of one slab and returns its holes. */
  pierced(f: Face, s0: number, s1: number, y0: number, y1: number, out: number, n: number, pierce: (w: number, h: number) => THREE.Path[], thick = 0.09) {
    const p = (s1 - s0) / n, h = y1 - y0
    for (let i = 0; i < n; i++) {
      const c = f.at(s0 + p * (i + 0.5), y0, out - thick), s = shape([[-p / 2, 0], [p / 2, 0], [p / 2, h], [-p / 2, h]])
      s.holes.push(...pierce(p, h))
      this.plate('white', W, s, thick, c.x, c.y, c.z, f.turn)
    }
    return this
  }

  /** Battlements on a straight wall top, with a painted edge that follows every step. */
  teeth(f: Face, s0: number, s1: number, y: number, h: number, thick: number, out: number, step = 1.05, brick = PAINT.glaze) {
    const n = Math.max(1, Math.round((s1 - s0) / step)), p = (s1 - s0) / n, t = 0.075
    for (let i = 0; i < n; i++) {
      const a = s0 + p * (i + 0.21), b = s0 + p * (i + 0.79)
      f.panel('brick', brick, a, b, y, y + h, out - thick, out)
      f.panel('white', W, a - t, b + t, y + h, y + h + t, out - thick - 0.03, out + 0.045)
      f.panel('white', W, a - t, a, y, y + h, out - thick - 0.03, out + 0.045).panel('white', W, b, b + t, y, y + h, out - thick - 0.03, out + 0.045)
      f.panel('white', W, a - p * 0.42 + t, a - t, y, y + t, out - thick - 0.03, out + 0.045)
    }
    return this
  }

  /** Straight wall: brick, a row of brackets, a leaning parapet and battlements. */
  bulwark(points: P[], o: { y0: number; band: number; top: number; thick: number; out: number; each: number; wide: number; drop: P[]; step?: number }) {
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]], f = new Face(this, new V(a[0], 0, a[1]), new V(b[0], 0, b[1])), l = f.length, e = o.out * 0.42
      f.panel('brick', PAINT.glaze, 0, l, o.y0, o.band, -o.thick, 0)
      const n = Math.max(1, Math.round(l / o.each))
      for (let j = 0; j < n; j++) { const p = f.at((j + 0.5) * l / n, o.band, 0); this.bracket(p.x, p.y, p.z, Math.atan2(f.normal.x, f.normal.z), o.wide, o.drop) }
      f.panel('white', W, -e, l + e, o.band, o.band + 0.11, -o.thick, o.out + 0.07).panel('white', W, -e, l + e, o.band + 0.11, o.band + 0.17, -o.thick, o.out + 0.03)
      f.panel('brick', PAINT.glaze, -e, l + e, o.band + 0.17, o.top - 0.5, -o.thick, o.out)
      this.teeth(f, -e, l + e, o.top - 0.5, 0.42, 0.3, o.out, o.step)
    }
    return this
  }

  /** Gallery around a tower: stepped brackets, a brick ledge and a parapet pierced with leaves. */
  gallery(x: number, z: number, y: number, shaft: number, rim: number, o: { sides: number; holes: number; tall: number; ledge: number; brackets: number; drop: number }) {
    const n = o.sides, w = 2 * rim * Math.tan(Math.PI / n), out = rim - shaft
    this.poly('white', W, x, z, y, y + 0.1, rim + 0.03, rim + 0.08, n).poly('white', W, x, z, y + 0.1, y + 0.15, rim + 0.03, rim + 0.03, n)
    this.poly('mild', PAINT.glaze, x, z, y + 0.15, y + o.ledge, rim, rim, n)
    for (let i = 0; i < n; i++) {
      const t = -Math.PI / 2 + i / n * Math.PI * 2, o3 = new V(Math.sin(t), 0, Math.cos(t)), s3 = new V(Math.cos(t), 0, -Math.sin(t)), y0 = y + o.ledge
      const post = w * 0.07, pw = w - post * 2, h = o.tall, s = shape([[-pw / 2, 0], [pw / 2, 0], [pw / 2, h], [-pw / 2, h]]), r = Math.min(h * 0.38, pw / o.holes * 0.4)
      for (let j = 0; j < o.holes; j++) s.holes.push(leaves(3, r * 0.82, ((j + 0.5) / o.holes - 0.5) * pw, h * 0.48))
      const cx = x + o3.x * (rim - 0.1), cz = z + o3.z * (rim - 0.1)
      this.plate('white', W, s, 0.08, cx, y0, cz, t)
      for (let j = 0; j < o.holes; j++) {
        const ring = new THREE.Shape().absarc(((j + 0.5) / o.holes - 0.5) * pw, h * 0.48, r * 1.12, 0, Math.PI * 2, false), hole = new THREE.Path().absarc(((j + 0.5) / o.holes - 0.5) * pw, h * 0.48, r * 0.95, 0, Math.PI * 2, true)
        ring.holes.push(hole)
        this.plate('white', W, ring, 0.11, cx, y0, cz, t)
      }
      this.box('white', W, x + o3.x * (rim - 0.05), y0 + h + 0.035, z + o3.z * (rim - 0.05), w + 0.06, 0.08, 0.19, t)
      this.box('white', W, x + o3.x * (rim - 0.05), y0 - 0.01, z + o3.z * (rim - 0.05), w + 0.03, 0.06, 0.14, t)
      const c = rim / Math.cos(Math.PI / n), a = t + Math.PI / n
      this.box('mild', PAINT.glaze, x + Math.sin(a) * (c - 0.09), y + o.ledge * 0.5 + h * 0.55, z + Math.cos(a) * (c - 0.09), 0.13, h + o.ledge * 0.8, 0.13, a)
      for (let j = 0; j < o.brackets; j++) {
        const q = ((j + 0.5) / o.brackets - 0.5) * w * 0.94, d = o.drop
        this.bracket(x + o3.x * shaft * 0.97 + s3.x * q, y, z + o3.z * shaft * 0.97 + s3.z * q, t, Math.min(0.27, w / o.brackets * 0.52), [[-0.12, -d], [out * 0.34, -d], [out * 0.42, -d * 0.72], [out * 0.62, -d * 0.7], [out * 0.7, -d * 0.4], [out * 0.88, -d * 0.38], [out * 0.96, 0], [-0.12, 0]])
      }
    }
    return this
  }

  /** Gilded flower on a stem: tiers of small curled leaves. */
  finial(x: number, y: number, z: number, h: number, r = 0.13, tiers = 3) {
    this.drum('gold', G, x, z, y, y + h, r * 0.42, r * 0.12, 6)
    for (let i = 0; i < tiers; i++) {
      const v = y + h * (0.42 + 0.5 * i / tiers), q = r * (1.25 - 0.55 * i / tiers)
      for (let j = 0; j < 4; j++) { const a = j * Math.PI / 2 + Math.PI / 4 * (i % 2); this.add('gold', new THREE.SphereGeometry(q * 0.42, 6, 5).scale(1, 0.75, 1), G, new THREE.Matrix4().makeTranslation(x + Math.sin(a) * q * 0.75, v + q * 0.3, z + Math.cos(a) * q * 0.75)); this.rod('gold', G, new V(x, v - q * 0.35, z), new V(x + Math.sin(a) * q * 0.75, v + q * 0.2, z + Math.cos(a) * q * 0.75), q * 0.16, 4) }
    }
    return this.add('gold', new THREE.SphereGeometry(r * 0.3, 7, 6).scale(1, 1.5, 1), G, new THREE.Matrix4().makeTranslation(x, y + h, z))
  }

  /** Small gilded buds along an edge, as they stand on gothic gables. */
  buds(a: THREE.Vector3, b: THREE.Vector3, n: number, out: THREE.Vector3, r = 0.07) {
    for (let i = 0; i < n; i++) {
      const p = a.clone().lerp(b, (i + 0.5) / n)
      this.rod('gold', G, p, p.clone().addScaledVector(out, r * 1.7), r * 0.32, 4)
      this.add('gold', new THREE.SphereGeometry(r * 0.62, 6, 5), G, new THREE.Matrix4().makeTranslation(p.x + out.x * r * 2, p.y + out.y * r * 2 + r * 0.3, p.z + out.z * r * 2))
    }
    return this
  }

  /** Solid between a lower and an upper rectangle, each given as x0, x1, z0, z1, y. */
  wedge(mat: string, color: THREE.Color, low: number[], high: number[]) {
    const c = (r: number[]) => [new V(r[0], r[4], r[2]), new V(r[1], r[4], r[2]), new V(r[1], r[4], r[3]), new V(r[0], r[4], r[3])], a = c(low), b = c(high), pos: number[] = []
    const quad = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, s: THREE.Vector3) => { for (const v of [p, q, r, p, r, s]) pos.push(v.x, v.y, v.z) }
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(a[i], b[i], b[j], a[j]) }
    quad(b[0], b[3], b[2], b[1])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
    return this.add(mat, g, color)
  }

  /** Slender tiled cone that flares at its foot, with a gilded cap and a rod. */
  spire(x: number, z: number, y: number, r: number, h: number, o: { flare?: number; cap?: number; rod?: number } = {}) {
    const flare = o.flare ?? 0.62, cap = o.cap ?? 0.16, body = h * (1 - cap), end = r * flare * cap * 1.05
    this.lathe('tile', PAINT.shingle, x, z, y, [[r * 0.8, -0.05], [r, 0], [r * 0.86, h * 0.04], [r * (flare + 0.08), h * 0.095], [r * flare, h * 0.15], [end, body]], 36)
    this.lathe('white', W, x, z, y - 0.13, [[r * 0.8, 0], [r * 0.95, 0.03], [r * 0.95, 0.1], [r * 0.8, 0.13]], 36)
    this.lathe('gold', G, x, z, y + body, [[end * 1.7, 0], [end * 1.75, 0.05], [end * 1.1, 0.12], [end * 0.9, h * cap * 0.55], [end * 1.25, h * cap * 0.58], [end * 1.25, h * cap * 0.64], [0.02, h * cap]], 14)
    this.drum('gold', G, x, z, y + h - 0.05, y + h + (o.rod ?? 0.9), 0.02, 0.008, 5)
    return this.add('gold', new THREE.SphereGeometry(0.055, 8, 6), G, new THREE.Matrix4().makeTranslation(x, y + h + 0.12, z))
  }

  /** Band of brick with small square windows in white frames, as it runs below the cones. */
  peep(x: number, z: number, y: number, h: number, r: number, n: number, size: number) {
    this.drum('column', PAINT.glaze, x, z, y, y + h, r)
    for (let i = 0; i < n; i++) {
      const t = -Math.PI / 2 + i / n * Math.PI * 2, px = x + Math.sin(t) * r, pz = z + Math.cos(t) * r, c = y + h / 2
      this.box('white', W, px, c, pz, size * 1.7, size * 1.6, 0.09, t)
      this.box('dark', PAINT.dark, px + Math.sin(t) * 0.035, c, pz + Math.cos(t) * 0.035, size, size, 0.05, t)
    }
    return this
  }

  /** Window with a frame that steps back, dark glass and a sill. */
  lancet(x: number, y: number, z: number, w: number, h: number, turn: number, sill = true) {
    const o = new V(Math.sin(turn), 0, Math.cos(turn))
    this.plate('glass', PAINT.glass, gothic(w * 0.86, h * 0.95), 0.02, x, y, z, turn)
    this.frame('white', W, w * 1.2, h + w * 0.17, w * 0.13, 0.09, x, y - 0.04, z, turn).frame('white', W, w, h, w * 0.1, 0.14, x, y, z, turn)
    if (sill) this.box('white', W, x + o.x * 0.09, y - 0.05, z + o.z * 0.09, w * 1.3, 0.1, 0.22, turn)
    return this
  }
}
