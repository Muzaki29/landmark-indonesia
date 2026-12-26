import * as THREE from 'three'
import { facingUp, type CityData } from './city'
import { U, extend } from './shared'

/** Road classes from build_city.py, plus surfaces only the film draws. */
export const ROAD = { Motorway: 0, Trunk: 1, Primary: 2, Tertiary: 3, Residential: 4, Alley: 5, Service: 6, Busway: 7, Foot: 8, Steps: 9, Lrt: 10, Rail: 11, Runway: 12, Sidewalk: 20, Plaza: 21, Zebra: 22, Kerb: 23 } as const

const LEVEL: Record<number, number> = { 0: 0.13, 1: 0.11, 2: 0.1, 3: 0.09, 4: 0.07, 5: 0.06, 6: 0.065, 7: 0.12, 8: 0.05, 12: 0.05, 20: 0.045, 21: 0.055, 22: 0.15, 23: 0.1 }

export interface Line { cls: number; lanes: number; oneway: boolean; width: number; flags: number; pts: THREE.Vector3[] }

export const readPoints = (row: number[], from: number, step: number) => {
  const pts: THREE.Vector3[] = []
  for (let i = from; i < row.length; i += step) pts.push(new THREE.Vector3(row[i] / 10, step > 2 ? row[i + 2] / 10 : 0, -row[i + 1] / 10))
  return pts
}

/** Round the corners of a mapped polyline and give it a vertex at least every `step` metres. */
export function soften(pts: THREE.Vector3[], step: number) {
  if (pts.length < 2) return pts
  const out: THREE.Vector3[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]
    const len = p1.distanceTo(p2), n = Math.max(1, Math.ceil(len / step))
    // Tangents are limited to the shorter neighbour so sharp corners do not overshoot.
    const t1 = p2.clone().sub(p0).normalize().multiplyScalar(Math.min(len, p1.distanceTo(p0) || len)), t2 = p3.clone().sub(p1).normalize().multiplyScalar(Math.min(len, p3.distanceTo(p2) || len))
    for (let k = 0; k < n; k++) {
      const t = k / n, a = t * t, b = a * t
      out.push(new THREE.Vector3().addScaledVector(p1, 2 * b - 3 * a + 1).addScaledVector(t1, (b - 2 * a + t) * 0.8).addScaledVector(p2, -2 * b + 3 * a).addScaledVector(t2, (b - a) * 0.8))
    }
  }
  out.push(pts[pts.length - 1].clone())
  return out
}

class Ribbon {
  pos: number[] = []
  nor: number[] = []
  road: number[] = []
  info: number[] = []
  idx: number[] = []

  vertex(x: number, y: number, z: number, u: number, v: number, half: number, end: number, cls: number, lanes: number, edge: number, oneway: number, up = 1, nx = 0, nz = 0) {
    this.pos.push(x, y, z)
    this.nor.push(nx, up, nz)
    this.road.push(u, v, half, end)
    this.info.push(cls, lanes, edge, oneway)
    return this.pos.length / 3 - 1
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('aRoad', new THREE.Float32BufferAttribute(this.road, 4))
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 4))
    g.setIndex(this.idx)
    return g
  }
}

const side = (pts: THREE.Vector3[], i: number) => {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1
  return [dz / l, -dx / l] // left of travel, seen from above with z pointing south
}

/** Answers "is this point on some other road?" so kerbs and lines stop at junctions. */
class RoadIndex {
  private cells = new Map<string, [number, number, number, number, number, number][]>()

  constructor(lines: Line[]) {
    lines.forEach((l, id) => {
      for (let i = 1; i < l.pts.length; i++) {
        const a = l.pts[i - 1], b = l.pts[i], n = Math.max(1, Math.ceil(a.distanceTo(b) / 18))
        const seen = new Set<string>()
        for (let k = 0; k <= n; k++) {
          const x = Math.floor((a.x + (b.x - a.x) * k / n) / 20), z = Math.floor((a.z + (b.z - a.z) * k / n) / 20)
          for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) seen.add(`${x + dx},${z + dz}`)
        }
        for (const c of seen) {
          if (!this.cells.has(c)) this.cells.set(c, [])
          this.cells.get(c)?.push([a.x, a.z, b.x, b.z, l.width / 2, id])
        }
      }
    })
  }

  covered(x: number, z: number, self: number, margin: number) {
    for (const [ax, az, bx, bz, half, id] of this.cells.get(`${Math.floor(x / 20)},${Math.floor(z / 20)}`) ?? []) {
      if (id === self) continue
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < half - margin) return true
    }
    return false
  }
}

