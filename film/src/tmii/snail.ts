import * as THREE from 'three'
import { clamp, lerp, random, smooth } from '../engine/shared'
import { Mason, PAINT, line, sheet } from './build'
import type { Visitor } from './folk'
import type { Extra } from './forest'
import { at, resample, type P2 } from './land'
import type { Surfaces } from './surfaces'

/** Middle of the dome on the map, and height of the floor of the entrance hall. The building faces west. */
export const SNAIL = { x: -438.5, north: -227.9, ground: 4.55, plaza: 3.2 }

/** Height of the ground around the theatre: the forecourt is sunk into it, with grass banks. */
export function snailGround(x: number, north: number) {
  const e = x - SNAIL.x, n = Math.abs(north - SNAIL.north), edge = 29 + Math.max(0, Math.min(-66 - e, 42)) * 0.48
  return lerp(SNAIL.ground, SNAIL.plaza, smooth(0, 1, Math.min((-61.2 - e) / 3.6, (edge + 3.4 - n) / 3.4)))
}

/** Metres from the middle of the dome: east, north, up. */
const V = (e: number, n: number, h: number) => new THREE.Vector3(e, h, -n)
const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const TAN = c(0.485, 0.332, 0.17), FACE = c(0.45, 0.293, 0.137), CREAM = c(0.5, 0.45, 0.35), HOLLOW = c(0.27, 0.29, 0.305), PANE = c(0.016, 0.018, 0.02), MULLION = c(0.06, 0.05, 0.042)

/**
 * The four arches of the shell, fitted to three photographs at once together
 * with the cameras that took them (13 October 2023, 17 February 2024 and an
 * older one). `foot` is where an arch meets the ground, `lean` how far its top
 * reaches forward, `round` 2 for an ellipse.
 */
interface Arch { foot: number; wide: number; high: number; lean: number; bend: number; round: number }
const HOOD: Arch = { foot: -14.43, wide: 20.96, high: 16.4, lean: 19.88, bend: 0.9, round: 1.96 }
const MOUTH: Arch = { foot: -29.43, wide: 15.9, high: 16.11, lean: 0.89, bend: 0.9, round: 2.6 }
const HORN: Arch = { foot: -46.8, wide: 14.47, high: 12.71, lean: 6.37, bend: 0.93, round: 1.82 }
const LIP: Arch = { foot: -46.62, wide: 13.45, high: 11.85, lean: 6.06, bend: 0.93, round: 1.82 }

/** Point on an arch: t runs from 0 at the north foot to 1 at the south foot. */
function arch(a: Arch, t: number) {
  const p = clamp(t, 0, 1) * Math.PI, x = Math.cos(p), y = Math.max(0, Math.sin(p)), q = 2 / a.round, h = a.high * y ** q
  return V(a.foot - a.lean * (h / a.high) ** a.bend, a.wide * Math.sign(x) * Math.abs(x) ** q, h)
}
/** Arch-shaped line across the hall at one depth. */
const span = (e: (n: number) => number, wide: number, high: number, t: number, round = 2) => { const p = t * Math.PI, x = Math.cos(p), q = 2 / round, n = wide * Math.sign(x) * Math.abs(x) ** q; return V(e(n), n, high * Math.max(0, Math.sin(p)) ** q) }

/** Distance from an axis at height `axis` to an ellipsoid, in direction `a` across the building. */
function reach(e: number, a: number, axis: number, m: number, z: number, re: number, rn: number, rh: number) {
  const k = 1 - ((e - m) / re) ** 2, y = Math.cos(a), h = Math.sin(a), A = (y / rn) ** 2 + (h / rh) ** 2, B = (axis - z) * h / (rh * rh), C = ((axis - z) / rh) ** 2 - k, D = B * B - A * C
  return k > 0 && D > 0 ? (-B + Math.sqrt(D)) / A : 0
}
const melt = (a: number, b: number, k: number) => Math.max(a, b) + Math.max(k - Math.abs(a - b), 0) ** 2 / (4 * k)

