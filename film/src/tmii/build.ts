import * as THREE from 'three'
import { Face, Kit } from '../engine/kit'

const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b)

/** Colours in linear light, read from photographs and corrected for the light they were taken in. */
export const PAINT = {
  glazed: c(0.185, 0.056, 0.045), glazedDark: c(0.12, 0.036, 0.03), white: c(0.58, 0.54, 0.49), salmon: c(0.38, 0.185, 0.155), gold: c(0.66, 0.4, 0.12), glass: c(0.018, 0.021, 0.026),
  /** the children's castle as painted in 2025: dark glazed brick, pink shingles, ochre gilding */
  glaze: c(0.098, 0.0205, 0.0155), shingle: c(0.25, 0.118, 0.098), ochre: c(0.41, 0.245, 0.07), door: c(0.082, 0.034, 0.021),
  teak: c(0.2, 0.082, 0.03), brick: c(0.37, 0.096, 0.043), brickOld: c(0.112, 0.043, 0.034), grey: c(0.3, 0.29, 0.27), pale: c(0.52, 0.5, 0.46), steel: c(0.42, 0.42, 0.41), dark: c(0.028, 0.027, 0.026),
  black: c(0.012, 0.012, 0.013), tan: c(0.55, 0.42, 0.27), bronze: c(0.62, 0.42, 0.2),
}

type P = [number, number]

/** Pointed arch outline that stands on y = 0, for windows and doors. */
export function gothic(w: number, h: number) {
  const s = new THREE.Shape(), r = w * 0.95, spring = h - Math.sqrt(r * r - (r - w / 2) ** 2)
  s.moveTo(-w / 2, 0)
  s.lineTo(-w / 2, spring)
  const steps = 8, a1 = Math.acos((r - w / 2) / r)
  for (let i = 1; i <= steps; i++) { const a = Math.PI - a1 * i / steps; s.lineTo(-w / 2 + r + Math.cos(a) * r, spring + Math.sin(a) * r) }
  for (let i = steps - 1; i >= 0; i--) { const a = a1 * i / steps; s.lineTo(w / 2 - r + Math.cos(a) * r, spring + Math.sin(a) * r) }
  s.lineTo(w / 2, 0)
  s.closePath()
  return s
}

