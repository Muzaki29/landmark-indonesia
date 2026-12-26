import * as THREE from 'three'
import type { LampMap } from './city'
import { roundNormals } from './kit'
import { extend } from './shared'
import { SIZE, type Kind } from './traffic'

/** Surface codes the vehicle shader understands. */
const P = { Paint: 0, Glass: 1, Dark: 2, Head: 3, Tail: 4, Metal: 5, White: 6, Sign: 7, Second: 8, Skin: 9, Cloth: 10, Helmet: 11 } as const

type V3 = [number, number, number]

/** Builds a small solid from cross-sections, boxes and tubes. Forward is +z, up is +y. */
class Body {
  private pos: number[] = []
  private part: number[] = []

  tri(a: V3, b: V3, c: V3, part: number) {
    this.pos.push(...a, ...b, ...c)
    this.part.push(part, part, part)
  }

  quad(a: V3, b: V3, c: V3, d: V3, part: number) {
    this.tri(a, b, c, part)
    this.tri(a, c, d, part)
  }

  /** Join rings of equal size, first ring at the front; ends are closed. */
  hull(rings: V3[][], part: number) {
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i], n = a.length
      for (let k = 0; k < n; k++) this.quad(a[k], b[k], b[(k + 1) % n], a[(k + 1) % n], part)
    }
    const f = rings[0], r = rings[rings.length - 1]
    for (let k = 2; k < f.length; k++) { this.tri(f[0], f[k - 1], f[k], part); this.tri(r[0], r[k], r[k - 1], part) }
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, part: number) {
    const ring = (q: number): V3[] => [[x - w / 2, y - h / 2, q], [x + w / 2, y - h / 2, q], [x + w / 2, y + h / 2, q], [x - w / 2, y + h / 2, q]]
    this.hull([ring(z + d / 2), ring(z - d / 2)], part)
  }

  mirror(draw: (s: number) => void) { draw(1); draw(-1) }

  geometry(g: THREE.BufferGeometry, part: number, m?: THREE.Matrix4) {
    const n = (g.index ? g.toNonIndexed() : g.clone())
    if (m) n.applyMatrix4(m)
    this.pos.push(...Array.from(n.attributes.position.array))
    for (let i = 0; i < n.attributes.position.count; i++) this.part.push(part)
  }

  tube(a: V3, b: V3, r: number, part: number, r2 = r, sides = 6) {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), l = d.length()
    this.geometry(new THREE.CylinderGeometry(r2, r, l, sides), part, new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)))
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, part: number, w = 10, h = 7) {
    this.geometry(new THREE.SphereGeometry(1, w, h), part, new THREE.Matrix4().makeScale(rx, ry, rz).setPosition(x, y, z))
  }

  wheel(x: number, z: number, r: number, w: number) {
    const turn = new THREE.Matrix4().makeRotationZ(Math.PI / 2)
    this.geometry(new THREE.CylinderGeometry(r, r, w, 14), P.Dark, turn.clone().setPosition(x, r, z))
    this.geometry(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.03, 10), P.Metal, turn.clone().setPosition(x, r, z))
  }

  build(smooth = false) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1))
    g.computeVertexNormals()
    if (smooth) roundNormals(g)
    return g
  }
}

/** Six-point section of a car body, listed counter-clockwise seen from the front. */
const ring = (z: number, wb: number, yb: number, wm: number, ym: number, wt: number, yt: number): V3[] => [[-wb, yb, z], [wb, yb, z], [wm, ym, z], [wt, yt, z], [-wt, yt, z], [-wm, ym, z]]