function strip(m: Ribbon, l: Line, cls: number, half: number, extend0 = 0, index?: RoadIndex, id = -1) {
  const pts = l.pts, n = pts.length, y = LEVEL[cls] ?? 0.06
  const run = [0]
  for (let i = 1; i < n; i++) run.push(run[i - 1] + pts[i].distanceTo(pts[i - 1]))
  let prev = -1
  for (let i = 0; i < n; i++) {
    const [sx, sz] = side(pts, i), p = pts[i].clone(), end = Math.min(run[i], run[n - 1] - run[i])
    if (extend0 && (i === 0 || i === n - 1)) {
      const q = pts[i === 0 ? Math.min(1, n - 1) : n - 2], d = p.distanceTo(q) || 1
      p.addScaledVector(p.clone().sub(q), extend0 / d)
    }
    const L = index?.covered(p.x + sx * half, p.z + sz * half, id, 0.4) ? 0 : 1, R = index?.covered(p.x - sx * half, p.z - sz * half, id, 0.4) ? 0 : 1
    const a = m.vertex(p.x + sx * half, p.y + y, p.z + sz * half, half, run[i], half, end, cls, l.lanes, L, l.oneway ? 1 : 0)
    m.vertex(p.x - sx * half, p.y + y, p.z - sz * half, -half, run[i], half, end, cls, l.lanes, R, l.oneway ? 1 : 0)
    if (prev >= 0) m.idx.push(prev, prev + 1, a, a, prev + 1, a + 1)
    prev = a
  }
}

function disc(m: Ribbon, p: THREE.Vector3, r: number, cls: number) {
  const c = m.vertex(p.x, p.y + (LEVEL[cls] ?? 0.06) - 0.004, p.z, 0, 0, r, 0, cls, 0, 0, 1)
  for (let i = 0; i <= 14; i++) {
    const a = i / 14 * Math.PI * 2, v = m.vertex(p.x + Math.cos(a) * r, p.y + (LEVEL[cls] ?? 0.06) - 0.004, p.z + Math.sin(a) * r, 0, 0, r, 0, cls, 0, 0, 1)
    if (i) m.idx.push(c, v, v - 1)
  }
}

export const ROAD_COLOR = /* glsl */ `
float u = vRoad.x, v = vRoad.y, hw = vRoad.z, cls = floor(vInfo.x + .5), lanes = floor(vInfo.y + .5);
float px = max(fwidth(u), fwidth(v)) * .7 + .002;
float n1 = fbm(vWp.xz * .22), n2 = fbm(vWp.xz * 2.7), n3 = vnoise(vWp.xz * 26.) * (1. - smoothstep(.02, .12, px));
vec3 c; float paint = 0.; gloss = 1.;
if(cls < 4.5 || cls == 7. || cls == 6. || cls == 12.){
  float dark = cls < 3.5 ? .062 : cls == 7. ? .055 : .085;
  c = vec3(dark, dark, dark * 1.03) * (.72 + .5 * n1 + .28 * n2 + .22 * n3);
  if(cls == 7.) c = mix(c, vec3(.13,.055,.045) * (.7 + .5 * n1), .32 * step(.5, lanes));
  // Repaired squares and polished wheel tracks.
  vec2 pc = floor(vec2(u / 2.6, v / 9.)); c *= 1. - .22 * step(.86, hash1(pc + floor(hw * 7.))) ;
  if(lanes > 0.){
    float two = vInfo.w < .5 ? 1. : 0.; float lw = 2. * hw / max(lanes, 1.); float lp = fract((u + hw) / lw);
    c *= 1. - .16 * (smoothstep(.12, .02, abs(lp - .24)) + smoothstep(.12, .02, abs(lp - .76)));
    float keep = smoothstep(5., 9., vRoad.w);
    float k = abs(lp - round(lp)) * lw; float inner = step(lw * .5, hw - abs(u));
    float dash = smoothstep(px, -px, abs(mod(v, 8.) - 1.5) - 1.5);
    paint = smoothstep(.065 + px, .065 - px, k) * inner * dash * keep * min(1., .16 / px);
    if(two > .5 && cls < 4.) paint = smoothstep(.065 + px, .065 - px, abs(u)) * keep * dash * min(1., .16 / px);
    if(cls < 3.5) paint = max(paint, smoothstep(.07 + px, .07 - px, abs(abs(u) - hw + .32)) * keep * smoothstep(.55, .95, vInfo.z) * min(1., .16 / px));
    if(cls == 4.) paint = 0.;
  }
} else if(cls == 5.){ c = mix(vec3(.24,.235,.22), vec3(.12,.118,.112), smoothstep(.35, .6, n1)) * (.75 + .5 * n2); }
else if(cls == 22.){ c = vec3(.062) * (.8 + .5 * n1); paint = smoothstep(px, -px, abs(fract(v / 1.15) - .5) * 1.15 - .28) * smoothstep(hw + px, hw - px, abs(u)); }
else if(cls == 23.){ float s = step(.5, fract(v / 1.6)); c = mix(vec3(.62,.61,.57), vec3(.035), s) * (.6 + .55 * n1 + .2 * n2); gloss = .5; }
else {
  vec2 q = cls == 21. ? vWp.xz / vec2(.4,.4) : vec2(u / .22, v / .11 + .5 * floor(u / .22)); vec2 f = abs(fract(q) - .5); float e = max(fwidth(q.x), fwidth(q.y));
  float joint = smoothstep(.5 - e - .05, .5, max(f.x, f.y)) * (1. - smoothstep(.2, .8, e));
  vec3 brick = mix(vec3(.23,.10,.075), vec3(.27,.255,.24), step(.62, hash1(floor(q / vec2(6., 40.)))) );
  c = cls == 21. ? vec3(.235,.222,.205) * (.72 + .5 * smoothstep(.3, .7, fbm(vWp.xz * .07 + 11.))) * (1. - .4 * smoothstep(.62, .8, vnoise(vWp.xz * 1.7))) : cls == 8. ? vec3(.26,.25,.235) : brick;
  c *= (.62 + .55 * n1 + .3 * hash1(floor(q))) * (1. - .45 * joint); gloss = .7;
}
paint *= .55 + .45 * smoothstep(.25, .5, n2 + .15);
c = mix(c, vec3(.62), paint);
diffuseColor.rgb = c;
// Water gathers in the low spots.
puddle = uWet * smoothstep(.40, .58, n1 * .72 + fbm(vWp.xz * .9 + 40.) * .38) * gloss;`