/** Panes between two lines, each set a hair differently, with bars between them. */
function curtain(k: Mason, top: (t: number) => THREE.Vector3, low: (t: number) => THREE.Vector3, n: number, rows: number, from: number, to: number, seed: number, bar = 0.055) {
  const rnd = random(seed), p = (i: number, j: number) => { const t = lerp(from, to, i / n); return top(t).lerp(low(t), j / rows) }
  for (let i = 0; i < n; i++) {
    const cut = Array.from({ length: rows + 1 }, (_, j) => j === 0 || j === rows ? j : j + (rnd() - 0.5) * 0.5)
    for (let j = 0; j < rows; j++) {
      const q = [p(i, cut[j]), p(i + 1, cut[j]), p(i + 1, cut[j + 1]), p(i, cut[j + 1])], m = new THREE.Vector3().crossVectors(q[1].clone().sub(q[0]), q[3].clone().sub(q[0])).normalize().add(V((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.03)).normalize()
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute([q[0], q[1], q[2], q[0], q[2], q[3]].flatMap((v) => [v.x, v.y, v.z]), 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 6 }, () => [m.x, m.y, m.z]).flat(), 3))
      k.add('glass', g, PANE.clone().multiplyScalar(0.7 + rnd() * 0.8))
      if (j) k.rod('bar', MULLION, q[0], q[1], bar * 0.6, 4)
    }
  }
  for (let i = 0; i <= n; i++) k.rod('bar', MULLION, p(i, 0), p(i, rows), bar, 4)
}

/** Curved beam with a rectangular section that hangs from a line. */
function fin(k: Mason, mat: string, color: THREE.Color, path: THREE.Vector3[], hang: (u: number) => THREE.Vector3, half: THREE.Vector3) {
  const low = path.map((p, i) => p.clone().add(hang(i / (path.length - 1))))
  const mid = path[path.length >> 1]
  for (const s of [-1, 1]) sheet(k, mat, color, [path.map((p) => p.clone().addScaledVector(half, s)), low.map((p) => p.clone().addScaledVector(half, s))], mid.clone().addScaledVector(half, s * 50))
  sheet(k, mat, color, [low.map((p) => p.clone().sub(half)), low.map((p) => p.clone().add(half))], mid.clone().addScaledVector(hang(0.5), 20))
}