function mpv(low: number) {
  const b = new Body(), h = (y: number) => y < 1 ? y : 1 + (y - 1) * low
  b.hull([ring(2.13, 0.6, 0.34, 0.74, 0.52, 0.66, 0.72), ring(2, 0.72, 0.27, 0.83, 0.54, 0.76, 0.86), ring(1.15, 0.76, 0.25, 0.86, 0.6, 0.79, 1), ring(-1.6, 0.76, 0.25, 0.86, 0.62, 0.8, 1.02), ring(-2, 0.74, 0.29, 0.83, 0.62, 0.77, 1.02), ring(-2.12, 0.66, 0.36, 0.76, 0.6, 0.7, 0.9)], P.Paint)
  b.hull([ring(1.16, 0.76, 0.96, 0.76, 0.97, 0.75, 0.98), ring(0.36, 0.77, 0.96, 0.72, h(1.32), 0.6, h(1.6)), ring(-0.6, 0.77, 0.96, 0.72, h(1.34), 0.61, h(1.67)), ring(-1.66, 0.77, 0.96, 0.71, h(1.34), 0.59, h(1.62)), ring(-2.04, 0.74, 0.96, 0.7, h(1.1), 0.64, h(1.16))], P.Paint)
  const side = (y: number) => (y < h(1.32) ? 0.775 - (y - 0.98) * 0.13 / (h(1.32) - 0.98) * 0.42 : 0.72 - (y - h(1.32)) * 0.4) + 0.016
  const a = 1.05, c = h(1.5)
  b.mirror((s) => {
    for (const [z0, z1, t0, t1] of [[0.86, -0.12, 0.42, -0.12], [-0.2, -1, -0.2, -1], [-1.08, -1.78, -1.08, -1.62]]) {
      const q: V3[] = [[s * side(a), a, z0], [s * side(a), a, z1], [s * side(c), c, t1], [s * side(c), c, t0]]
      if (s > 0) b.quad(q[0], q[1], q[2], q[3], P.Glass); else b.quad(q[3], q[2], q[1], q[0], P.Glass)
    }
    b.wheel(s * 0.76, 1.3, 0.32, 0.2)
    b.wheel(s * 0.76, -1.36, 0.32, 0.2)
    b.box(s * 0.58, 0.74, 2.03, 0.3, 0.13, 0.1, P.Head)
    b.box(s * 0.72, 0.92, -2.04, 0.13, 0.32, 0.1, P.Tail)
    b.box(s * 0.94, 1.06, 0.78, 0.16, 0.13, 0.1, P.Paint)
  })
  b.quad([-0.68, 1, 1.17], [0.68, 1, 1.17], [0.56, h(1.55), 0.44], [-0.56, h(1.55), 0.44], P.Glass)
  b.quad([0.62, 1.08, -2.07], [-0.62, 1.08, -2.07], [-0.55, h(1.5), -1.83], [0.55, h(1.5), -1.83], P.Glass)
  b.box(0, 0.56, 2.11, 0.86, 0.2, 0.06, P.Dark)
  b.box(0, 0.5, 2.16, 0.42, 0.11, 0.02, P.White)
  b.box(0, 0.68, -2.14, 0.42, 0.11, 0.02, P.White)
  b.box(0, 0.3, 0, 1.45, 0.14, 3.6, P.Dark)
  return b.build(true)
}