const roadMaterial = () => extend(new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide, envMapIntensity: 0.6 }), {
  vertexHead: 'attribute vec4 aRoad, aInfo; varying vec4 vRoad, vInfo;',
  vertex: 'vRoad = aRoad; vInfo = aInfo;',
  uniforms: { uMirrorMap: U.uMirrorMap, uMirrorMatrix: U.uMirrorMatrix },
  head: `varying vec4 vRoad, vInfo; uniform sampler2D uMirrorMap; uniform mat4 uMirrorMatrix; float puddle = 0., gloss = 1.;
    float drops(vec2 p){ vec2 i = floor(p), f = fract(p) - .5; float t = fract(uTime * 1.7 + hash1(i) * 7.); vec2 o = vec2(hash1(i + floor(uTime * 1.7 + hash1(i) * 7.)), hash1(i + 31.7)) - .5; float d = length(f - o * .6); return sin((d - t * .5) * 48.) * smoothstep(.10, .0, abs(d - t * .5)) * (1. - t); }`,
  color: ROAD_COLOR,
  rough: 'roughnessFactor = mix(roughnessFactor, .07, puddle); roughnessFactor = mix(roughnessFactor, .5, paint * .6);',
  final: /* glsl */ `
    if(uWet > .02 && vWp.y < .6){
      vec3 toEye = cameraPosition - vWp; float dist = length(toEye); vec3 V = toEye / dist;
      float ring = uRain > .01 ? (drops(vWp.xz * 2.3) + drops(vWp.xz * 3.1 + 9.)) * uRain * smoothstep(34., 6., dist) : 0.;
      vec2 wob = vec2(vnoise(vWp.xz * 3.3 + uTime * .7) - .5, vnoise(vWp.xz * 3.3 + 8. - uTime * .6) - .5) * mix(.030, .008, puddle) + ring * .02;
      vec4 q = uMirrorMatrix * vec4(vWp, 1.); vec2 uv = q.xy / q.w;
      // Rough wet asphalt smears reflections towards the viewer, so the blur is mostly vertical.
      uv += wob + uJitter * vec2(.006, .075) * (1. - puddle * .86);
      vec3 mir = texture2D(uMirrorMap, clamp(uv, .002, .998)).rgb;
      float fres = .03 + .97 * pow(1. - max(V.y, 0.), 5.);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, min(mir, vec3(30.)), uWet * gloss * mix(.38, .92, puddle) * clamp(fres * 1.15 + .05, 0., 1.));
    }`,
})

