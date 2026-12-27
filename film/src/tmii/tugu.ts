import * as THREE from 'three'
import { lerp, random, smooth } from '../engine/shared'
import { Mason } from './build'
import type { Visitor } from './folk'
import type { Extra } from './forest'
import { buildJets, type Jet } from './jets'
import { LAMP_TONE, lamp } from './lamps'
import { WATER, at, waterSkin, type P2 } from './land'
import type { Surfaces } from './surfaces'

/**
 * Tugu Api Pancasila: five legs that grow together into one column with a
 * twisted flame on top, in a round pool. Its shape is measured in a photograph
 * of 5 May 2025, whose scale comes from the pool on the map. One leg points to
 * the main gate in the west. Lamps, planting beds and paths are estimates.
 *
 * Local frame: x to the east, z to the south, y above the rim of the pool.
 */
export const TUGU = { x: -579, north: 35, rim: 4.15, road: 3.2, pool: 22.1, lawn: 48 }
const POOL = -0.12, FIRST = THREE.MathUtils.degToRad(183), FIFTH = Math.PI * 2 / 5
/** Height of the water, for the view that it mirrors. */
export const TUGU_WATER = TUGU.rim + POOL

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const COPPER = c(0.42, 0.155, 0.068), CONCRETE = c(0.33, 0.315, 0.28), DARK = c(0.03, 0.026, 0.024), GOLD = c(0.6, 0.4, 0.13)

/** Height of the ground around the pool: the lawn rises towards the rim. */
export function tuguGround(x: number, north: number) {
  const r = Math.hypot(x - TUGU.x, north - TUGU.north)
  if (r > TUGU.lawn) return TUGU.road
  if (r < TUGU.pool + 0.3) return TUGU.rim - 1.4
  return lerp(TUGU.rim - 0.3, TUGU.road + 0.12, ((r - TUGU.pool) / (TUGU.lawn - TUGU.pool)) ** 0.8)
}

/** Smooth curve through measured points [height, value]. */
function through(points: P2[]) {
  return (t: number) => {
    let i = 0
    while (i < points.length - 2 && points[i + 1][0] < t) i++
    const [a, b] = [points[i], points[i + 1]], p = points[i - 1] ?? a, q = points[i + 2] ?? b, h = b[0] - a[0], u = Math.min(1, Math.max(0, (t - a[0]) / h)), m0 = (b[1] - p[1]) / (b[0] - p[0]) * h, m1 = (q[1] - a[1]) / (q[0] - a[0]) * h
    return (2 * u ** 3 - 3 * u * u + 1) * a[1] + (u ** 3 - 2 * u * u + u) * m0 + (3 * u * u - 2 * u ** 3) * b[1] + (u ** 3 - u * u) * m1
  }
}
const outer = through([[-0.8, 8.5], [-0.16, 7.55], [0.44, 6.5], [1.04, 5.55], [1.65, 4.86], [2.26, 4.32], [2.88, 3.88], [3.5, 3.48], [4.13, 3.1], [4.76, 2.75], [5.4, 2.42], [6.04, 2.13], [6.68, 1.87], [7.33, 1.65], [7.98, 1.47], [8.64, 1.32], [9.24, 1.22]])
const inner = through([[-0.8, 5.55], [-0.16, 5.09], [0.44, 4.47], [1.04, 3.92], [1.65, 3.43], [2.26, 2.94], [2.88, 2.46], [3.5, 2.05], [4.13, 1.75], [4.76, 1.5], [5.4, 1.27], [6.04, 0.98], [6.4, 0.69]])
const JOINTS = [9.42, 11.6, 13.66, 15.68, 17.7, 19.52, 21.48, 23.37, 25.27, 27.3, 29.19, 31.12, 33.08, 35.12, 37.12, 39.1, 40.95]
const reach = (y: number) => lerp(1.215, 0.826, (y - 9.42) / 29.7), rib = (y: number) => lerp(0.5, 0.4, smooth(8, 40, y)), SLIT = 0.065

/** Point given by its distance along leg number k, its offset across it, and its height. */
const on = (k: number, r: number, side: number, y: number) => { const a = FIRST - k * FIFTH; return V(Math.cos(a) * r - Math.sin(a) * side, y, -(Math.sin(a) * r + Math.cos(a) * side)) }