/** The small public van with an open side door that fills the streets around PGC. */
function angkot() {
  const b = new Body()
  b.hull([ring(1.92, 0.68, 0.34, 0.76, 0.6, 0.74, 0.98), ring(1.8, 0.74, 0.28, 0.79, 0.6, 0.78, 1.05), ring(1.3, 0.75, 0.27, 0.8, 0.9, 0.7, 1.84), ring(-1.75, 0.75, 0.27, 0.8, 0.9, 0.7, 1.88), ring(-1.9, 0.72, 0.32, 0.77, 0.9, 0.66, 1.76)], P.Paint)
  b.quad([-0.68, 1.06, 1.83], [0.68, 1.06, 1.83], [0.62, 1.66, 1.45], [-0.62, 1.66, 1.45], P.Glass)
  b.quad([0.62, 1.12, -1.92], [-0.62, 1.12, -1.92], [-0.58, 1.62, -1.9], [0.58, 1.62, -1.9], P.Glass)
  b.mirror((s) => {
    const strip = (z0: number, z1: number, y0: number, y1: number, part: number, o = 0.012) => {
      const x = (y: number) => s * ((y < 0.9 ? 0.795 : 0.8 - (y - 0.9) * 0.105) + o)
      const q: V3[] = [[x(y0), y0, z0], [x(y0), y0, z1], [x(y1), y1, z1], [x(y1), y1, z0]]
      if (s > 0) b.quad(q[0], q[1], q[2], q[3], part); else b.quad(q[3], q[2], q[1], q[0], part)
    }
    strip(1.42, 0.86, 1.08, 1.6, P.Glass)
    if (s < 0) strip(-0.72, -1.66, 1.1, 1.6, P.Glass); else strip(-0.72, -1.66, 1.1, 1.6, P.Glass)
    // Passengers climb in from the kerb, which is on the left: +x when driving towards +z.
    if (s > 0) strip(0.72, -0.6, 0.42, 1.68, P.Dark, 0.02); else strip(0.72, -0.6, 1.1, 1.6, P.Glass)
    strip(1.7, -1.85, 0.72, 0.82, P.Second, 0.016)
    b.wheel(s * 0.7, 1.22, 0.29, 0.17)
    b.wheel(s * 0.7, -1.24, 0.29, 0.17)
    b.box(s * 0.52, 0.78, 1.9, 0.22, 0.2, 0.06, P.Head)
    b.box(s * 0.68, 0.94, -1.9, 0.11, 0.26, 0.06, P.Tail)
  })
  b.box(0, 0.5, 1.95, 0.4, 0.1, 0.02, P.White)
  b.box(0, 0.52, -1.93, 0.4, 0.1, 0.02, P.White)
  b.box(0, 1.98, 1.1, 0.62, 0.17, 0.09, P.Sign)
  return b.build(true)
}

function bus(length: number, route: boolean) {
  const b = new Body(), f = length / 2, w = 1.25
  const r = (z: number, k: number, y0: number, y1: number): V3[] => [[-w * k, y0, z], [w * k, y0, z], [w, 1.2, z], [w * 0.985, 2.9, z], [w * 0.86 * k, y1, z], [-w * 0.86 * k, y1, z], [-w * 0.985, 2.9, z], [-w, 1.2, z]]
  b.hull([r(f, 0.93, 0.42, 3.0), r(f - 0.25, 1, 0.34, 3.18), r(-f + 0.2, 1, 0.34, 3.18), r(-f, 0.95, 0.42, 3.05)], P.Paint)
  b.quad([-1.12, 1.05, f + 0.02], [1.12, 1.05, f + 0.02], [1.08, 2.62, f + 0.02], [-1.08, 2.62, f + 0.02], P.Glass)
  b.quad([1, 1.5, -f - 0.02], [-1, 1.5, -f - 0.02], [-0.98, 2.5, -f - 0.02], [0.98, 2.5, -f - 0.02], P.Glass)
  b.box(0, 2.82, f + 0.02, 1.7, 0.26, 0.05, P.Sign)
  b.box(0, 0.72, f + 0.02, 0.5, 0.13, 0.04, P.White)
  b.box(0, 0.8, -f - 0.02, 0.5, 0.13, 0.04, P.White)
  b.mirror((s) => {
    const strip = (z0: number, z1: number, y0: number, y1: number, part: number, o: number) => {
      const x = s * (w + o), q: V3[] = [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]]
      if (s > 0) b.quad(q[0], q[1], q[2], q[3], part); else b.quad(q[3], q[2], q[1], q[0], part)
    }
    strip(f - 0.5, -f + 0.5, 0.42, 1.02, P.Second, 0.012)
    const n = Math.round((length - 1.4) / 1.5)
    for (let i = 0; i < n; i++) { const z = f - 0.75 - i * 1.5; strip(z, z - 1.36, 1.35, 2.62, P.Glass, 0.016) }
    if (route) for (const z of [f - 3.4, -1.2, -f + 3]) strip(z, z - 1.5, 0.55, 2.7, P.Glass, 0.03)
    b.wheel(s * 1.1, f - 2.4, 0.48, 0.32)
    b.wheel(s * 1.1, -f + 2.9, 0.48, 0.32)
    b.box(s * 0.92, 0.76, f + 0.01, 0.34, 0.2, 0.06, P.Head)
    b.box(s * 1.04, 1.1, -f - 0.01, 0.2, 0.46, 0.06, P.Tail)
    b.box(s * 1.42, 2.35, f - 0.05, 0.12, 0.5, 0.2, P.Dark)
  })
  b.box(0, 3.3, 0.6, 1.7, 0.28, 2.6, P.White)
  b.box(0, 3.27, -2.6, 1.5, 0.22, 1.8, P.White)
  return b.build()
}