/** Concrete for decks, piers, kerbs and other plain structures. */
export const concrete = (color = 0x9a978f, roughness = 0.9) => extend(new THREE.MeshStandardMaterial({ color, roughness }), {
  color: 'diffuseColor.rgb *= (.66 + .55 * fbm(vWp.xz * .4 + vWp.y * .3)) * (1. - .25 * smoothstep(.5, .8, vnoise(vec2((vWp.x + vWp.z) * 1.7, vWp.y * .25))));',
})

export interface RoadParts { surface: THREE.Group; structures: THREE.Group; links: Line[] }

/**
 * Streets as flat ribbons, flyovers with decks and piers, and raised kerbs near
 * the film's own locations. `detail` decides where the expensive parts are built.
 */
export function buildRoads(data: CityData, detail: (x: number, z: number) => boolean): RoadParts {
  const major: Line[] = data.links.filter((r) => !r[7]).map((r) => ({ cls: r[2], lanes: r[3], oneway: !!r[4], width: r[5] / 10, flags: 0, pts: soften(readPoints(r, 8, 3), 5) }))
  const minor: Line[] = data.roads.filter((r) => [4, 5, 6, 8, 12].includes(r[0]) && !(r[4] & 1)).map((r) => ({ cls: r[0], lanes: r[1], oneway: !!r[2], width: r[3] / 10, flags: r[4], pts: readPoints(r, 5, 3) }))
  const index = new RoadIndex(major)
  const ground = new Ribbon(), walk = new Ribbon(), kerbs = new Ribbon(), solid: THREE.Matrix4[] = [], decks = new Ribbon()

  for (const l of minor) {
    if (l.flags & 4) continue
    if (l.flags & 2) strip(ground, l, ROAD.Zebra, 1.9)
    else strip(ground, l, l.cls, l.width / 2, l.cls === 8 ? 0 : l.width * 0.4)
  }
  major.forEach((l, id) => {
    const half = l.width / 2, ends = [l.pts[0], l.pts[l.pts.length - 1]]
    if (l.cls >= 1 && l.cls <= 3 && !l.pts.some((p) => p.y > 0.5)) strip(walk, l, ROAD.Sidewalk, half + (l.cls === 3 ? 1.3 : 2.6))
    strip(ground, l, l.cls, half, 0, index, id)
    for (const p of ends) disc(ground, p, half, l.cls)
    if (l.cls !== 3 && l.cls !== 0) kerb(kerbs, l, id, index, detail)
    deck(decks, solid, l)
  })
  for (const r of data.roads) {
    if (r[0] !== ROAD.Lrt && r[0] !== ROAD.Rail) continue
    const l: Line = { cls: r[0], lanes: 1, oneway: true, width: r[3] / 10, flags: 0, pts: soften(readPoints(r, 5, 3), 12) }
    if (l.pts[0].y > 3) deck(decks, solid, { ...l, width: 4.6 }, 1.7)
    else strip(ground, { ...l, width: 4 }, 5, 2)
  }

  const surface = new THREE.Group(), structures = new THREE.Group(), material = roadMaterial(), plain = concrete()
  for (const [r, order] of [[walk, 1], [ground, 2]] as const) {
    const mesh = new THREE.Mesh(r.geometry(), material)
    mesh.receiveShadow = true
    mesh.renderOrder = order
    surface.add(mesh)
  }
  const kerbMesh = new THREE.Mesh(kerbs.geometry(), material)
  const deckMesh = new THREE.Mesh(decks.geometry(), concrete(0xa5a29a))
  const piers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), plain, solid.length)
  solid.forEach((m, i) => piers.setMatrixAt(i, m))
  piers.frustumCulled = false
  for (const m of [kerbMesh, deckMesh, piers]) { m.castShadow = m.receiveShadow = true; structures.add(m) }
  surface.name = 'jalan'
  return { surface, structures, links: major }
}