/** Four corners, counter-clockwise from outside. */
function quad(k: Mason, mat: string, color: THREE.Color, a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, e: THREE.Vector3) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, d, a, d, e].flatMap((p) => p.toArray()), 3))
  g.computeVertexNormals()
  k.add(mat, g, color)
}
/** The same, turned so that its visible side looks along `out`. */
function plate(k: Mason, mat: string, color: THREE.Color, a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, e: THREE.Vector3, out: THREE.Vector3) {
  if (d.clone().sub(a).cross(e.clone().sub(b)).dot(out) < 0) quad(k, mat, color, a, e, d, b)
  else quad(k, mat, color, a, b, d, e)
}

/** Outline of the column at one height: five ribs with a groove, and the plates between them a little deeper. */
function outline(y: number, shrink = 0) {
  const R = reach(y) - shrink, h = rib(y) - shrink * 0.4
  const points: THREE.Vector3[] = []
  // From one rib to the next, turning the same way as the angle grows.
  for (let k = 5; k > 0; k--) for (const [r, s] of [[R - 0.1, -h], [R, -h], [R, -SLIT], [R - 0.24, -SLIT], [R - 0.24, SLIT], [R, SLIT], [R, h], [R - 0.1, h]]) points.push(on(k, r, s, y))
  return points
}

function column(k: Mason) {
  const rnd = random(33), tone = (by = 0.14) => COPPER.clone().multiplyScalar(1 - by + rnd() * by * 2).lerp(c(0.4, 0.2, 0.12), rnd() * 0.25)
  for (let j = 0; j < JOINTS.length - 1; j++) {
    const gap = lerp(0.36, 0.05, smooth(9, 31, JOINTS[j])), y0 = JOINTS[j] + gap / 2, y1 = JOINTS[j + 1] - lerp(0.36, 0.05, smooth(9, 31, JOINTS[j + 1])) / 2
    const low = outline(y0), high = outline(y1), core0 = outline(JOINTS[j] - 0.4, 0.09), core1 = outline(JOINTS[j] + 0.4, 0.09), n = low.length
    let color = tone()
    for (let i = 0; i < n; i++) {
      const b = (i + 1) % n, groove = i % 8 >= 2 && i % 8 <= 4
      if (i % 8 === 1 || i % 8 === 7) color = tone()
      quad(k, groove ? 'dark' : 'copper', groove ? DARK : color, low[i], low[b], high[b], high[i])
      // Folded edge of each plate, seen from below and from above.
      const c0 = V(low[i].x * 0.93, y0, low[i].z * 0.93), c1 = V(low[b].x * 0.93, y0, low[b].z * 0.93), d0 = V(high[i].x * 0.93, y1, high[i].z * 0.93), d1 = V(high[b].x * 0.93, y1, high[b].z * 0.93)
      if (!groove) { quad(k, 'copper', color, c0, c1, low[b], low[i]); quad(k, 'copper', color, high[i], high[b], d1, d0) }
      quad(k, groove ? 'dark' : 'concrete', groove ? DARK : CONCRETE, core0[i], core0[b], core1[b], core1[i])
    }
  }
}