function truck() {
  const b = new Body()
  const r = (z: number, w: number, y0: number, y1: number): V3[] => [[-w, y0, z], [w, y0, z], [w, y1, z], [-w, y1, z]]
  b.hull([r(3.15, 0.92, 0.5, 1.2), r(3.05, 1, 0.45, 1.4), r(2.72, 0.96, 0.45, 2.25), r(1.55, 0.96, 0.45, 2.3)], P.Paint)
  b.quad([-0.86, 1.38, 3.07], [0.86, 1.38, 3.07], [0.82, 2.1, 2.8], [-0.82, 2.1, 2.8], P.Glass)
  b.box(0, 1.95, -0.85, 2.1, 2.2, 4.6, P.White)
  b.box(0, 0.66, -0.7, 1.5, 0.26, 5, P.Dark)
  b.mirror((s) => {
    b.box(s * 0.97, 1.75, 2.2, 0.04, 0.55, 0.7, P.Glass)
    b.wheel(s * 0.86, 2.3, 0.42, 0.26); b.wheel(s * 0.86, -1.9, 0.42, 0.42)
    b.box(s * 0.7, 0.86, 3.14, 0.3, 0.18, 0.08, P.Head); b.box(s * 0.9, 0.9, -3.17, 0.2, 0.18, 0.06, P.Tail)
  })
  b.box(0, 0.66, 3.16, 0.42, 0.12, 0.02, P.White)
  return b.build()
}

/** Scooter and rider. `coat` adds the plastic rain cape everyone pulls out from under the seat. */
export function moto(coat: boolean) {
  const b = new Body()
  for (const z of [0.62, -0.6]) {
    b.geometry(new THREE.TorusGeometry(0.235, 0.055, 6, 14), P.Dark, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0.29, z))
    b.geometry(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 10), P.Metal, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.29, z))
  }
  const r = (z: number, w: number, y0: number, y1: number): V3[] => [[-w, y0, z], [w, y0, z], [w * 0.8, y1, z], [-w * 0.8, y1, z]]
  b.hull([r(0.5, 0.1, 0.5, 0.98), r(0.36, 0.2, 0.34, 0.94), r(0.24, 0.17, 0.3, 0.6)], P.Paint)
  b.hull([r(0.26, 0.16, 0.26, 0.36), r(-0.1, 0.15, 0.26, 0.37), r(-0.18, 0.14, 0.3, 0.72), r(-0.62, 0.15, 0.44, 0.78), r(-0.92, 0.07, 0.62, 0.76)], P.Paint)
  b.hull([r(-0.1, 0.12, 0.72, 0.8), r(-0.42, 0.14, 0.76, 0.84), r(-0.84, 0.1, 0.77, 0.83)], P.Dark)
  b.tube([0, 0.95, 0.42], [0, 0.3, 0.62], 0.035, P.Metal)
  b.tube([-0.3, 1.02, 0.3], [0.3, 1.02, 0.3], 0.022, P.Dark)
  b.box(0, 0.86, 0.5, 0.17, 0.13, 0.08, P.Head)
  b.box(0, 0.7, -0.93, 0.16, 0.09, 0.05, P.Tail)
  b.box(0, 0.52, -0.95, 0.24, 0.1, 0.02, P.White)
  b.mirror((s) => {
    b.tube([s * 0.3, 1.02, 0.32], [s * 0.34, 1.2, 0.3], 0.01, P.Dark); b.ball(s * 0.36, 1.24, 0.3, 0.055, 0.04, 0.02, P.Dark, 6, 4)
    // Rider: legs, arms
    b.tube([s * 0.1, 0.86, -0.3], [s * 0.2, 0.78, 0.08], 0.085, P.Cloth, 0.07)
    b.tube([s * 0.2, 0.78, 0.08], [s * 0.15, 0.4, 0.1], 0.066, P.Cloth, 0.05)
    b.box(s * 0.15, 0.37, 0.15, 0.09, 0.08, 0.25, P.Dark)
    b.tube([s * 0.21, 1.33, -0.2], [s * 0.31, 1.12, -0.02], 0.056, P.Second, 0.05)
    b.tube([s * 0.31, 1.12, -0.02], [s * 0.27, 1.05, 0.26], 0.048, P.Second, 0.038)
    b.ball(s * 0.27, 1.05, 0.29, 0.045, 0.04, 0.05, P.Skin, 6, 4)
  })
  const t = (y: number, w: number, d: number, z: number): V3[] => [[-w, y, z + d], [w, y, z + d], [w * 1.1, y, z], [w, y, z - d], [-w, y, z - d], [-w * 1.1, y, z]]
  b.hull([t(1.45, 0.11, 0.07, -0.2), t(1.38, 0.2, 0.1, -0.21), t(1.1, 0.17, 0.12, -0.26), t(0.82, 0.17, 0.14, -0.3)], P.Second)
  b.tube([0, 1.42, -0.2], [0, 1.52, -0.18], 0.05, P.Skin)
  b.ball(0, 1.62, -0.17, 0.135, 0.145, 0.155, P.Helmet, 12, 9)
  b.ball(0, 1.6, -0.075, 0.105, 0.075, 0.075, P.Glass, 8, 6)
  if (coat) {
    const c = (y: number, w: number, f0: number, f1: number): V3[] => [[-w * 0.7, y, f0], [w * 0.7, y, f0], [w, y, (f0 + f1) / 2], [w * 0.7, y, f1], [-w * 0.7, y, f1], [-w, y, (f0 + f1) / 2]]
    b.hull([c(1.5, 0.13, -0.1, -0.3), c(1.38, 0.27, 0, -0.36), c(1.05, 0.4, 0.3, -0.5), c(0.66, 0.44, 0.34, -0.72)], P.Second)
  }
  return b.build(true)
}