function kerb(m: Ribbon, l: Line, id: number, index: RoadIndex, detail: (x: number, z: number) => boolean) {
  const H = 0.17, W = 0.22
  const run = [0]
  for (let i = 1; i < l.pts.length; i++) run.push(run[i - 1] + l.pts[i].distanceTo(l.pts[i - 1]))
  for (const s of [1, -1]) {
    let prev = -1
    l.pts.forEach((p, i) => {
      const [sx, sz] = side(l.pts, i), o = l.width / 2, x = p.x + sx * s * o, z = p.z + sz * s * o
      const end = Math.min(run[i], run[run.length - 1] - run[i])
      if (!detail(p.x, p.z) || end < 5 || p.y > 0.4 || index.covered(x, z, id, -0.5)) { prev = -1; return }
      const y = p.y + 0.1
      const a = m.vertex(x, y, z, 0, run[i], W, 20, ROAD.Kerb, 0, 1, 1, 0, -sx * s, -sz * s)
      m.vertex(x, y + H, z, 0, run[i], W, 20, ROAD.Kerb, 0, 1, 1, 0, -sx * s, -sz * s)
      m.vertex(x, y + H, z, 0, run[i], W, 20, ROAD.Kerb, 0, 1, 1, 1)
      m.vertex(x + sx * s * W, y + H, z + sz * s * W, W, run[i], W, 20, ROAD.Kerb, 0, 1, 1, 1)
      if (prev >= 0) for (const k of [0, 2]) m.idx.push(prev + k, a + k, prev + k + 1, a + k, a + k + 1, prev + k + 1)
      prev = a
    })
  }
}

function deck(m: Ribbon, solid: THREE.Matrix4[], l: Line, depth = 1.3) {
  if (!l.pts.some((p) => p.y > 0.6)) return
  const half = l.width / 2 + 0.35
  let prev = -1, since = 12
  l.pts.forEach((p, i) => {
    const [sx, sz] = side(l.pts, i), top = p.y + (l.cls >= 10 ? 0 : 0.95), low = p.y < 3.2 ? 0 : p.y - depth
    if (p.y < 0.35) { prev = -1; return }
    const a = m.pos.length / 3
    for (const s of [1, -1]) {
      const x = p.x + sx * s * half, z = p.z + sz * s * half
      m.vertex(x, low, z, 0, 0, 1, 1, 0, 0, 0, 0, 0, sx * s, sz * s)
      m.vertex(x, top, z, 0, 0, 1, 1, 0, 0, 0, 0, 0, sx * s, sz * s)
      m.vertex(x - sx * s * 0.25, top, z - sz * s * 0.25, 0, 0, 1, 1, 0, 0, 0, 0, 0, -sx * s, -sz * s)
      m.vertex(x - sx * s * 0.25, p.y, z - sz * s * 0.25, 0, 0, 1, 1, 0, 0, 0, 0, 0, -sx * s, -sz * s)
    }
    m.vertex(p.x + sx * half, low, p.z + sz * half, 0, 0, 1, 1, 0, 0, 0, 0, -1)
    m.vertex(p.x - sx * half, low, p.z - sz * half, 0, 0, 1, 1, 0, 0, 0, 0, -1)
    m.vertex(p.x + sx * half, p.y, p.z + sz * half, 0, 0, 1, 1, 0, 0, 0, 0, 1)
    m.vertex(p.x - sx * half, p.y, p.z - sz * half, 0, 0, 1, 1, 0, 0, 0, 0, 1)
    if (prev >= 0) {
      const q = (i0: number, i1: number) => m.idx.push(prev + i0, a + i0, prev + i1, a + i0, a + i1, prev + i1, prev + i0, prev + i1, a + i0, a + i0, prev + i1, a + i1)
      for (const s of [0, 4]) { q(s, s + 1); q(s + 1, s + 2); q(s + 2, s + 3) }
      q(8, 9)
      if (l.cls >= 10) q(10, 11)
      since += p.distanceTo(l.pts[i - 1])
    }
    if (since > 30 && low > 1.5) {
      since = 0
      const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-sz, sx))
      solid.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, low / 2, p.z), rot, new THREE.Vector3(1.9, low, 1.7)))
      solid.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, low - 0.6, p.z), rot, new THREE.Vector3(Math.max(2.4, l.width * 0.8), 1.2, 1.9)))
    }
    prev = a
  })
}

/** A flat outline drawn with the road shader, for forecourts and yards. */
export function pavedArea(outline: [number, number][], cls: number = ROAD.Plaza) {
  const m = new Ribbon(), ring = outline.map(([x, z]) => new THREE.Vector2(x, z))
  for (const p of ring) m.vertex(p.x, LEVEL[cls] ?? 0.05, p.y, p.x, p.y, 99, 99, cls, 0, 0, 1)
  for (const t of facingUp(ring)) m.idx.push(...t)
  const mesh = new THREE.Mesh(m.geometry(), roadMaterial())
  mesh.receiveShadow = true
  return mesh
}