/** The five legs, clad in plates of about one metre with dark seams. */
function legs(k: Mason) {
  const rnd = random(51), T0 = -0.8, T1 = 9.24, N = 66, t = (i: number) => lerp(T0, T1, i / N)
  const run = [0]
  for (let i = 0; i < N; i++) run.push(run[i] + Math.hypot(outer(t(i + 1)) - outer(t(i)), t(i + 1) - t(i)))
  const seam = (a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3) => { const w = b.clone().sub(a).cross(out).normalize().multiplyScalar(0.008), o = out.clone().multiplyScalar(0.004); plate(k, 'dark', DARK, a.clone().sub(w).add(o), b.clone().sub(w).add(o), b.clone().add(w).add(o), a.clone().add(w).add(o), out) }
  for (let f = 0; f < 5; f++) {
    const along = on(f, 1, 0, 0), across = on(f, 0, 1, 0)
    const tones: Record<string, THREE.Color> = {}, tone = (id: string) => tones[id] ??= COPPER.clone().multiplyScalar(0.84 + rnd() * 0.32).lerp(c(0.36, 0.24, 0.2), rnd() * 0.35)
    for (let i = 0; i < N; i++) {
      const a = t(i), b = t(i + 1), R0 = outer(a), R1 = outer(b), r0 = a < 6.4 ? inner(a) : 0.69, r1 = b < 6.4 ? inner(b) : 0.69, h = rib(8), panel = Math.floor(run[i] / 1.12), small = Math.floor(run[i] / 0.62), slope = V(0, 0, 0).crossVectors(across, on(f, R1, 0, b).sub(on(f, R0, 0, a))).normalize()
      if (slope.dot(along) < 0) slope.negate()
      const under = slope.clone().negate()
      for (const s of [-1, 1]) {
        const side = across.clone().multiplyScalar(s), S = s * h
        plate(k, 'copper', tone(`s${s}${panel}`), on(f, r0, S, a), on(f, R0, S, a), on(f, R1, S, b), on(f, r1, S, b), side)
        plate(k, 'copper', tone(`o${s}${small}`), on(f, R0, s * SLIT, a), on(f, R0, S, a), on(f, R1, S, b), on(f, R1, s * SLIT, b), slope)
        plate(k, 'dark', DARK, on(f, R0, s * SLIT, a), on(f, R0 - 0.24, s * SLIT, a), on(f, R1 - 0.24, s * SLIT, b), on(f, R1, s * SLIT, b), side.clone().negate())
        if (i && Math.floor(run[i - 1] / 1.12) !== panel) seam(on(f, r0, S, a), on(f, R0, S, a), side)
        if (i && Math.floor(run[i - 1] / 0.62) !== small) seam(on(f, R0, s * SLIT, a), on(f, R0, S, a), slope)
      }
      plate(k, 'dark', DARK, on(f, R0 - 0.24, -SLIT, a), on(f, R0 - 0.24, SLIT, a), on(f, R1 - 0.24, SLIT, b), on(f, R1 - 0.24, -SLIT, b), slope)
      if (a < 6.4) {
        plate(k, 'copper', tone(`u${panel}`), on(f, r0, -h, a), on(f, r0, h, a), on(f, r1, h, b), on(f, r1, -h, b), under)
        if (i && Math.floor(run[i - 1] / 1.12) !== panel) seam(on(f, r0, -h, a), on(f, r0, h, a), under)
      }
      // Plates of the column fold inwards until they meet the sides of the legs.
      if (a > 6.7) {
        const deep = (y: number) => lerp(1.2, 0.86, smooth(0, 1, (T1 - y) / 2.5)), mid = (y: number) => { const q = FIRST - (f + 0.5) * FIFTH; return V(Math.cos(q) * deep(y), y, -Math.sin(q) * deep(y)) }, face = mid(a).setY(0)
        plate(k, 'copper', tone(`w1${panel}`), on(f, R0 - 0.1, -h, a), mid(a), mid(b), on(f, R1 - 0.1, -h, b), face)
        plate(k, 'copper', tone(`w2${panel}`), on(f + 1, R0 - 0.1, h, a), mid(a), mid(b), on(f + 1, R1 - 0.1, h, b), face)
      }
    }
  }
}

/** Twisted flame: five golden bands with strips of small dark mirrors between them, a collar with curled leaves, a lightning rod. */
function flame(k: Mason) {
  const profile = through([[41, 0.76], [41.25, 0.9], [41.7, 0.985], [42.2, 1], [42.8, 0.94], [43.5, 0.79], [44.2, 0.6], [45, 0.36], [45.8, 0.16], [46.3, 0.06], [46.55, 0.02]]), A = 100, T = 56
  const point = (i: number, j: number) => {
    const y = lerp(41, 46.55, (j / T) ** 0.9), a = i / A * Math.PI * 2, u = Math.cos(5 * (a + (y - 41) * 0.66)), r = profile(y) * (1 + 0.055 * Math.max(-0.35, Math.min(0.75, u * 1.6)))
    return V(Math.cos(a) * r, y, -Math.sin(a) * r)
  }
  const all = Array.from({ length: (A + 1) * (T + 1) }, (_, n) => point(n % (A + 1), Math.floor(n / (A + 1)))), shell = new THREE.BufferGeometry(), index: number[] = []
  for (let j = 0; j < T; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i; index.push(a, a + 1, a + A + 2, a, a + A + 2, a + A + 1) }
  shell.setAttribute('position', new THREE.Float32BufferAttribute(all.flatMap((p) => p.toArray()), 3))
  shell.setIndex(index)
  shell.computeVertexNormals()
  k.add('flame', shell, GOLD)
  k.lathe('bronze', c(0.09, 0.06, 0.03), 0, 0, 40.6, [[0.5, 0], [0.92, 0.05], [0.98, 0.2], [0.9, 0.34], [0.74, 0.42]], 40)
  for (let f = 0; f < 5; f++) for (const s of [-0.22, 0.22]) {
    const curve = new THREE.CatmullRomCurve3([on(f, 0.75, s, 40.95), on(f, 1.02, s * 1.2, 40.98), on(f, 1.2, s * 1.3, 40.8), on(f, 1.1, s * 1.2, 40.62), on(f, 1, s, 40.72)])
    k.add('bronze', new THREE.TubeGeometry(curve, 16, 0.075, 7), c(0.09, 0.06, 0.03))
  }
  k.rod('steel', c(0.2, 0.2, 0.2), V(0, 46.3, 0), V(0, 49.8, 0), 0.028, 7)
}