const HEAD = 'attribute float aPart; attribute vec4 aCar; varying float vPart; varying vec4 vCar; varying vec3 vLocal;'
const COLOR = /* glsl */ `
  vec3 tint = diffuseColor.rgb; float part = floor(vPart + .5); float seed = vCar.x;
  vec3 second = vCar.z > .5 ? tint : hsv(vec3(fract(seed * 7.31), .18 + .6 * fract(seed * 3.7), .12 + .6 * fract(seed * 5.1)));
  vec3 skin = mix(vec3(.46,.27,.16), vec3(.27,.14,.08), fract(seed * 11.7)), cloth = mix(vec3(.025,.03,.045), vec3(.10,.085,.07), fract(seed * 17.3));
  bool ojol = vCar.w > 1.5 && vCar.w < 2.5; if(vCar.w > 2.5) second = vec3(.80,.81,.80); if(ojol) second = vec3(.012,.24,.06);
  vec3 helmet = ojol ? vec3(.012,.22,.055) : hsv(vec3(fract(seed * 23.7), .75 * step(.5, fract(seed * 31.)), .03 + .6 * fract(seed * 13.9)));
  diffuseColor.rgb = part < .5 ? tint : part < 1.5 ? vec3(.016,.02,.024) : part < 2.5 ? vec3(.018) : part < 3.5 ? vec3(.8) : part < 4.5 ? vec3(.42,.012,.01) : part < 5.5 ? vec3(.42) : part < 6.5 ? vec3(.72) : part < 7.5 ? vec3(.02) : part < 8.5 ? second : part < 9.5 ? skin : part < 10.5 ? cloth : helmet;
  diffuseColor.rgb *= 1. - .3 * smoothstep(.75, .2, vLocal.y) * step(part, .5);`

/** Anything that can say where its vehicles are at a given time. */
export interface Motion {
  readonly vehicles: readonly { kind: Kind; tint: number }[]
  sample(time: number, show: (i: number, x: number, y: number, z: number, yaw: number, brake: number, speed: number) => void): void
}

