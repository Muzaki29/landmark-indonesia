import * as THREE from 'three'
import { ROAD, ROAD_COLOR, concrete } from '../../film/src/engine/roads'
import { extend } from '../../film/src/engine/shared'
import type { Pack } from './data'

export interface Road { cls: number; lanes: number; oneway: boolean; width: number; x: Float32Array; y: Float32Array; z: Float32Array; edge: Uint8Array }

/** Main streets with heights, from the packed stream. */
export function readMajor(pack: Pack): Road[] {
  const s = pack.shorts('major'), unit = pack.info.unit, out: Road[] = []
  for (let i = 0; i < s.length;) {
    const [cls, lanes, oneway, width, n] = s.subarray(i, i + 5)
    const r: Road = { cls, lanes, oneway: !!oneway, width: width / 10, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), edge: new Uint8Array(n) }
    i += 5
    for (let k = 0; k < n; k++, i += 4) { r.x[k] = s[i] * unit; r.z[k] = s[i + 1] * unit; r.y[k] = s[i + 2] / 10; r.edge[k] = s[i + 3] }
    out.push(r)
  }
  return out
}

/** Small streets, paths and crossings; all of them lie on the ground. */
export function readMinor(pack: Pack): Road[] {
  const s = pack.shorts('minor'), unit = pack.info.unit, out: Road[] = []
  for (let i = 0; i < s.length;) {
    const [cls, width, crossing, n] = s.subarray(i, i + 4)
    const r: Road = { cls: crossing ? ROAD.Zebra : cls, lanes: 1, oneway: true, width: crossing ? 3.8 : width / 10, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), edge: new Uint8Array(n).fill(3) }
    i += 4
    for (let k = 0; k < n; k++, i += 2) { r.x[k] = s[i] * unit; r.z[k] = s[i + 1] * unit }
    out.push(r)
  }
  return out
}

class Ribbon {
  pos: number[] = []
  road: number[] = []
  info: number[] = []
  idx: number[] = []

  vertex(x: number, y: number, z: number, u: number, v: number, half: number, end: number, cls: number, lanes: number, edge: number, oneway: number) {
    this.pos.push(x, y, z)
    this.road.push(u, v, half, end)
    this.info.push(cls, lanes, edge, oneway)
    return this.pos.length / 3 - 1
  }

  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(this.road), 4))
    g.setAttribute('aInfo', new THREE.BufferAttribute(new Uint8Array(this.info), 4))
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1))
    this.pos = this.road = this.info = this.idx = []
    g.computeBoundingSphere()
    const m = new THREE.Mesh(g, material)
    m.receiveShadow = true
    return m
  }
}

/** Strips along a road. Parts on a flyover go to `high`, which hides what is behind it; the rest lies flat and is painted in order. */
function strip(flat: Ribbon, high: Ribbon | null, r: Road, cls: number, half: number, grow = 0) {
  const n = r.x.length
  let total = 0
  for (let i = 1; i < n; i++) total += Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1])
  let run = 0, last: Ribbon | null = null, prev = -1
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
    let dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a]
    const l = Math.hypot(dx, dz) || 1
    dx /= l; dz /= l
    if (i) run += Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1])
    const push = i === 0 ? -grow : i === n - 1 ? grow : 0, x = r.x[i] + dx * push, z = r.z[i] + dz * push, end = Math.min(run, total - run)
    const up = r.y[i] > 0.4 || (i + 1 < n && r.y[i + 1] > 0.4) || (i > 0 && r.y[i - 1] > 0.4), m = up && high ? high : flat
    // A strip that changes from street to flyover starts again, with its first pair repeated.
    const put = (to: Ribbon) => {
      const v = to.vertex(x + dz * half, r.y[i] + 0.06, z - dx * half, half, run, half, end, cls, r.lanes, r.edge[i] & 1, r.oneway ? 1 : 0)
      to.vertex(x - dz * half, r.y[i] + 0.06, z + dx * half, -half, run, half, end, cls, r.lanes, r.edge[i] >> 1, r.oneway ? 1 : 0)
      return v
    }
    if (last && last !== m) { const v = put(last); last.idx.push(prev, prev + 1, v, v, prev + 1, v + 1); prev = -1 }
    const v = put(m)
    if (last === m && prev >= 0) m.idx.push(prev, prev + 1, v, v, prev + 1, v + 1)
    last = m
    prev = v
  }
}