/** Flat strip along points in the local frame, laid on the lawn. */
function ribbon(k: Mason, mat: string, color: THREE.Color, points: P2[], width: number, up: (x: number, z: number) => number, closed = false) {
  const n = points.length, L: THREE.Vector3[] = [], R: THREE.Vector3[] = []
  points.forEach(([x, z], i) => {
    const a = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, w = width / 2
    const p: P2 = [x + dz / l * w, z - dx / l * w], q: P2 = [x - dz / l * w, z + dx / l * w]
    L.push(V(p[0], up(...p), p[1])); R.push(V(q[0], up(...q), q[1]))
  })
  for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n; plate(k, mat, color, L[i], R[i], R[j], L[j], V(0, 1, 0)) }
}

/** Light of the floodlights in the pool, which aim at the middle of the column. */
const FLOOD = /* glsl */ `{
  vec3 q = vWp - vec3(${TUGU.x.toFixed(1)}, ${TUGU.rim.toFixed(2)}, ${(-TUGU.north).toFixed(1)}); vec3 sum = vec3(0.);
  for(int i = 0; i < 5; i++){
    float a = ${FIRST.toFixed(4)} + 1.2566371 * (float(i) + .5); vec3 lamp = vec3(cos(a) * 10.5, .1, -sin(a) * 10.5), d = lamp - q; float l2 = dot(d, d);
    vec3 to = d / sqrt(l2), aim = normalize(vec3(-cos(a) * 10.5, 17., sin(a) * 10.5));
    sum += (pow(max(dot(wn, to), 0.), .8) + .1) / l2 * smoothstep(.72, .985, dot(-to, aim));
  }
  // The flame has lamps of its own on the collar.
  float up = q.y - 40.9; if(up > 0.) sum += vec3(.0105) * exp(-up * .34) * (.35 + .65 * max(0., .4 - wn.y));
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.04, .67, .39) * sum * uLamps * 92.; }`