/** Vehicles that stand still, such as riders waiting for the rain to stop. */
export const parked = (spots: { kind: Kind; tint: number; x: number; z: number; yaw: number }[]): Motion => ({
  vehicles: spots, sample: (_, show) => spots.forEach((s, i) => show(i, s.x, 0, s.z, s.yaw, 0, 0)),
})

/** Every vehicle in a scene, drawn from one stored traffic run. */
export class Fleet {
  readonly group = new THREE.Group()
  private meshes = new Map<string, { mesh: THREE.InstancedMesh; car: THREE.InstancedBufferAttribute; ids: number[] }>()
  private beam = new THREE.Matrix4()
  private lights: { m: THREE.Matrix4; c: THREE.Color }[] = []

  constructor(private traffic: Motion, rain: boolean, last = '') {
    const material = extend(new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.05, envMapIntensity: 1.1 }), {
      vertexHead: HEAD, vertex: 'vPart = aPart; vCar = aCar; vLocal = position;',
      head: 'varying float vPart; varying vec4 vCar; varying vec3 vLocal; vec3 hsv(vec3 c){ vec3 p = abs(fract(c.xxx + vec3(1., .6667, .3333)) * 6. - 3.); return c.z * mix(vec3(1.), clamp(p - 1., 0., 1.), c.y); }',
      color: COLOR, last,
      rough: 'roughnessFactor = part < .5 ? .3 : part < 1.5 ? .06 : part < 5.5 && part > 4.5 ? .3 : .8;',
      glow: `float dusk = clamp(uLamp + uRain * .6, 0., 1.);
        if(part > 2.5 && part < 3.5) totalEmissiveRadiance += vec3(1., .93, .8) * dusk * 16.;
        if(part > 3.5 && part < 4.5) totalEmissiveRadiance += vec3(1., .03, .015) * (dusk * 2.2 + vCar.y * 5.);
        if(part > 6.5 && part < 7.5){ float led = step(.45, vnoise(vec2(vLocal.x * 13. + seed * 40., floor(vLocal.y * 22.)))); totalEmissiveRadiance += vec3(1., .5, .08) * led * 2.2; }
        if(part > .5 && part < 1.5 && vLocal.y > 1.3) totalEmissiveRadiance += vec3(.9, .95, 1.) * step(1.5, vCar.w) * step(2.5, vCar.w) * uLamp * .55;`,
    })
    const shapes: Record<string, () => THREE.BufferGeometry> = { mpv: () => mpv(1), car: () => mpv(0.78), angkot, bus: () => bus(11.5, false), busway: () => bus(12, true), truck, moto: () => moto(false), coat: () => moto(true) }
    const groups = new Map<string, number[]>()
    traffic.vehicles.forEach((v, i) => {
      const k = v.kind === 'moto' && rain && v.tint > 0.32 ? 'coat' : v.kind
      groups.set(k, [...(groups.get(k) ?? []), i])
    })
    for (const [k, ids] of groups) {
      const g = shapes[k](), mesh = new THREE.InstancedMesh(g, material, ids.length), data = new Float32Array(ids.length * 4)
      ids.forEach((id, n) => {
        const { tint } = traffic.vehicles[id], [c, own, mode] = colour(k as Kind | 'coat', tint)
        mesh.setColorAt(n, c)
        data.set([tint, 0, own, mode], n * 4)
      })
      const car = new THREE.InstancedBufferAttribute(data, 4)
      car.setUsage(THREE.DynamicDrawUsage)
      g.setAttribute('aCar', car)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      this.meshes.set(k, { mesh, car, ids })
    }
    this.lights = Array.from({ length: 2 }, () => ({ m: new THREE.Matrix4(), c: new THREE.Color() }))
  }

  /** Move everything to `time` and, at night, throw head and tail light onto the street map. */
  update(time: number, lamps: LampMap | null) {
    const n = this.traffic.vehicles.length, at = new Float32Array(n * 6), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3()
    this.traffic.sample(time, (i, x, y, z, yaw, brake) => at.set([x, y, z, yaw, brake, 0], i * 6))
    for (const { mesh, car, ids } of this.meshes.values()) {
      ids.forEach((id, k) => {
        const o = id * 6, moto = this.traffic.vehicles[id].kind === 'moto'
        e.set(0, at[o + 3], moto ? Math.sin(time * 2.1 + id) * 0.03 : 0)
        mesh.setMatrixAt(k, m.compose(p.set(at[o], at[o + 1] + 0.12, at[o + 2]), q.setFromEuler(e), one))
        car.setY(k, at[o + 4])
        if (lamps && Math.hypot(at[o], at[o + 2]) < 420) {
          const f = moto ? 1 : 2, len = moto ? 1 : 2.1, dx = Math.sin(at[o + 3]), dz = Math.cos(at[o + 3])
          this.throwLight(lamps, at[o] + dx * (len + 5.5), at[o + 2] + dz * (len + 5.5), at[o + 3], 2 + f, 8, 0.9 + f * 0.55, 0.85 + f * 0.5, 0.7 + f * 0.4)
          this.throwLight(lamps, at[o] - dx * (len + 1.2), at[o + 2] - dz * (len + 1.2), at[o + 3], 1.6 + f * 0.5, 3, 0.9 + at[o + 4] * 1.6, 0.03, 0.02)
        }
      })
      mesh.instanceMatrix.needsUpdate = true
      car.needsUpdate = true
    }
  }

  /** Kind of the vehicle a point is inside of, or null. */
  touches(time: number, p: THREE.Vector3) {
    let hit: string | null = null
    this.traffic.sample(time, (i, x, y, z, yaw) => {
      const kind = this.traffic.vehicles[i].kind, dx = p.x - x, dz = p.z - z, along = dx * Math.sin(yaw) + dz * Math.cos(yaw), across = dx * Math.cos(yaw) - dz * Math.sin(yaw)
      const wide = kind === 'moto' ? 0.6 : kind === 'bus' || kind === 'busway' || kind === 'truck' ? 1.5 : 1.1, high = kind === 'moto' ? 1.9 : wide > 1.2 ? 3.5 : 2.1
      if (p.y < y + high && Math.abs(along) < SIZE[kind].length / 2 + 0.4 && Math.abs(across) < wide) hit = kind
    })
    return hit
  }

  private throwLight(lamps: LampMap, x: number, z: number, yaw: number, w: number, l: number, r: number, g: number, b: number) {
    const s = this.lights[0], c = Math.cos(yaw), n = Math.sin(yaw)
    this.beam.set(c * w * 2, 0, n * l * 2, x, 0, 1, 0, 0, -n * w * 2, 0, c * l * 2, z, 0, 0, 0, 1)
    s.c.setRGB(r, g, b)
    lamps.add(this.beam, s.c)
  }

  dispose() {
    for (const { mesh } of this.meshes.values()) { mesh.geometry.dispose(); mesh.dispose() }
  }
}