function disc(m: Ribbon, x: number, y: number, z: number, r: number, cls: number) {
  const c = m.vertex(x, y + 0.05, z, 0, 0, r, 0, cls, 0, 0, 1)
  for (let i = 0; i <= 12; i++) {
    const a = i / 12 * Math.PI * 2, v = m.vertex(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, 0, 0, r, 0, cls, 0, 0, 1)
    if (i) m.idx.push(c, v, v - 1)
  }
}

/** Side walls and underside of a flyover, with a pier every 30 metres. */
function deck(solid: { pos: number[]; nor: number[]; idx: number[] }, piers: THREE.Matrix4[], r: Road, depth: number, wall: number) {
  const n = r.x.length, half = r.width / 2 + 0.3
  let prev = -1, since = 12
  for (let i = 0; i < n; i++) {
    if (r.y[i] < 0.5) { prev = -1; continue }
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(r.x[b] - r.x[a], r.z[b] - r.z[a]) || 1
    const nx = (r.z[b] - r.z[a]) / l, nz = -(r.x[b] - r.x[a]) / l, top = r.y[i] + wall, low = r.y[i] < 3 ? 0 : r.y[i] - depth, at = solid.pos.length / 3
    for (const s of [1, -1]) {
      const x = r.x[i] + nx * half * s, z = r.z[i] + nz * half * s
      solid.pos.push(x, low, z, x, top, z)
      solid.nor.push(nx * s, 0, nz * s, nx * s, 0, nz * s)
    }
    for (const s of [1, -1]) { solid.pos.push(r.x[i] + nx * half * s, low, r.z[i] + nz * half * s); solid.nor.push(0, -1, 0) }
    if (r.cls >= 10) for (const s of [1, -1]) { solid.pos.push(r.x[i] + nx * half * s, r.y[i], r.z[i] + nz * half * s); solid.nor.push(0, 1, 0) }
    if (prev >= 0) {
      const q = (p: number, o: number) => solid.idx.push(prev + p, at + p, prev + o, at + p, at + o, prev + o)
      q(0, 1); q(3, 2); q(5, 4)
      if (r.cls >= 10) q(6, 7)
      since += Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1])
    }
    if (since > 30 && low > 1.5) {
      since = 0
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-nz, nx))
      piers.push(new THREE.Matrix4().compose(new THREE.Vector3(r.x[i], low / 2, r.z[i]), turn, new THREE.Vector3(1.8, low, 1.6)))
      piers.push(new THREE.Matrix4().compose(new THREE.Vector3(r.x[i], low - 0.6, r.z[i]), turn, new THREE.Vector3(Math.max(2.4, r.width * 0.8), 1.2, 1.8)))
    }
    prev = at
  }
}

const roadMaterial = (flat: boolean) => {
  const m = extend(new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide, envMapIntensity: 0.6 }), {
    vertexHead: 'attribute vec4 aRoad, aInfo; varying vec4 vRoad, vInfo;',
    normal: 'objectNormal = vec3(0., 1., 0.);',
    vertex: 'vRoad = aRoad; vInfo = aInfo;',
    head: 'varying vec4 vRoad, vInfo; float puddle = 0., gloss = 1.;',
    // Seen from any side a road faces the sky.
    color: `wn = vec3(0., 1., 0.); upward = 1.;\n${ROAD_COLOR}`,
    bump: 'normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);',
    rough: 'roughnessFactor = mix(roughnessFactor, .5, paint * .6);',
  })
  m.depthWrite = !flat
  return m
}