/** Shapes that old forts and towers are made of. */
export class Mason extends Kit {
  /** Flat outline that stands on a wall: x along it, y up, thickness outwards. */
  plate(material: string, color: THREE.Color, shape: THREE.Shape, thick: number, x: number, y: number, z: number, turn: number) {
    return this.add(material, new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 }), color, new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z))
  }

  frame(material: string, color: THREE.Color, w: number, h: number, t: number, thick: number, x: number, y: number, z: number, turn: number) {
    const outer = gothic(w, h), inner = gothic(w - t * 2, h - t * 1.6)
    outer.holes.push(new THREE.Path(inner.getPoints()))
    return this.plate(material, color, outer, thick, x, y, z, turn)
  }

  /** Upright round shape with a radius at the bottom and one at the top. */
  drum(material: string, color: THREE.Color, x: number, z: number, y0: number, y1: number, r0: number, r1 = r0, sides = 28) {
    return this.add(material, new THREE.CylinderGeometry(r1, r0, y1 - y0, sides), color, new THREE.Matrix4().makeTranslation(x, (y0 + y1) / 2, z))
  }

  /** Turned profile given as radius, height pairs. */
  lathe(material: string, color: THREE.Color, x: number, z: number, y: number, profile: P[], sides = 32) {
    return this.add(material, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides), color, new THREE.Matrix4().makeTranslation(x, y, z))
  }

  ring(n: number, x: number, z: number, r: number, each: (px: number, pz: number, turn: number, i: number) => void) {
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; each(x + Math.sin(a) * r, z + Math.cos(a) * r, a, i) }
    return this
  }

  /** Brackets, parapet and battlements around a round tower. `y` is where the brackets start. */
  crown(x: number, z: number, y: number, r: number, out: number, o: { lattice?: boolean; brick: THREE.Color; tall?: number } ) {
    const n = Math.max(10, Math.round(r * 13)), rim = r + out, tall = o.tall ?? 0.75
    this.ring(n, x, z, r + out * 0.45, (px, pz, t) => this.box('white', PAINT.white, px, y + 0.32, pz, 0.13, 0.5, out * 1.1, t))
    this.lathe('white', PAINT.white, x, z, y + 0.5, [[r, 0], [rim, 0.06], [rim + 0.05, 0.2], [rim, 0.24], [rim, 0.24]])
    this.lathe(o.lattice ? 'white' : 'brick', o.lattice ? PAINT.white : o.brick, x, z, y + 0.72, [[rim, 0], [rim, tall], [rim - 0.16, tall], [rim - 0.16, 0]])
    if (o.lattice) this.ring(n, x, z, rim + 0.005, (px, pz, t) => this.box('brick', o.brick, px, y + 0.72 + tall * 0.5, pz, 0.17, tall * 0.42, 0.03, t))
    const m = Math.max(8, Math.round(rim * 6))
    return this.ring(m, x, z, rim - 0.08, (px, pz, t) => {
      this.box(o.lattice ? 'white' : 'brick', o.lattice ? PAINT.white : o.brick, px, y + 0.72 + tall + 0.14, pz, rim * 3.1 / m, 0.3, 0.17, t)
      this.box('white', PAINT.white, px, y + 0.72 + tall + 0.33, pz, rim * 3.3 / m, 0.09, 0.23, t)
    })
  }

  /** Cone roof with overhang and a finial. */
  cone(material: string, color: THREE.Color, x: number, z: number, y: number, r: number, h: number, tip = 1) {
    this.lathe(material, color, x, z, y, [[r * 0.9, -0.12], [r * 1.06, 0], [r * 0.93, h * 0.06], [r * 0.6, h * 0.36], [r * 0.27, h * 0.7], [0.035, h]], 30)
    this.lathe('white', PAINT.white, x, z, y - 0.2, [[r * 0.88, 0], [r * 1.02, 0.08], [r * 0.98, 0.18]])
    if (tip > 0) {
      this.drum('gold', PAINT.gold, x, z, y + h - 0.1, y + h + tip, 0.025, 0.012, 6)
      this.add('gold', new THREE.SphereGeometry(0.09, 10, 8), PAINT.gold, new THREE.Matrix4().makeTranslation(x, y + h + 0.05, z))
    }
    return this
  }

  /**
   * Straight walls along points given as x, z, seen from outside from left to
   * right: brick, white brackets, a parapet that leans out and battlements.
   */
  rampart(points: P[], y0: number, y1: number, brick: THREE.Color, thick = 0.5, brackets = true) {
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]], f = new Face(this, new THREE.Vector3(a[0], 0, a[1]), new THREE.Vector3(b[0], 0, b[1])), l = f.length, out = brackets ? 0.3 : 0.06
      f.panel('brick', brick, 0, l, y0, y1 - 0.9, -thick, 0)
      if (brackets) {
        f.row('white', PAINT.white, 0, l, Math.max(1, Math.round(l / 0.5)), 0.13, y1 - 1.75, y1 - 0.98, 0, 0.16)
        f.row('white', PAINT.white, 0, l, Math.max(1, Math.round(l / 0.5)), 0.13, y1 - 1.3, y1 - 0.98, 0.16, 0.3)
      }
      f.panel('white', PAINT.white, -out * 0.4, l + out * 0.4, y1 - 1, y1 - 0.86, -thick, out + 0.05)
      f.panel('brick', brick, -out * 0.4, l + out * 0.4, y1 - 0.86, y1 - 0.36, out - 0.24, out)
      const n = Math.max(1, Math.round(l / 1.05))
      f.row('brick', brick, 0, l, n, l / n * 0.56, y1 - 0.36, y1, out - 0.24, out)
      f.row('white', PAINT.white, 0, l, n, l / n * 0.62, y1, y1 + 0.09, out - 0.28, out + 0.04)
    }
    return this
  }
}

/** Smooth skin through rows of points. Its front turns towards `eye`, or away from it for a shell around that point. */
export function sheet(k: Mason, mat: string, color: THREE.Color, rows: THREE.Vector3[][], eye: THREE.Vector3, away = false) {
  const w = rows[0].length, all = rows.flat(), g = new THREE.BufferGeometry(), index: number[] = []
  let front = 0
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, b = a + 1, d = a + w, e = d + 1
    index.push(a, d, b, b, d, e)
    front += all[d].clone().sub(all[a]).cross(all[b].clone().sub(all[a])).dot(eye.clone().sub(all[a]))
  }
  if (front < 0 !== away) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]
  g.setAttribute('position', new THREE.Float32BufferAttribute(all.flatMap((p) => [p.x, p.y, p.z]), 3))
  g.setIndex(index)
  g.computeVertexNormals()
  k.add(mat, g, color)
}
/** n + 1 points along a curve. */
export const line = (n: number, f: (t: number) => THREE.Vector3) => Array.from({ length: n + 1 }, (_, i) => f(i / n))