/** Keong Emas, the theatre in the shape of a golden snail, with its forecourt. */
export function buildSnail(s: Surfaces, people: Visitor[], extra: Extra[]) {
  const k = new Mason(), N = 120, sink = V(0, 0, -0.6), rnd = random(84)
  /** Feet of every skin go a little into the ground. */
  const foot = (row: THREE.Vector3[]) => [row[0].clone().add(sink), ...row, row[row.length - 1].clone().add(sink)]

  // Dome and hood in one skin: a ball of 23 m that melts into the long shell in front, and a third shell behind.
  const axis = (e: number) => 3.82 * smooth(-32, -4, e), angle = (p: THREE.Vector3) => { const v = Math.atan2(p.y - axis(p.x), -p.z); return v < -Math.PI / 2 ? v + Math.PI * 2 : v }, a0 = angle(arch(HOOD, 0)), a1 = angle(arch(HOOD, 1)), M = 72
  const skin = Array.from({ length: M + 1 }, (_, j) => line(N, (t) => {
    const rim = arch(HOOD, t), s0 = j / M, e = lerp(rim.x, 23.4, Math.sin(s0 * Math.PI / 2) ** 1.05), from = angle(rim), to = lerp(-0.26, Math.PI + 0.26, (from - a0) / (a1 - a0)), a = lerp(from, to, smooth(0, 0.5, s0))
    const size = (x: number, b: number) => { const h = axis(x), front = melt(reach(x, b, h, 0.26, 3.82, 22.37, 23.32, 22.55), reach(x, b, h, -18.93, -2.76, 30.16, 21.29, 22.29), 1.8); return melt(front, reach(x, b, h, 7.5, 1.5, 17.2, 21.9, 20.6), 0.12) }
    const r = Math.max(0.05, size(e, a) + (Math.hypot(rim.z, rim.y - axis(rim.x)) - size(rim.x, from)) * (1 - s0) ** 10)
    return V(e, r * Math.cos(a), axis(e) + r * Math.sin(a))
  }).map((p, i, all) => i && i < N ? p : V(p.x, -all[i ? N - 1 : 1].z, Math.min(p.y, -0.7))))
  sheet(k, 'shell', TAN, skin, V(0, 0, 3), true)
  k.drum('bar', PAINT.steel, 0, 0, 26.2, 32.4, 0.05, 0.03, 6)

  // Broad face of the hood: a band of one metre over the top that widens into a wall on both sides.
  const inward = (a: Arch, t: number, d: number) => { const p = arch(a, t), m = V(p.x, 0, a.high * 0.35), v = m.sub(p); return p.add(v.setX(0).normalize().multiplyScalar(d)) }
  const mouth = (t: number) => { const u = Math.min(t, 1 - t), w = smooth(0.325, 0.255, u), b = inward(HOOD, t, 1.05); b.x += 0.35; return b.lerp(arch(MOUTH, t), w) }
  const wall = Array.from({ length: 11 }, (_, j) => foot(line(N, (t) => {
    const q = j / 10, u = Math.min(t, 1 - t), swell = 1.5 * smooth(0.3, 0, u) * 4 * q * (1 - q), side = t < 0.5 ? 1 : -1
    return arch(HOOD, t).lerp(mouth(t), q).add(V(-0.32 * swell, 0.95 * swell * side, 0))
  })))
  sheet(k, 'shell', FACE, wall, V(-120, 0, 8))

  // Under the hood: a pale ceiling with ribs down to a wall of dark glass, which stands on the back of the front shell.
  const high = (t: number) => { const u = Math.min(t, 1 - t), m = mouth(t), g = span((n) => -28 + 3.6 * (n / 13) ** 2, 19.87 * 0.8, 14.53, t); g.y = 14.53 * Math.sqrt(Math.max(0, 1 - (g.z / 19.87) ** 2)); return m.clone().add(V(0.45, 0, -0.12)).lerp(g, smooth(0.12, 0.34, u)) }
  const vault = (e: number, t: number) => { const u = clamp((-26 - e) / 27.2), p = span(() => e, lerp(15.4, 14.6, u), 10.1 + 2.6 * (0.35 * u + 0.65 * u ** 3), t, 1.8); return p }
  const low = (t: number) => vault(-31.4 + 2.6 * Math.sin(t * Math.PI) ** 3, t)
  sheet(k, 'cream', CREAM, Array.from({ length: 9 }, (_, j) => line(N, (t) => { const q = j / 8; return mouth(t).lerp(high(t), q).add(V(0, 0, 0.5 * 4 * q * (1 - q) * smooth(0.15, 0.35, Math.min(t, 1 - t)))) })), V(-33, 0, 0))
  curtain(k, high, low, 46, 5, 0.03, 0.97, 5)
  for (let i = 0; i < 13; i++) {
    const t = lerp(0.235, 0.765, i / 12), a = mouth(t), b = high(t), side = V(0, 0.15 * Math.sin(t * Math.PI), 0.15 * Math.abs(Math.cos(t * Math.PI))), path = Array.from({ length: 13 }, (_, j) => { const q = j / 12; return a.clone().lerp(b, q).add(V(0.1, 0, 0.5 * 4 * q * (1 - q) - 0.02)) }), down = V(0, 0, 0).sub(V(0, path[6].z * -1, path[6].y).setX(0).normalize())
    fin(k, 'cream', CREAM.clone().multiplyScalar(0.92), path, (u) => down.clone().multiplyScalar(0.22 + 0.62 * Math.sin(Math.PI * clamp(u * 0.86 + 0.1))), side)
  }

  // Front shell: a vault whose western end flares into the horn.
  sheet(k, 'shell', TAN, Array.from({ length: 29 }, (_, j) => foot(line(N, (t) => {
    const q = j / 28, rim = arch(HORN, t), e = lerp(-26, rim.x, q), p = vault(e, t), w = smooth(0.35, 1, q) ** 1.6
    return p.lerp(rim, w).setX(e)
  }))), V(-38, 0, 2), true)
  // Two round-cornered windows with raised frames in each flank of the vault.
  for (const side of [1, -1]) for (const [e, high] of [[-35.8, 3.5], [-42.4, 3.95]]) {
    // The outline is drawn from the inside towards the horn, so `side` mirrors it.
    const shape = (w: number, h: number, r: number) => { const o = new THREE.Shape(), x = (v: number) => -side * v; o.moveTo(x(-w / 2), -0.5); o.lineTo(x(w / 2), -0.5); o.lineTo(x(w / 2 - 0.2), h - r); o.quadraticCurveTo(x(w / 2 - 0.24), h, x(w / 2 - 0.24 - r), h); o.lineTo(x(-w / 2 + 0.66 + r), h); o.quadraticCurveTo(x(-w / 2 + 0.62), h, x(-w / 2 + 0.5), h - r * 1.3); o.closePath(); return o }
    const lean = new THREE.Matrix4().makeRotationY(side > 0 ? Math.PI : 0).multiply(new THREE.Matrix4().makeRotationX(-0.29)).setPosition(V(e, side * 15.5, 0)), hole = shape(3.1, high - 0.42, 0.55), rim = shape(4, high, 0.85)
    rim.holes.push(new THREE.Path(hole.getPoints(8)))
    k.add('shell', new THREE.ExtrudeGeometry(rim, { depth: 0.8, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 3, curveSegments: 10 }), FACE, lean)
    k.add('dim', new THREE.ShapeGeometry(hole, 10).translate(0, 0, 0.22), PANE, lean)
    // Glass fills the upper half; below it the opening shows a pale wall inside.
    k.add('cream', new THREE.BoxGeometry(0.75, 2.1, 0.05).translate(side * 1, 0.7, 0.27), CREAM, lean)
    for (const y of [1.7, 2.3, 2.9]) if (y < high - 0.5) k.add('bar', new THREE.BoxGeometry(2.7, 0.06, 0.09).translate(-side * 0.12, y, 0.3), MULLION, lean)
    for (const x of [-0.85, -0.25, 0.35, 0.95]) k.add('bar', new THREE.BoxGeometry(0.05, high - 2.2, 0.09).translate(-side * x, 1.7 + (high - 2.2) / 2, 0.3), MULLION, lean)
  }
  sheet(k, 'shell', FACE, [0, 1].map((q) => foot(line(N, (t) => arch(HORN, t).lerp(arch(LIP, t), q)))), V(-120, 0, 5))

  // Inside the horn: a smooth grey hollow, then glass that slopes down to the canopy.
  const deep = (t: number) => span((n) => -46.8 + 0.9 * (n / 13) ** 2, 12.94, 9.78, t), bend = (t: number) => span((n) => -49.4 + 1.6 * (n / 12) ** 2, 12.5, 6.35, t), ledge = (n: number) => -55.9 + 9.8 * Math.abs(n / 15.1) ** 2.2, edge = (t: number) => { const n = 13.2 * Math.cos(t * Math.PI); return V(ledge(n) + 0.5, n, 4) }
  sheet(k, 'hollow', HOLLOW, Array.from({ length: 13 }, (_, j) => foot(line(N, (t) => { const q = j / 12, g = deep(t); return arch(LIP, t).lerp(g, q).add(V(0, 0, 0)).add(g.clone().setX(0).normalize().multiplyScalar(0.75 * 4 * q * (1 - q))) }))), V(-52, 0, 2))
  curtain(k, (t) => { const p = deep(t); p.y = Math.max(p.y, 4); return p }, (t) => { const p = bend(t); p.y = Math.max(p.y, 4); return p }, 34, 2, 0.09, 0.91, 7, 0.05)
  curtain(k, (t) => { const p = bend(t); p.y = Math.max(p.y, 4); return p }, edge, 34, 3, 0.09, 0.91, 8, 0.05)

  // Canopy: a thin golden crescent.
  const rim = Array.from({ length: 61 }, (_, i) => lerp(-13.75, 13.75, i / 60)), plan = new THREE.Shape(rim.map((n) => new THREE.Vector2(ledge(n), n)))
  plan.lineTo(-46.6, 13.2); plan.lineTo(-46.6, -13.2); plan.closePath()
  k.add('shell', new THREE.ExtrudeGeometry(plan, { depth: 0.26, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.1, bevelSegments: 3 }).rotateX(-Math.PI / 2), FACE, new THREE.Matrix4().makeTranslation(0, 3.62, 0))
  k.add('wood', new THREE.ShapeGeometry(plan).rotateX(Math.PI / 2).scale(1, 1, -1), c(0.2, 0.11, 0.055), new THREE.Matrix4().makeTranslation(0, 3.5, 0))

  // Entrance hall: fins along both sides, warm lamps above them, dark doors at the back.
  const F = 0.48
  for (let i = 0; i < 3; i++) k.box('floor', c(0.13, 0.105, 0.09), -39.3 - i * 0.18, F * (3 - i) / 3 - 0.3, 0, 23 + i * 0.36, 0.6, 27.2)
  for (const side of [1, -1]) for (let i = 0; i < 6; i++) {
    const e = -47.6 + i * 2.7, at_ = (h: number) => V(e, side * 13.4 * (1 - (h / 12) ** 1.9) ** 0.55, h), path = Array.from({ length: 9 }, (_, j) => at_(j * 0.44))
    fin(k, 'cream', c(0.46, 0.44, 0.41), path, (u) => V(0, -side * lerp(0.55, 1.5, u), 0), V(0.16, 0, 0))
    k.box('lamp', c(1, 0.36, 0.07), e + 1.35, 3.4, -side * 10.7, 0.3, 0.05, 1.1)
  }
  k.box('brick', c(0.17, 0.05, 0.035), -34.6, 1.75, 0, 0.4, 3.6, 27)
  for (let i = -4; i <= 4; i++) { k.box('wood', c(0.12, 0.05, 0.022), -35, F + 1.1, i * 2.1, 0.12, 2.2, 1.9); k.box('dim', PANE, -35.1, F + 1.12, i * 2.1, 0.04, 1.8, 1.5) }
  for (const n of [-7.6, 7.6]) k.box('mural', c(0.3, 0.24, 0.13), -35.1, 3.02, -n, 0.06, 0.86, 8.6)
  for (const n of [-8, -2.7, 2.7, 8]) k.drum('wood', c(0.22, 0.1, 0.045), -41, n, 0, 3.6, 0.42, 0.42, 20)
  for (const n of [-9.7, 9.7]) k.box('lamp', c(1, 0.24, 0.05), -35.3, 1.75, n, 0.1, 0.5, 1.1)
  for (const n of [-1.1, 1.2, 3.4, -4.6]) k.add('lamp', new THREE.SphereGeometry(0.09, 8, 6), c(1, 0.85, 0.6), new THREE.Matrix4().makeTranslation(-38, 3.2, n))
  for (let i = 0; i < 26; i++) for (const n of [-1, 1]) if (i > 1) k.rod('steel', PAINT.steel, V(-45.4, n * (2.2 + i * 0.36), F), V(-45.4, n * (2.2 + i * 0.36), F + 0.95), 0.02, 5)
  for (const n of [-1, 1]) k.rod('steel', PAINT.steel, V(-45.4, n * 2.9, F + 0.95), V(-45.4, n * 11.3, F + 0.95), 0.03, 6)

  // Forecourt: steps with small lights, orange walls beside them, a long wall of black granite, lamps on the slopes.
  const drop = SNAIL.plaza - SNAIL.ground, W = 9.3
  k.box('step', c(0.2, 0.185, 0.17), -60.5, -0.32, 0, 1.9, 0.8, W * 2)
  for (let i = 0; i < 9; i++) {
    const e = -61 - i * 0.4, y = drop * (i + 1) / 9.5
    k.box('step', c(0.2, 0.185, 0.17), e - 0.6, y - 0.4, 0, 1.6, 0.8, W * 2)
    if (i % 2) for (const n of [-3.3, 3.3]) k.box('lamp', c(1, 0.86, 0.62), e - 1.41, y - 0.08, n + (i % 4 - 2) * 0.12, 0.03, 0.05, 0.55)
  }
  for (const n of [-W - 0.4, W + 0.4]) for (let i = 0; i < 3; i++) k.box('orange', c(0.36, 0.085, 0.032), -61.4 - i * 1.25, drop * (i + 0.35) / 3 - 0.3, n, 1.25, 1.7, 0.8)
  // A low brick wall with a grey top holds the lawn along the outer side of the drive.
  const drive: P2[] = [[-514, -275], [-506, -268], [-501, -262], [-497, -255], [-495, -247], [-495, -228], [-495, -214], [-496, -206], [-499, -197], [-503, -189], [-514, -182]]
  const edge_ = resample(drive, 0.8).map(([x, y], i, all): P2 => { const [a, b] = all[Math.max(0, i - 1)], [p, q] = all[Math.min(all.length - 1, i + 1)], l = Math.hypot(p - a, q - b); return [x - (q - b) / l * 3.75 - SNAIL.x, y + (p - a) / l * 3.75 - SNAIL.north] })
  edge_.forEach(([e, n], i) => {
    if (!i || Math.abs(n) < W + 1.4 || Math.abs(n) > 28) return
    const [a, b] = edge_[i - 1], turn = Math.atan2(n - b, e - a), l = Math.hypot(e - a, n - b) + 0.03
    k.box('orange', c(0.21, 0.07, 0.042), (e + a) / 2, 0.05, -(n + b) / 2, l, 0.8, 0.3, turn).box('coping', c(0.3, 0.3, 0.285), (e + a) / 2, 0.49, -(n + b) / 2, l, 0.09, 0.46, turn)
  })
  k.box('black', c(0.014, 0.015, 0.017), -68.7, drop + 0.3, 0, 1, 0.62, 62)
  for (let i = -8; i <= 8; i++) k.box('lamp', c(1, 0.92, 0.75), -69.22, drop + 0.36, i * 3.6, 0.02, 0.05, 0.16)
  for (const n of [-24, -17, -12.6, 12.6, 17, 24]) { k.drum('bar', PAINT.dark, -64, n, drop - 0.2, drop + 1.5, 0.07, 0.07, 8); k.add('globe', new THREE.SphereGeometry(0.17, 16, 12), c(1, 0.95, 0.85), new THREE.Matrix4().makeTranslation(-64, drop + 1.66, n)) }
  for (const n of [-23.5, 23.5]) { k.drum('bar', PAINT.steel, -58, n, -1, 9.4, 0.09, 0.055, 8); for (const d of [-0.35, 0.35]) k.box('bar', PAINT.dark, -58.1, 9.4, n + d, 0.25, 0.36, 0.5) }
  // The paving ends at a kerb just before the banks rise.
  const border = [[-71.6, 30], [-108, 47.5], [-150, 47.5]], plaza = new THREE.Shape([...border, ...border.map(([e, n]) => [e, -n]).reverse()].map(([x, y]) => new THREE.Vector2(x, y)))
  for (const side of [1, -1]) for (const i of [0, 1]) {
    const [[e0, n0], [e1, n1]] = [border[i], border[i + 1]]
    k.box('coping', c(0.3, 0.29, 0.27), (e0 + e1) / 2, drop + 0.02, -side * (n0 + n1) / 2, Math.hypot(e1 - e0, n1 - n0) + 0.1, 0.44, 0.17, Math.atan2(side * (n1 - n0), e1 - e0))
  }
  k.add('plaza', new THREE.ShapeGeometry(plaza).rotateX(-Math.PI / 2), c(0.355, 0.318, 0.272), new THREE.Matrix4().makeTranslation(0, drop + 0.08, 0))
  k.box('step', c(0.2, 0.185, 0.17), -66.6, drop - 0.33, 0, 4.4, 0.8, W * 2)

  // Beds with creeping plants, in steps like the paving around them.
  const g = SNAIL.plaza, bed = (e0: number, e1: number, n0: number, n1: number, tall: number, each: number) => {
    k.box('soil', c(0.06, 0.036, 0.02), (e0 + e1) / 2, drop + 0.08, -(n0 + n1) / 2, e1 - e0, 0.06, n1 - n0)
    for (let e = e0; e < e1; e += each) for (let n = n0; n < n1; n += each) extra.push({ type: 11, x: SNAIL.x + e + rnd() * each, north: SNAIL.north + n + rnd() * each, base: g + 0.08, height: tall * (0.75 + rnd() * 0.5) })
  }
  bed(-78.6, -76.8, -8, 8, 0.17, 0.29); bed(-80, -78.6, -5.4, 5.4, 0.17, 0.29)
  bed(-91.6, -88.6, -4.6, 4.6, 0.17, 0.27); bed(-108, -91.6, -12, 12, 0.17, 0.27)
  // The same beds again further along the plaza.
  bed(-94, -90, 25, 34, 0.17, 0.29); bed(-90, -87.4, 27, 32, 0.17, 0.29); bed(-94, -90, -34, -25, 0.17, 0.29); bed(-90, -87.4, -32, -27, 0.17, 0.29)
  for (let n = -31; n < 31; n += 0.42) for (const e of [-70.2, -70.8]) extra.push({ type: 12, x: SNAIL.x + e + (rnd() - 0.5) * 0.4, north: SNAIL.north + n, base: g, height: lerp(0.45, 0.72, rnd()) })
  // Two old fig trees, clipped flat, on the slopes beside the steps.
  for (const n of [-16.8, 16.8]) extra.push({ type: 10, x: SNAIL.x - 62.6, north: SNAIL.north + n, base: SNAIL.plaza + 0.5, height: 5.1 })

  const where = (e: number, n: number, up = drop) => at(SNAIL.x + e, SNAIL.north + n, SNAIL.ground + up + 0.08), west = Math.PI / 2
  for (const [e, n, turn, up] of [[-72.6, 3.2, west, drop], [-73.4, 2.5, 1.2, drop], [-74, -6.8, -1.2, drop], [-83, 9.6, 1.9, drop], [-83.5, 10.4, 1.7, drop], [-59.4, -5.4, -1.4, 0], [-58.9, -6.2, 1.3, 0], [-49.6, 4.6, 0.4, F], [-48.2, 7.4, -0.6, F], [-47.6, 6.9, 0.9, F]]) people.push({ pos: where(e, n, up), turn, pose: 'stand' })
  for (const [n, speed, from] of [[-7.4, 1.1, 3], [6.6, -1.05, 9], [13.6, 1.2, 16], [14.4, 1.2, 15.6]]) people.push({ pos: where(-74, n), turn: 0, pose: 'walk', speed, from, path: [where(-73, n), where(-86, n * 1.3), where(-86, n * 1.3 + 24)] })
  for (const [n, from] of [[1.6, 2], [2.3, 2.4]]) people.push({ pos: where(-50, n, 0), turn: 0, pose: 'walk', speed: 0.9, from, path: [where(-50, n, F), where(-37, n * 2, F)] })

  const both = THREE.DoubleSide, glow = (power: number) => ({ glow: `totalEmissiveRadiance += diffuseColor.rgb * ${power.toFixed(2)};` })
  // Small tiles in level courses, lighter and darker by the batch, washed by forty rainy seasons.
  const tiles = `
    float row_ = vWp.y / .115, soft = clamp(fwidth(row_) * 1.6, 0., 1.), course = mix(smoothstep(0., .16, min(fract(row_), 1. - fract(row_))), .88, soft);
    float turn_ = atan(vWp.z - 227.9, vWp.x + 438.5) * 23., batch = vnoise(vec2(turn_ * .35, vWp.y * 2.6)), big = fbm(vec2(turn_ * .11, vWp.y * .16) + 3.), run = vnoise(vec2(turn_ * 1.5, vWp.y * .1)) * vnoise(vec2(turn_ * .37 + 5., vWp.y * .05));
    diffuseColor.rgb *= mix(.82, 1., course) * (.9 + .2 * batch) * (.8 + .4 * big) * (1. - .3 * smoothstep(.28, .7, run) * smoothstep(1., -.1, wn.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * vec3(.9, .82, .72), .22 * smoothstep(.45, .75, big * .6 + run * .7));`
  const group = k.build({
    shell: s.plain(0.55, 0, { color: tiles, shine: '.7' }, { side: both }),
    cream: s.plain(0.75, 0, { shine: '.4', color: 'diffuseColor.rgb *= .82 + .3 * fbm(vWp.xz * .5 + vWp.y);' }, { side: both }),
    hollow: s.plain(0.62, 0, { shine: '.5', color: 'diffuseColor.rgb *= .84 + .26 * fbm(vWp.xz * .3 + vWp.y * .2);' }, { side: both }),
    // What the panes mirror is the dark hollow around them, not the open sky.
    glass: s.plain(0.1, 0, { shine: '.24' }, { side: both }), dim: s.plain(0.12, 0, { shine: '.3' }, { side: both }), bar: s.plain(0.55, 0.2), steel: s.plain(0.3, 0.9, { shine: '1.' }),
    wood: s.material('darkwood', { size: 1.6, side: both }), floor: s.material('granite', { size: 1.2, rough: 0.35, shine: 1 }), brick: s.material('brick', {}), step: s.material('granite', { size: 1.6, macro: 0.5, rough: 0.8 }),
    orange: s.material('brick', { size: 1.1, macro: 0.3 }), coping: s.material('concrete', { macro: 0.5, stain: 0.4 }), black: s.plain(0.14, 0, { shine: '.4' }), soil: s.material('litter', {}),
    plaza: s.material('granite', { size: 2.4, macro: 0.35, rough: 0.72, shine: 0.6, patch: { color: `
      // Grey and rose slabs of 80 cm in stepped fields.
      vec2 cell = floor(vec2(vWp.x + 438.5, vWp.z - 227.9) / .8); float ring_ = max(abs(cell.y) - 9., 0.) + abs(mod(cell.x, 22.) - 11.) * 1.4;
      diffuseColor.rgb *= mix(vec3(.98, 1., 1.), vec3(1.1, .92, .8), step(mod(ring_, 16.), 7.)) * (.95 + .1 * hash1(cell)) * (.82 + .32 * fbm(vWp.xz * .16));` } }),
    mural: s.plain(0.8, 0, { color: 'vec2 m = vWp.zy * vec2(.9, 2.2); diffuseColor.rgb = mix(mix(vec3(.02, .028, .012), vec3(.15, .1, .042), fbm(m)), vec3(.13, .045, .016), smoothstep(.5, .75, fbm(m * 1.7 + 4.)));', ...glow(0.12) }),
    lamp: s.plain(0.8, 0, glow(0.22)), globe: s.plain(0.4, 0, glow(0.42)),
  })
  for (const m of group.children) if (m instanceof THREE.Mesh && ['lamp', 'globe', 'mural', 'plaza'].includes(m.name)) m.castShadow = false
  group.position.copy(at(SNAIL.x, SNAIL.north, SNAIL.ground))
  return group
}