/** Order in which flat streets are painted: small ones first, so main roads run over them. */
const LAYER: Record<number, number> = { 8: 0, 6: 1, 5: 2, 4: 3, 12: 3, 3: 4, 2: 5, 1: 6, 0: 7, 7: 8, 22: 9 }

/** Streets are cut into squares of this many metres, so the ones out of view cost nothing. */
const SQUARE = 1500

export function buildRoads(pack: Pack, major: Road[], detailed: boolean) {
  // Pavements, then small streets, then main roads, then crossings: that order also holds from one square to the next.
  const sheets = new Map<string, { ribbon: Ribbon; order: number }>()
  const sheet = (r: Road, layer: number) => {
    const m = r.x.length >> 1, key = `${layer}|${Math.floor(r.x[m] / SQUARE)}|${Math.floor(r.z[m] / SQUARE)}`
    let s = sheets.get(key)
    if (!s) sheets.set(key, s = { ribbon: new Ribbon(), order: layer })
    return s.ribbon
  }
  const level = (r: Road) => (r.cls === ROAD.Zebra ? 3 : (LAYER[r.cls] ?? 3) > 3 ? 2 : 1)
  const high = new Ribbon(), solid = { pos: [] as number[], nor: [] as number[], idx: [] as number[] }, piers: THREE.Matrix4[] = []
  const unit = pack.info.unit, minor = readMinor(pack)
  const all = [...minor, ...major].sort((a, b) => (LAYER[a.cls] ?? 3) - (LAYER[b.cls] ?? 3)), main = new Set(major)
  if (detailed) for (const r of major) if (r.cls >= 1 && r.cls <= 3 && !r.y.some((y) => y > 0.4)) strip(sheet(r, 0), null, r, ROAD.Sidewalk, r.width / 2 + (r.cls === 3 ? 1.3 : 2.6))
  for (const r of all) {
    const half = r.width / 2, flat = sheet(r, level(r))
    if (main.has(r)) {
      const e = r.x.length - 1
      for (const i of [0, e]) disc(r.y[i] > 0.4 ? high : flat, r.x[i], r.y[i], r.z[i], half, r.cls)
      strip(flat, high, r, r.cls, half)
      if (detailed) deck(solid, piers, r, 1.3, 0.95)
    } else strip(flat, null, r, r.cls, half, r.cls === ROAD.Zebra || r.cls === ROAD.Foot ? 0 : r.width * 0.4)
  }
  if (detailed) {
    const t = pack.shorts('rails')
    for (let i = 0; i < t.length;) {
      const [cls, width, n] = t.subarray(i, i + 3)
      const r: Road = { cls, lanes: 1, oneway: true, width: width / 10, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), edge: new Uint8Array(n).fill(3) }
      i += 3
      for (let k = 0; k < n; k++, i += 3) { r.x[k] = t[i] * unit; r.z[k] = t[i + 1] * unit; r.y[k] = t[i + 2] / 10 }
      if (r.y[0] > 3) deck(solid, piers, { ...r, width: 4.6 }, 1.7, 0.3)
      else strip(sheet(r, 1), null, { ...r, width: 4 }, ROAD.Alley, 2)
    }
  }
  const group = new THREE.Group(), ground = roadMaterial(true)
  for (const { ribbon, order } of sheets.values()) if (ribbon.idx.length) {
    const mesh = ribbon.mesh(ground)
    mesh.renderOrder = (detailed ? -8 : -8.9) + order * 0.1
    group.add(mesh)
  }
  if (high.idx.length) { const m = high.mesh(roadMaterial(false)); m.castShadow = true; group.add(m) }
  if (solid.idx.length) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(solid.pos), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(solid.nor), 3))
    g.setIndex(solid.idx)
    const wall = concrete(0xa5a29a), post = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wall, piers.length), m = new THREE.Mesh(g, wall)
    wall.side = THREE.DoubleSide
    piers.forEach((p, i) => post.setMatrixAt(i, p))
    for (const o of [m, post]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; group.add(o) }
  }
  group.name = 'jalan'
  return group
}