export function buildTugu(s: Surfaces, people: Visitor[], extra: Extra[]) {
  const k = new Mason(), rnd = random(77), span = (a: number, b: number) => a + (b - a) * rnd(), up = (x: number, z: number) => tuguGround(TUGU.x + x, TUGU.north - z) - TUGU.rim
  column(k); legs(k); flame(k)
  // Pool with its rim, low white covers over the pumps, lamps under water level.
  k.lathe('granite', c(0.4, 0.38, 0.34), 0, 0, 0, [[TUGU.pool, -1], [TUGU.pool, 0], [TUGU.pool + 0.03, 0.03], [TUGU.pool + 0.58, 0.03], [TUGU.pool + 0.6, 0], [TUGU.pool + 0.6, -0.8]], 160)
  for (let f = 0; f < 5; f++) {
    const a = FIRST + (f + 0.5) * FIFTH, x = Math.cos(a) * 17, z = -Math.sin(a) * 17
    k.lathe('dome', c(0.62, 0.6, 0.56), x, z, POOL - 0.05, [[1.25, 0], [1.24, 0.1], [1.1, 0.32], [0.8, 0.48], [0.4, 0.56], [0, 0.58]].reverse() as P2[], 40)
    // A floodlight shows its glass to the monument, and only a glint to those around the pool.
    k.drum('dark', DARK, Math.cos(a) * 10.5, -Math.sin(a) * 10.5, POOL - 0.1, POOL + 0.16, 0.17, 0.2, 16).drum('lamp', c(1, 0.8, 0.5), Math.cos(a) * 10.5, -Math.sin(a) * 10.5, POOL + 0.1, POOL + 0.17, 0.15, 0.15, 16)
  }
  const water = new THREE.Mesh(new THREE.CircleGeometry(TUGU.pool + 0.02, 96).rotateX(-Math.PI / 2), waterSkin({
    uRough: { value: 0.05 }, uBody: { value: c(0.012, 0.02, 0.022) }, uWaves: WATER.uWaves, uGust: { value: V(0.8, 1.25, 1) },
  }))
  water.position.y = POOL

  // Lawn with pale paths, a kerb with a gutter, and the wide road around it.
  const circle = (r: number, n = 180): P2[] => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] }), PATH = c(0.37, 0.33, 0.27)
  ribbon(k, 'path', PATH, circle(46.6), 2.4, (x, z) => up(x, z) + 0.035, true)
  k.lathe('path', c(0.3, 0.28, 0.24), 0, 0, 0, [[TUGU.lawn - 0.25, TUGU.road - TUGU.rim + 0.17], [TUGU.lawn, TUGU.road - TUGU.rim + 0.17], [TUGU.lawn + 0.02, TUGU.road - TUGU.rim]], 180)
  ribbon(k, 'gutter', c(0.12, 0.115, 0.105), circle(TUGU.lawn + 0.3), 0.55, () => TUGU.road - TUGU.rim + 0.034, true)
  ribbon(k, 'asphalt', c(0.052, 0.052, 0.055), circle(64), 32.4, () => TUGU.road - TUGU.rim + 0.03, true)
  for (const [a0, a1, bend] of [[-0.55, -0.12, 0.35], [0.35, 0.85, -0.3], [1.7, 2.1, 0.3], [2.9, 3.25, -0.3], [4.1, 4.5, 0.35]]) ribbon(k, 'path', PATH, Array.from({ length: 41 }, (_, i): P2 => { const t = i / 40, r = lerp(23.2, 45.8, t), a = lerp(a0, a1, t) + bend * Math.sin(t * Math.PI) * 0.6; return [Math.cos(a) * r, Math.sin(a) * r] }), 1.7, (x, z) => up(x, z) + 0.03)
  // Beds of low plants: a pale hedge along the rim, darker ones outside it.
  const paths = (x: number, z: number) => [[-0.55, -0.12, 0.35], [0.35, 0.85, -0.3], [1.7, 2.1, 0.3], [2.9, 3.25, -0.3], [4.1, 4.5, 0.35]].some(([a0, a1, bend]) => { const r = Math.hypot(x, z), t = (r - 23.2) / 22.6, a = lerp(a0, a1, t) + bend * Math.sin(t * Math.PI) * 0.6, d = Math.atan2(z, x) - a; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * r < 1.3 })
  // Fine and dense on the side of the camera, coarser where only its far edge is seen.
  const bed = (type: number, r0: number, r1: number, each: number, low: number, high: number) => {
    for (let n = Math.PI * (r1 * r1 - r0 * r0) / each; n > 0; n--) { const a = rnd() * Math.PI * 2, r = Math.sqrt(lerp(r0 * r0, r1 * r1, rnd())), x = Math.cos(a) * r, z = Math.sin(a) * r; if (paths(x, z)) continue; const close = x > 12 && z > -24; for (let m = close ? 3 : 1; m > 0; m--) { const p = x + (close ? span(-0.35, 0.35) : 0), q = z + (close ? span(-0.35, 0.35) : 0); if (!paths(p, q)) extra.push({ type, x: TUGU.x + p, north: TUGU.north - q, base: TUGU.rim + up(p, q) - 0.03, height: span(low, high) * (close ? 0.58 : 1) }) } }
  }
  bed(12, 23.3, 25.4, 0.3, 0.3, 0.44); bed(11, 25.2, 33.5, 0.26, 0.2, 0.36); bed(11, 33, 43.6, 0.24, 0.2, 0.36); bed(12, 35, 41, 3.4, 0.22, 0.34)
  // Short black bollards with a light slit.
  for (let i = 0; i < 30; i++) for (const r of [44.9]) { const a = i / 30 * Math.PI * 2 + 0.05, x = Math.cos(a) * r, z = Math.sin(a) * r, y = up(x, z); if (paths(x, z)) continue; k.box('steel', DARK, x, y + 0.31, z, 0.07, 0.62, 0.24, -a).box('lamp', c(1, 0.78, 0.5), x + Math.cos(a) * 0.036, y + 0.5, z + Math.sin(a) * 0.036, 0.004, 0.07, 0.16, -a); lamp(TUGU.x + x + Math.cos(a) * 0.3, TUGU.north - z - Math.sin(a) * 0.3, TUGU.rim + y, 0.5, LAMP_TONE.warm, 0.5) }
  for (const [a0, a1, bend] of [[-0.55, -0.12, 0.35], [0.35, 0.85, -0.3], [1.7, 2.1, 0.3], [2.9, 3.25, -0.3], [4.1, 4.5, 0.35]]) for (let i = 0; i < 6; i++) {
    const t = (i + 0.35) / 6, r = lerp(23.2, 45.8, t), side = i % 2 ? 1 : -1, a = lerp(a0, a1, t) + bend * Math.sin(t * Math.PI) * 0.6 + side * 1.25 / r, x = Math.cos(a) * r, z = Math.sin(a) * r, y = up(x, z), toPath = a + side * -Math.PI / 2, dx = Math.cos(toPath), dz = Math.sin(toPath)
    k.box('steel', DARK, x, y + 0.31, z, 0.09, 0.62, 0.22, -toPath).box('lamp', c(1, 0.78, 0.5), x + dx * 0.047, y + 0.5, z + dz * 0.047, 0.004, 0.07, 0.15, -toPath)
    lamp(TUGU.x + x + dx * 0.4, TUGU.north - z - dz * 0.4, TUGU.rim + y, 0.5, LAMP_TONE.warm, 0.55)
  }
  // Street lamps along the outer side of the road.
  for (let i = 0; i < 16; i++) { const a = (i + 0.3) / 16 * Math.PI * 2, x = Math.cos(a) * 81.5, z = Math.sin(a) * 81.5; k.drum('steel', DARK, x, z, TUGU.road - TUGU.rim, 6.4, 0.075, 0.05, 10).drum('steel', DARK, x, z, 6.4, 6.52, 0.24, 0.1, 14); lamp(TUGU.x + x, TUGU.north - z, TUGU.road, 7.45, LAMP_TONE.neutral, 9, 0.22, 0.34) }
  // Flagpole to the west; the flag is taken down at sunset.
  k.drum('pole', c(0.55, 0.55, 0.55), -40, 1, TUGU.road - TUGU.rim, 17, 0.07, 0.045, 12).lathe('granite', c(0.4, 0.38, 0.34), -40, 1, TUGU.road - TUGU.rim, [[1.3, 0], [1.3, 0.25], [0.9, 0.25], [0.9, 0.5], [0, 0.5]], 32)

  const group = k.build({
    copper: s.plain(0.4, 0.62, { shine: '.9', color: 'diffuseColor.rgb *= (.86 + .22 * vnoise(vec2((vWp.x + vWp.z) * 34., vWp.y * 1.7))) * (.8 + .4 * fbm(vec2((vWp.x - vWp.z) * 1.4, vWp.y * .5)));', rough: 'roughnessFactor *= .8 + .5 * vnoise(vWp.xy * 2.3 + vWp.z);', glow: FLOOD }),
    concrete: s.plain(0.9, 0, { color: 'diffuseColor.rgb *= .75 + .45 * fbm(vWp.xy * 3. + vWp.z);', glow: FLOOD }), dark: s.plain(0.7, 0.2),
    flame: s.plain(0.3, 0.85, { shine: '1.', head: 'float band(){ return cos(5. * (atan(-vWp.z - ' + TUGU.north.toFixed(1) + ', vWp.x + ' + (-TUGU.x).toFixed(1) + ') + (vWp.y - ' + (TUGU.rim + 41).toFixed(2) + ') * .66)); }',
      color: `float bd = band(), mosaic = 1. - smoothstep(-.22, -.16, bd); vec2 mq = vec2(atan(-vWp.z - ${TUGU.north.toFixed(1)}, vWp.x + ${(-TUGU.x).toFixed(1)}) * 13., vWp.y * 13.); float tile = vnoise(floor(mq) * 3.7), joint = max(step(.86, fract(mq.x)), step(.86, fract(mq.y)));
        diffuseColor.rgb = mix(diffuseColor.rgb * (.8 + .4 * vnoise(vWp.xy * 5.)), vec3(.02) + vec3(.5, .47, .4) * pow(tile, 6.) * (1. - joint), mosaic); diffuseColor.rgb *= 1. - .7 * smoothstep(.05, .0, abs(bd + .19));`,
      glow: FLOOD }),
    bronze: s.plain(0.45, 0.7, { glow: FLOOD }), steel: s.plain(0.5, 0.4), pole: s.plain(0.35, 0.6), granite: s.material('granite', { macro: 0.3, bump: 0.5 }),
    dome: s.plain(0.6, 0, { color: 'vec2 dq = fract(vWp.xz * 4.2) - .5; diffuseColor.rgb *= mix(.08, 1., smoothstep(.18, .24, length(dq)));', glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(.62, .4, .27) * uLamps * .2;' }),
    lamp: s.plain(0.5, 0, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * 7. * uLamps;' }), path: s.material('concrete', { macro: 0.35, bump: 0.5 }), gutter: s.material('concrete', { macro: 0.6 }), asphalt: s.material('asphalt', { macro: 0.4 }),
  })
  // Ten jets of uneven strength stand in a ring between the legs and the rim.
  const jets: Jet[] = Array.from({ length: 10 }, (_, i) => { const a = FIRST + (i + 0.5) / 10 * Math.PI * 2, big = i % 2 === 0; return { pos: V(TUGU.x + Math.cos(a) * 13.4, TUGU_WATER, -TUGU.north - Math.sin(a) * 13.4), speed: big ? 13.8 : 10.8, low: 0.86, pulse: 0.23, phase: (i * 0.37) % 1, spread: 0.022, drops: 6000, size: 0.05, mist: 0.2 } })
  const spray = buildJets(jets, TUGU_WATER)
  group.add(water)
  group.position.copy(at(TUGU.x, TUGU.north, TUGU.rim))

  // Royal palms and dark trees behind the road, as in the photograph.
  const plant = (type: number, x: number, north: number, height: number) => extra.push({ type, x, north, base: TUGU.road, height })
  for (let i = 0; i < 15; i++) { const a = THREE.MathUtils.degToRad(lerp(118, 242, (i + span(-0.3, 0.3)) / 14)), r = span(84, 96); plant(4, TUGU.x + Math.cos(a) * r, TUGU.north + Math.sin(a) * r, span(10.5, 14.5)) }
  for (const [x, north, height] of [[-663, 92, 15], [-671, 101, 16.5], [-658, 104, 14], [-676, 88, 17], [-667, 112, 16], [-684, 100, 18], [-650, 86, 13.5], [-644, 95, 14], [-655, 77, 12.5], [-638, 101, 13.5], [-661, 83, 15], [-633, 109, 14]]) plant(height > 15.5 ? 2 : 1, x, north, height)
  for (let i = 0; i < 26; i++) { const a = THREE.MathUtils.degToRad(lerp(98, 262, (i + span(-0.4, 0.4)) / 25)), r = span(88, 112); plant(i % 5 === 4 ? 2 : i % 2, TUGU.x + Math.cos(a) * r, TUGU.north + Math.sin(a) * r, span(9, 13.5)) }

  const stand = (x: number, z: number, turn: number, more: Partial<Visitor> = {}) => people.push({ pos: at(TUGU.x + x, TUGU.north - z, TUGU.rim + up(x, z) + 0.04), turn, pose: 'stand', ...more })
  stand(17, 27.5, 2.6); stand(17.7, 27.2, 2.4); stand(-8, 32, 3); stand(-8.8, 32.2, 2.7); stand(-25, 26, 2.2); stand(21, -26, 0.4); stand(20.4, -26.8, 0.2); stand(-38, -26, 1); stand(-37.6, -26.9, 1.2)
  const both = new THREE.Group()
  both.add(group, spray.mesh)
  return { group: both, water, spray: spray.mesh }
}