/** Paint colour, whether the second colour equals the paint, and a livery code. */
function colour(k: Kind | 'coat', t: number): [THREE.Color, number, number] {
  const c = new THREE.Color(), pick = (list: string[]) => c.set(list[Math.floor(t * 997) % list.length])
  if (k === 'angkot') return [pick(['#4a9fd0', '#4a9fd0', '#59acd8', '#b8232a']), 0, 3]
  if (k === 'busway') return [pick(['#1c4f9c', '#1c4f9c', '#d9dde0', '#c8571f']), 0, 3]
  if (k === 'bus') return [pick(['#d5d8d6', '#2d7a4a', '#c5452a']), 0, 1]
  if (k === 'truck') return [pick(['#d8b02a', '#c9cdce', '#2b5fa8']), 0, 0]
  if (k === 'moto' || k === 'coat') {
    // One rider in four wears the green jacket of a ride-hailing driver.
    if (t * 61 % 1 < 0.27 && k === 'moto') return [c.set('#15161a'), 0, 2]
    return [pick(['#101114', '#8f1512', '#c9cbcc', '#143a7a', '#22252a', '#6b6e70']), 0, 0]
  }
  return [pick(['#d9dbdb', '#d9dbdb', '#0e0f11', '#0e0f11', '#6d7173', '#a9adaf', '#6e1512', '#1d2f4d', '#574a3c']), 0, 0]
}
