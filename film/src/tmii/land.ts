import * as THREE from 'three'
import { clamp, lerp, random, smooth } from '../engine/shared'
import { LEAF } from './forest'
import { L, SKY_UV, real } from './light'
import { CALM, type Surfaces } from './surfaces'

/** Output of tools/film/build_park.py. Metres from the film origin: x east, y north. */
export interface Park {
  lake: number[]
  islands: { name: string; area: number; ring: number[]; verts: number[]; faces: number[] }[]
  ponds: number[][]
  border: number[]
  land: [number, number, number, number, number, number]
  roads: { kind: string; width: number; bridge: boolean; pts: number[] }[]
  paths: { id: number; steps: boolean; bridge: boolean; pts: number[] }[]
  cable: number[][]
  rail: number[][]
  houses: { id: number; name: string; kind: string; height: number; known: boolean; ring: number[] }[]
  /** boxes as x, y, turn, half length, half width, height */
  city: number[]
  /** x, y, kind, height */
  trees: number[]
}

export type P2 = [number, number]
export const pairs = (f: number[]): P2[] => Array.from({ length: f.length / 2 }, (_, i) => [f[i * 2], f[i * 2 + 1]])
/** Map position to a point in the scene, where z runs south. */
export const at = (x: number, north: number, up = 0) => new THREE.Vector3(x, up, -north)

export const TONE = {
  coping: new THREE.Color().setRGB(0.31, 0.23, 0.165),
  gap: new THREE.Color().setRGB(0.035, 0.03, 0.02),
  bank: new THREE.Color().setRGB(0.125, 0.09, 0.034),
  fascia: new THREE.Color().setRGB(0.42, 0.345, 0.245),
  paver: new THREE.Color().setRGB(0.31, 0.235, 0.145),
  stone: new THREE.Color().setRGB(0.1, 0.095, 0.078),
  deck: new THREE.Color().setRGB(0.132, 0.068, 0.037),
  asphalt: new THREE.Color().setRGB(0.062, 0.062, 0.064),
  paving: new THREE.Color().setRGB(0.32, 0.25, 0.175),
  line: new THREE.Color().setRGB(0.62, 0.62, 0.6),
}

/** A place whose ground is shaped by hand: `up` gives its height, which fades into the map over `soft` metres. */
export interface Site { box: [number, number, number, number]; soft: number; step: number; up: (x: number, north: number) => number }

export class Land {
  readonly sites: Site[] = []
  private readonly box: Park['land']
  constructor(readonly park: Park, private data: Uint16Array) { this.box = park.land }

  static async load(base: string) {
    const [park, land] = await Promise.all([
      fetch(`${base}/park.json`).then((r) => r.json() as Promise<Park>),
      fetch(`${base}/land.bin`).then((r) => r.arrayBuffer()),
    ])
    return new Land(park, new Uint16Array(land))
  }

  /** Height of the ground in metres above the lake; below zero is under water. */
  height(x: number, north: number) {
    const [x0, , x1, y1, w, h] = this.box, u = clamp((x - x0) / (x1 - x0) * w - 0.5, 0, w - 1.001), v = clamp((y1 - north) / (y1 - this.box[1]) * h - 0.5, 0, h - 1.001)
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, d = (p: number, q: number) => this.data[p + q * w]
    let up = lerp(lerp(d(i, j), d(i + 1, j), a), lerp(d(i, j + 1), d(i + 1, j + 1), a), b) / 1000 - 2
    for (const s of this.sites) { const w = clamp(Math.min(x - s.box[0], north - s.box[1], s.box[2] - x, s.box[3] - north) / s.soft); if (w > 0) up = lerp(up, s.up(x, north), w * w * (3 - 2 * w)) }
    return up
  }
}

/** The same outline moved outwards by d metres; corners are cut before they turn into spikes. */
export function offset(ring: P2[], d: number): P2[] {
  const n = ring.length, dir = (a: P2, b: P2): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] }
  return ring.map((p, i) => {
    const a = dir(ring[(i + n - 1) % n], p), b = dir(p, ring[(i + 1) % n]), mx = a[0] + b[0], my = a[1] + b[1], k = Math.max(0.45, (mx * mx + my * my) / 2)
    return [p[0] + mx * d / k, p[1] + my * d / k]
  })
}

/** Does the point lie inside the ring? */
export const within = (ring: P2[], x: number, y: number) => ring.reduce((odd, [ax, ay], i) => {
  const [bx, by] = ring[(i + 1) % ring.length]
  return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !odd : odd
}, false)

/** Points no farther apart than `gap` along a closed or open line. */
export function resample(pts: P2[], gap: number, closed = false): P2[] {
  const out: P2[] = [], n = closed ? pts.length : pts.length - 1
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap))
    for (let j = 0; j < k; j++) out.push([lerp(a[0], b[0], j / k), lerp(a[1], b[1], j / k)])
  }
  if (!closed) out.push(pts[pts.length - 1])
  return out
}

/** Collects triangles with colour; flat or smooth normals come from the caller. */
export class Mesher {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly col: number[] = []

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color, normal?: THREE.Vector3) {
    let n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize()
    // A given normal also decides which side is the front.
    if (normal) { if (n.dot(normal) < 0) [b, c] = [c, b]; n = normal }
    for (const p of [a, b, c]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(color.r, color.g, color.b) }
  }

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: THREE.Color, normal?: THREE.Vector3) {
    this.tri(a, b, c, color, normal)
    this.tri(a, c, d, color, normal)
  }

  /** Strip between two lines of equal length. Seen from the side the normal points to, `low` runs left to right. */
  band(low: THREE.Vector3[], high: THREE.Vector3[], color: THREE.Color, closed = false, normal?: THREE.Vector3) {
    const n = closed ? low.length : low.length - 1
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % low.length
      this.quad(low[i], low[j], high[j], high[i], color, normal)
    }
  }

  get empty() { return this.pos.length === 0 }

  mesh(material: THREE.Material, cast = true) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3))
    const m = new THREE.Mesh(g, material)
    m.castShadow = cast
    m.receiveShadow = true
    return m
  }
}

/** Height of the island grass above the lake; the smallest islets lie a little lower. Measured in the reference photo. */
export const isleTop = (area: number) => area < 40 ? 0.42 : 0.47

/** Colours and patches of the grass, fitted so that averages, spread of colours and contrast at six scales equal those of the reference photo. */
export const LAWN_TONES = {
  uGreen: { value: new THREE.Color().setRGB(0.07, 0.106, 0.0134) },
  uOlive: { value: new THREE.Color().setRGB(0.124, 0.137, 0.0305) },
  uStraw: { value: new THREE.Color().setRGB(0.263, 0.154, 0.057) },
  /** weight of patches 14 m, 3 m and 1 m wide and of single tussocks */
  uMix: { value: new THREE.Vector4(0.51, 0.504, 0.202, 0.58) },
  /** where straw turns to olive and olive to green: middle and half width of each */
  uStep: { value: new THREE.Vector4(0.31, 0.194, 0.535, 0.134) },
  /** brightness of hollows and tops */
  uLift: { value: new THREE.Vector2(0.674, 0.884) },
  /** all lawns but that of Sumatra are mown: share of the tussocks, brightness of hollows and tops, extra moisture */
  uMown: { value: new THREE.Vector4(0.5, 0.82, 0.93, 0.05) },
  uMownTone: { value: new THREE.Color(1.3, 0.98, 1.24) },
}

/**
 * Tropical grass that is cut now and then: green where water stays, straw where
 * it dries out, with tussocks and hollows that the low sun picks out.
 */
export const LAWN = /* glsl */ `
uniform vec3 uGreen, uOlive, uStraw; uniform vec4 uMix, uStep, uMown; uniform vec2 uLift; uniform vec3 uMownTone;
float mown(vec3 p){ return step(-50., p.x) * max(smoothstep(42., 48., p.x), step(-55., p.z)); }
float sward(vec2 p){ return vnoise(p * 1.3) * .3 + vnoise(p * 3.1 + 5.3) * .3 + vnoise(p * 7.3 + 9.1) * .22 + vnoise(p * 16.7) * .18; }
/** Slope of the turf when \`deep\` metres lie between hollows and tops. */
vec3 tussocks(vec2 p, float deep){ const float e = .035; return vec3(sward(p - vec2(e, 0.)) - sward(p + vec2(e, 0.)), 0., sward(p - vec2(0., e)) - sward(p + vec2(0., e))) * deep / (2. * e); }
/** Mounds a few steps wide, left where the soil was tipped. */
float mound(vec2 p){ return vnoise(p * .37 + 2.) * .3 + vnoise(p * .83 + 7.) * .13; }
vec3 mounds(vec2 p){ const float e = .2; return vec3(mound(p - vec2(e, 0.)) - mound(p + vec2(e, 0.)), 0., mound(p - vec2(0., e)) - mound(p + vec2(0., e))) / (2. * e); }
/** The western islands dry out more than the others; the lawn below the viewing tower is watered. */
float dryness(vec3 p){ return .16 * smoothstep(-86., -76., p.x) - .2 * smoothstep(20., 60., p.x) - .1 * smoothstep(300., 330., p.x) + .05 * smoothstep(60., 90., -p.z) * smoothstep(60., 90., p.x); }
vec3 lawn(vec3 p, float dry){
  float a = fbm(p.xz * .07), b = fbm(p.xz * .31 + 7.), c = fbm(p.xz * 1.15 + 3.), h = sward(p.xz), m = mown(p);
  // Mounds shed water and dry first; hollows stay green.
  float wet = .5 + dot(vec4(a, b, c, mix(h, .5 + (h - .5) * uMown.x, m)) - .5, uMix) - (mound(p.xz) - .21) * .7 - dry + uMown.w * m;
  vec3 col = mix(uStraw, uOlive, smoothstep(uStep.x - uStep.y, uStep.x + uStep.y, wet)); col = mix(col, uGreen, smoothstep(uStep.z - uStep.w, uStep.z + uStep.w, wet));
  vec2 lift = mix(uLift, uMown.yz, m);
  return col * mix(vec3(1.), uMownTone, m) * mix(lift.x, lift.y, smoothstep(.2, .68, h));
}
`

export function buildGround(land: Land, s: Surfaces, cover: THREE.Texture) {
  const [x0, y0, x1, y1] = land.park.land, group = new THREE.Group()
  cover.colorSpace = THREE.NoColorSpace
  cover.anisotropy = 8
  const grass = s.skin('grass'), soil = s.skin('litter'), pave = s.skin('pavers')
  const material = real(new THREE.MeshStandardMaterial({ roughness: 0.96 }), {
    shine: '.03', canopy: '.3 * (1. - gHard)',
    head: `#define SITES ${Math.max(1, land.sites.length)}
      float gHard = 0.; uniform vec4 uSite[SITES]; uniform sampler2D uCover, gDif, gNor, sDif, sNor, pDif, pNor; uniform vec3 gMean, sMean, pMean; uniform vec4 uBox; uniform vec3 uSizes; ${LAWN} ${CALM}
      vec3 patchy(sampler2D t, vec2 uv){ float k = vnoise(uv * .31) * 8., i = floor(k), f = k - i; vec2 dx = dFdx(uv), dy = dFdy(uv);
        vec3 a = textureGrad(t, uv + sin(vec2(3., 7.) * i), dx, dy).rgb, b = textureGrad(t, uv + sin(vec2(3., 7.) * (i + 1.)), dx, dy).rgb; return mix(a, b, smoothstep(.2, .8, f - .1 * (a.r + a.g + a.b - b.r - b.g - b.b))); }`,
    color: `
      vec2 e = vec2(vWp.x, -vWp.z), cu = (e - uBox.xy) / (uBox.zw - uBox.xy);
      vec3 cov = max(cu.x, cu.y) > 1. || min(cu.x, cu.y) < 0. ? vec3(0., .35, .2) : texture2D(uCover, cu).rgb;
      float speck = vnoise(vWp.xz * 1.9) * .6 + vnoise(vWp.xz * 6.1) * .4;
      float bare = smoothstep(.45, .95, cov.g * .85 + cov.b * .5 + speck * .55 - .12);
      float steep = 1. - smoothstep(.88, .985, wn.y);
      bare = max(bare, steep * smoothstep(.35, .6, speck + cov.b * .3) * .75);
      // The garden below the viewing tower is looked after: no bare soil.
      bare *= 1. - .9 * step(-126., vWp.x) * step(vWp.x, -62.) * step(-122., vWp.z) * step(vWp.z, -46.);
      for(int i = 0; i < SITES; i++) if(all(greaterThan(e, uSite[i].xy)) && all(lessThan(e, uSite[i].zw))) bare *= .12;
      vec3 g = lawn(vWp, cov.b * .14 + steep * .06 - .12) * mix(vec3(1.), calm(patchy(gDif, e / uSizes.x) / gMean), .7) * vec3(.5, .59, .72);
      vec3 d = mix(vec3(.1, .05, .021), vec3(.15, .088, .038), fbm(vWp.xz * .4)) * calm(patchy(sDif, e / uSizes.y) / sMean);
      vec3 k = vec3(.24, .2, .165) * (.8 + .4 * fbm(vWp.xz * .3)) * calm(texture2D(pDif, e / uSizes.z).rgb / pMean);
      float hard = smoothstep(.35, .65, cov.r); gHard = hard;
      diffuseColor.rgb = mix(mix(g, d, bare), k, hard);`,
    rough: 'roughnessFactor = mix(.97, .82, hard);',
    bump: `{ vec3 t = mix(mix(patchy(gNor, e / uSizes.x), patchy(sNor, e / uSizes.y), bare), texture2D(pNor, e / uSizes.z).rgb, hard) * 2. - 1.; vec3 a = normalize(cross(vec3(0., 0., 1.), wn)); a.x = abs(a.x); vec3 b = cross(wn, a);
      normal = normalize((viewMatrix * vec4(wn * max(t.z, .2) + (a * t.x + b * t.y) * .8 + (tussocks(vWp.xz, .055) + mounds(vWp.xz) * .35) * (1. - hard) * (1. - bare * .5), 0.)).xyz); }`,
    uniforms: {
      uCover: { value: cover }, uSite: { value: land.sites.length ? land.sites.map((s) => new THREE.Vector4(...s.box)) : [new THREE.Vector4()] }, gDif: { value: grass.dif }, gNor: { value: grass.nor }, sDif: { value: soil.dif }, sNor: { value: soil.nor }, pDif: { value: pave.dif }, pNor: { value: pave.nor },
      ...LAWN_TONES, gMean: { value: grass.mean }, sMean: { value: soil.mean }, pMean: { value: pave.mean }, uBox: { value: new THREE.Vector4(x0, y0, x1, y1) }, uSizes: { value: new THREE.Vector3(grass.size, soil.size, pave.size) },
    },
  })

  /** Grid of ground; cells wholly inside a hole are left to a finer grid. */
  const grid = (ax: number, ay: number, bx: number, by: number, step: number, sink = 0, holes: number[][] = []) => {
    const nx = Math.round((bx - ax) / step), ny = Math.round((by - ay) / step), pos = new Float32Array((nx + 1) * (ny + 1) * 3), nor = new Float32Array(pos.length), index: number[] = []
    const h = (x: number, y: number) => land.height(x, y) - sink
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = ax + i * step, y = ay + j * step, k = (i + j * (nx + 1)) * 3, q = Math.min(step, 2), n = new THREE.Vector3(h(x - q, y) - h(x + q, y), 2 * q, h(x, y + q) - h(x, y - q)).normalize()
      pos.set([x, h(x, y), -y], k)
      nor.set([n.x, n.y, n.z], k)
      if (i === nx || j === ny || holes.some((h) => x >= h[0] && y >= h[1] && x + step <= h[2] && y + step <= h[3])) continue
      const a = i + j * (nx + 1), b = a + 1, c = a + nx + 1, d = c + 1
      index.push(a, b, d, a, d, c)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setIndex(index)
    const m = new THREE.Mesh(g, material)
    m.receiveShadow = true
    group.add(m)
  }
  const fine = [-260, -200, 660, 330], sites = land.sites.map((s) => s.box as number[])
  grid(fine[0], fine[1], fine[2], fine[3], 2, 0, sites)
  for (const s of land.sites) grid(...s.box, s.step)
  grid(x0, y0, x1, y1, 10, 0, [fine, ...sites])
  // Land beyond the map file runs on to the horizon.
  const far = new THREE.Mesh(new THREE.RingGeometry(700, 14000, 96, 24).rotateX(-Math.PI / 2), material)
  far.position.set(120, 2.6, 0)
  far.receiveShadow = true
  group.add(far)
  return group
}

/** The islands: a stone wall in the water, a pale rim, and mown grass that rises gently inside. */
export function buildIslands(park: Park, s: Surfaces) {
  const group = new THREE.Group(), wall = new Mesher(), rim = new Mesher(), pos: number[] = [], nor: number[] = [], index: number[] = [], lamps: THREE.Vector3[] = [], rnd = random(17)
  for (const isle of park.islands) {
    const ring = resample(pairs(isle.ring), 1.2, true), top = isleTop(isle.area), wide = 0.15
    const foot = offset(ring, 0.07), inner = offset(ring, -wide), v = (p: P2[], y: number) => p.map(([a, b]) => at(a, b, y))
    wall.band(v(foot, -0.7), v(ring, top - 0.05), TONE.bank, true)
    // Two thin strips of pale boards run around every island with a dark gap between them.
    const flat = new THREE.Vector3(0, 1, 0), strip = (a: number, b: number, y: number, tone: THREE.Color) => rim.band(v(offset(ring, a), y), v(offset(ring, b), y), tone, true, flat)
    rim.band(v(offset(ring, 0.05), top - 0.07), v(offset(ring, 0.05), top + 0.02), TONE.coping, true)
    strip(0.05, -0.02, top + 0.02, TONE.coping); strip(-0.02, -0.07, top - 0.03, TONE.gap); strip(-0.07, -wide, top + 0.02, TONE.coping)
    const base = pos.length / 3, count = isle.verts.length / 3, n = Array.from({ length: count }, () => new THREE.Vector3())
    for (let i = 0; i < count; i++) pos.push(isle.verts[i * 3], top - 0.03 + isle.verts[i * 3 + 2], -isle.verts[i * 3 + 1])
    for (let i = 0; i < isle.faces.length; i += 3) {
      const [a, b, c] = isle.faces.slice(i, i + 3), p = (k: number) => new THREE.Vector3().fromArray(pos, (base + k) * 3), m = p(b).sub(p(a)).cross(p(c).sub(p(a)))
      for (const k of [a, b, c]) n[k].add(m)
      index.push(base + a, base + b, base + c)
    }
    for (const m of n) { m.normalize(); nor.push(m.x, m.y, m.z) }
    // Small white garden lamps stand along the edge of the larger islands.
    if (isle.area > 60) for (let i = 9; i < inner.length; i += 24 + Math.floor(rnd() * 16)) lamps.push(at(inner[i][0], inner[i][1], top))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3))
  g.setIndex(index)
  const turf = s.skin('grass'), grass = new THREE.Mesh(g, real(new THREE.MeshStandardMaterial({ roughness: 0.96 }), {
    shine: '.03', canopy: '.3',
    head: `uniform sampler2D gDif, gNor; uniform vec3 gMean; uniform float gSize; ${LAWN} ${CALM}`,
    color: `vec2 e = vec2(vWp.x, -vWp.z) / gSize;
      diffuseColor.rgb = lawn(vWp, dryness(vWp)) * mix(vec3(1.), calm(texture2D(gDif, e).rgb / gMean), .7 - .45 * mown(vWp)) * vec3(.88, .86, .9);`,
    bump: '{ vec3 t = texture2D(gNor, e).xyz * 2. - 1.; normal = normalize((viewMatrix * vec4(wn * max(t.z, .2) + vec3(t.x, 0., -t.y) * .8 + tussocks(vWp.xz, .07) + mounds(vWp.xz), 0.)).xyz); }',
    uniforms: { ...LAWN_TONES, gDif: { value: turf.dif }, gNor: { value: turf.nor }, gMean: { value: turf.mean }, gSize: { value: turf.size } },
  }))
  grass.castShadow = grass.receiveShadow = true
  group.add(grass)
  group.add(wall.mesh(s.material('concrete', { bump: 1.2, macro: 0.6, stain: 0.7, shine: 0.4, patch: {
    // Pale where the sun dries it, brown and green with algae further down, black at the waterline.
    color: `float run = dot(vWp, skT), up = vWp.y + (vnoise(vec2(run * 1.1, 2.)) - .5) * .16 + (vnoise(vec2(run * 5.3, vWp.y * 4.)) - .5) * .1, wetline = 1. - smoothstep(.02, .13, up);
      // Ribbed sheet piles, mostly under green moss, with bare brown stretches and rust that bleeds from the joints.
      float own = hash1(vec2(floor(run / .84), 3.1)), fleck = vnoise(vec2(run * 5., vWp.y * 7.)) - .5;
      float moss = smoothstep(.2, .5, vnoise(vec2(run * .42, vWp.y * .8 + 7.)) + fleck * .3), rust = smoothstep(.62, .82, vnoise(vec2(run * .4 + 31., vWp.y * .7 + 3.)) + fleck * .35);
      vec3 coat = mix(vec3(.8), vec3(.46, .74, .56), moss); coat = mix(coat, vec3(1.05, .5, .6), rust * .7);
      diffuseColor.rgb *= coat * (.92 + .16 * own) * (.985 + .03 * cos(run * 15.));
      diffuseColor.rgb *= mix(vec3(.5, .52, .42), vec3(1.), smoothstep(.04, .26, up)) * mix(1., .4, wetline);`,
    rough: 'roughnessFactor = mix(roughnessFactor, .32, wetline);',
    bump: 'normal = normalize(normal + (viewMatrix * vec4(skT * sin(run * 15.) * .09, 0.)).xyz);',
  } })))
  group.add(rim.mesh(s.material('concrete', { macro: 0.5, stain: 0.2, bump: 0.7 })))
  return { group, lamps }
}

/** Walkway around the lake, on a wall, with a pale edge towards the water. */
export function buildShore(land: Land, s: Surfaces) {
  const ring = resample(pairs(land.park.lake), 2.5, true), group = new THREE.Group(), deck = new Mesher(), stone = new Mesher(), edge = new Mesher(), wall = new Mesher(), brick = new Mesher(), v = (p: P2[], y: number) => p.map(([a, b]) => at(a, b, y))
  const front = offset(ring, -0.35), back = offset(ring, 4.1), up = new THREE.Vector3(0, 1, 0)
  // Outlines run anticlockwise on the map, so seen from the water they run right to left.
  const face = (m: Mesher, low: THREE.Vector3[], high: THREE.Vector3[], c: THREE.Color) => m.band([...low].reverse(), [...high].reverse(), c, true)
  face(wall, v(offset(ring, 0.2), -0.8), v(offset(ring, 0.3), 1), TONE.stone)
  // In front of the theatre the edge is a low wall of the same orange brick.
  const low = v(front, 0.82), high = v(front, 1.17), foot = v(front, 0.2), red = new THREE.Color(0.31, 0.085, 0.042)
  ring.forEach(([x, y], i) => { const j = (i + 1) % ring.length, b = x > 412 && y > 31 && y < 96; (b ? brick : edge).quad((b ? foot : low)[j], (b ? foot : low)[i], high[i], high[j], b ? red : TONE.fascia) })
  // Stone paving along the water, planks behind it.
  const seam = offset(ring, 1)
  stone.band(v(front, 1.17), v(seam, 1.17), TONE.paver, true, up)
  deck.band(v(seam, 1.165), v(back, 1.165), TONE.deck, true, up)
  edge.band(v(back, 1.165), v(back, 1.34), TONE.coping, true)
  edge.band(v(back, 1.34), v(offset(ring, 4.35), 1.34), TONE.coping, true, up)
  group.add(wall.mesh(s.material('riverstone', { macro: 0.5, stain: 0.6, side: THREE.DoubleSide })))
  group.add(edge.mesh(s.material('concrete', { macro: 0.4, stain: 0.3, side: THREE.DoubleSide })))
  group.add(brick.mesh(s.material('brick', { macro: 0.4, side: THREE.DoubleSide })))
  group.add(stone.mesh(s.material('pavers', { size: 2.4, macro: 0.4, shine: 0.2, side: THREE.DoubleSide })))
  group.add(deck.mesh(s.material('oldwood', { macro: 0.35, rough: 0.9, shine: 0.18, side: THREE.DoubleSide })))
  return { group, ring }
}

export function buildRoads(land: Land, s: Surfaces) {
  const group = new THREE.Group(), road = new Mesher(), path = new Mesher(), line = new Mesher(), kerb = new Mesher(), up = new THREE.Vector3(0, 1, 0)
  const lay = (m: Mesher, pts: P2[], a: number, b: number, lift: number, color: THREE.Color) => {
    const side = (d: number) => pts.map((p, i): THREE.Vector3 => {
      const q = pts[Math.max(0, i - 1)], r = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1, x = p[0] - (r[1] - q[1]) / l * d, y = p[1] + (r[0] - q[0]) / l * d
      return at(x, y, Math.max(land.height(x, y), 0.9) + lift)
    })
    m.band(side(Math.max(a, b)), side(Math.min(a, b)), color, false, up)
  }
  const roads = land.park.roads.map((r) => ({ h: r.width / 2, raw: pairs(r.pts) })).filter((r) => r.raw.some(([x, y]) => x > -1000 && x < 1240 && Math.abs(y) < 600)).map((r) => ({ h: r.h, pts: resample(r.raw, 4) }))
  // Which road covers a spot: every road marks the cells of 8 m that it touches.
  const cells = new Map<string, [road: number, x: number, y: number, h: number][]>(), cell = (x: number, y: number) => `${Math.floor(x / 8)},${Math.floor(y / 8)}`
  roads.forEach(({ h, pts }, i) => { for (const [x, y] of pts) for (const dx of [-8, 0, 8]) for (const dy of [-8, 0, 8]) { const id = cell(x + dx, y + dy), list = cells.get(id) ?? []; list.push([i, x, y, h]); cells.set(id, list) } })
  const crossed = (i: number, x: number, y: number) => (cells.get(cell(x, y)) ?? []).some(([j, a, b, h]) => j !== i && Math.hypot(x - a, y - b) < h + 0.6)
  roads.forEach(({ h, pts }, i) => {
    lay(road, pts, -h, h, 0.06, TONE.asphalt)
    if (h < 2.5) return
    // Kerbs and edge lines stop where another road joins.
    for (const side of [-1, 1]) {
      let run: P2[] = []
      const flush = () => {
        if (run.length > 2) { const d = side < 0 ? -h : h; lay(line, run, d - side * 0.37, d - side * 0.25, 0.075, TONE.line); lay(kerb, run, d, d + side * 0.18, 0.2, TONE.coping) }
        run = []
      }
      pts.forEach((p, j) => {
        const q = pts[Math.max(0, j - 1)], r = pts[Math.min(pts.length - 1, j + 1)], l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1
        if (crossed(i, p[0] - (r[1] - q[1]) / l * h * side, p[1] + (r[0] - q[0]) / l * h * side)) flush()
        else run.push(p)
      })
      flush()
    }
  })
  // The walkway around the lake has a model of its own.
  const lake = pairs(land.park.lake), onShore = (pts: P2[]) => pts.filter(([x, y]) => lake.some(([a, b], i) => { const [c, d] = lake[(i + 1) % lake.length], l = (c - a) ** 2 + (d - b) ** 2 || 1, t = clamp(((x - a) * (c - a) + (y - b) * (d - b)) / l); return Math.hypot(x - a - t * (c - a), y - b - t * (d - b)) < 7 })).length > pts.length * 0.6
  // Places shaped by hand have their own paving.
  const shaped = ([x, y]: P2) => land.sites.some(({ box: b }) => x > b[0] && y > b[1] && x < b[2] && y < b[3])
  for (const p of land.park.paths) if (!p.bridge && !onShore(pairs(p.pts))) {
    let run: P2[] = []
    const flush = () => { if (run.length > 1) lay(path, run, -1.1, 1.1, 0.05, TONE.paving); run = [] }
    for (const q of resample(pairs(p.pts), 3)) if (shaped(q)) flush(); else run.push(q)
    flush()
  }
  group.add(road.mesh(s.material('asphalt', { macro: 0.5, rough: 0.95, loose: true, shine: 0.35 }), false))
  group.add(path.mesh(s.material('pavers', { macro: 0.45 }), false))
  group.add(line.mesh(s.plain(0.7), false))
  group.add(kerb.mesh(s.material('concrete', { macro: 0.4 }), false))
  return group
}

/**
 * Slopes of small wind waves as a repeating picture. Blue and alpha hold the
 * squares, so a smaller copy still knows how rough the water inside it is.
 */
function ripples(n = 512) {
  const rnd = random(8), waves = Array.from({ length: 110 }, () => {
    const len = 5 * 2 ** (rnd() * 4.7), turn = (rnd() + rnd() + rnd() - 1.5) * 2.3, kx = Math.round(Math.cos(turn) * len), ky = Math.round(Math.sin(turn) * len)
    return { kx, ky, a: 1 / Math.max(1, Math.hypot(kx, ky)) ** 0.22, p: rnd() * Math.PI * 2 }
  })
  const slope = new Float32Array(n * n * 2), data = new Uint16Array(n * n * 4)
  let sum = 0
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let sx = 0, sy = 0
    for (const w of waves) { const c = Math.cos((w.kx * x + w.ky * y) / n * Math.PI * 2 + w.p) * w.a, l = Math.hypot(w.kx, w.ky) || 1; sx += c * w.kx / l; sy += c * w.ky / l }
    slope[(x + y * n) * 2] = sx; slope[(x + y * n) * 2 + 1] = sy
    sum += sx * sx + sy * sy
  }
  const k = 1 / Math.sqrt(sum / (n * n) / 2), half = THREE.DataUtils.toHalfFloat
  for (let i = 0; i < n * n; i++) { const sx = slope[i * 2] * k, sy = slope[i * 2 + 1] * k; data.set([half(sx), half(sy), half(sx * sx), half(sy * sy)], i * 4) }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

/** Water in a light breeze, fitted so that colour and contrast at four scales equal those of the reference photo. `uRough` is the average slope of the waves. */
export const WATER = {
  uRough: { value: 0.0787 }, uBody: { value: new THREE.Color(0.0905, 0.0786, 0.0197) },
  /** share of waves of about 40, 15 and 120 cm, and of ripples too small to see one by one */
  uWaves: { value: new THREE.Vector4(0.5097, 0.4854, 0, 0.7564) },
  /** roughness of calm streaks, of gusts, and of the western end */
  uGust: { value: new THREE.Vector3(0.9587, 1.2786, 1.667) },
}

/**
 * Colours of lawn and water for a height of the sun. The fit to the reference
 * photo holds for its low red sun; under a high sun they follow photographs
 * taken in the middle of the day, where dry grass is straw instead of rust and
 * the lake a dull green.
 */
const LOW = { green: LAWN_TONES.uGreen.value.clone(), olive: LAWN_TONES.uOlive.value.clone(), straw: LAWN_TONES.uStraw.value.clone(), mown: LAWN_TONES.uMownTone.value.clone(), body: WATER.uBody.value.clone() }
const HIGH = { green: new THREE.Color(0.076, 0.112, 0.024), olive: new THREE.Color(0.128, 0.142, 0.043), straw: new THREE.Color(0.235, 0.19, 0.086), mown: new THREE.Color(1, 1, 1), body: new THREE.Color(0.03, 0.041, 0.021) }
export function toneFor(sunEl: number) {
  const u = LEAF.uLeafDay.value = smooth(10, 24, sunEl), mix = (to: THREE.Color, k: keyof typeof LOW) => to.lerpColors(LOW[k], HIGH[k], u)
  mix(LAWN_TONES.uGreen.value, 'green'); mix(LAWN_TONES.uOlive.value, 'olive'); mix(LAWN_TONES.uStraw.value, 'straw'); mix(LAWN_TONES.uMownTone.value, 'mown'); mix(WATER.uBody.value, 'body')
}

/** One sheet of water at height 0. The ground hides it wherever there is no lake. */
export function buildWater(land: Land) {
  const [x0, y0, x1, y1] = land.park.land, m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateX(-Math.PI / 2), waterSkin(WATER))
  m.position.set((x0 + x1) / 2, 0, -(y0 + y1) / 2)
  m.receiveShadow = true
  return m
}

const waves = { map: null as THREE.Texture | null }
/** Rippled water that mirrors the scene at the height `uMirrorLevel`. */
export function waterSkin(set: typeof WATER) {
  waves.map ??= ripples()
  return real(new THREE.MeshStandardMaterial({ roughness: 1, color: 0xffffff }), {
    shine: '0.', soak: 0.45,
    head: `uniform sampler2D uMirrorMap, uRipple, uSkyMap; uniform mat4 uMirrorMatrix; uniform float uRough; uniform vec3 uBody, uGust; uniform vec4 uWaves;
      /** xy: slope of the surface. zw: how much it still varies within this pixel. */
      vec4 slope(vec2 p, float t){
        // Gusts leave calmer streaks between ruffled water.
        // The breeze blows west and has built the highest ripples there.
        float puff = fbm(vec2(p.x * .018 - t * .012, p.y * .045)), gust = uRough * mix(uGust.x, uGust.y, smoothstep(.28, .68, puff * .75 + .25 * vnoise(p * vec2(.11, .23) + t * .05))) * mix(uGust.z, .92, smoothstep(-10., 130., p.x));
        // Trees shelter the water along the north-east shore; it lies calm and mirrors them.
        gust *= 1. - .72 * smoothstep(96., 138., -p.y) * smoothstep(190., 290., p.x);
        // So do those along the south shore, whose outline this follows roughly.
        float south = 12. + 28. * (1. - smoothstep(-35., 22., p.x)) - 13. * smoothstep(120., 190., p.x) + 20. * smoothstep(270., 320., p.x);
        gust *= 1. - .5 * (1. - smoothstep(12., 38., -p.y - south));
        vec4 a = texture2D(uRipple, (p + vec2(t * .55, t * .1)) / 4.3), b = texture2D(uRipple, (vec2(p.y, -p.x) + vec2(t * .3, -t * .26)) / 1.7 + .37), c = texture2D(uRipple, (p - vec2(t * .8, t * .22)) / 12.7 + .11);
        b = vec4(-b.y, b.x, b.w, b.z);
        vec4 w = uWaves;
        return vec4((a.xy * w.x + b.xy * w.y + c.xy * w.z) * gust, ((a.zw - a.xy * a.xy) * w.x * w.x + (b.zw - b.xy * b.xy) * w.y * w.y + (c.zw - c.xy * c.xy) * w.z * w.z + w.w * w.w) * gust * gust);
      }`,
    color: 'float mud = fbm(vWp.xz * .017) * .6 + .7; diffuseColor.rgb = uBody * mud;',
    final: `{
      vec3 v = normalize(cameraPosition - vWp); float far = distance(cameraPosition, vWp);
      vec4 s = slope(vWp.xz, uTime); vec2 vary = max(s.zw, vec2(2e-6)), h = normalize(v.xz + 1e-6);
      float along = sqrt(dot(vary, h * h)), across = sqrt(dot(vary, h.yx * h.yx));
      // Average over the waves inside this pixel. A face counts for as much as the eye sees of it, and what it mirrors
      // counts for as much as it reflects: faces that lean away reflect most, and they show the bright sky low down.
      float cut = length(v.xz), nv = v.y - dot(s.xy, v.xz), seen = 1e-5, f = 0., lean = 0.;
      for(int k = -2; k < 3; k++){
        float lift = float(k) * .8 * along, face = max(nv + lift * cut, 0.) * exp(-.32 * float(k * k)), back = face * (.02 + .98 * pow(1. - min(1., max(nv + lift * cut, 0.)), 5.));
        seen += face; f += back; lean += back * lift;
      }
      lean /= max(f, 1e-6); f /= seen;
      vec3 n = normalize(vec3(-s.x + h.x * lean, 1., -s.y + h.y * lean));
      vec3 r = reflect(-v, n), r2 = reflect(-v, normalize(n + vec3(h.x, 0., h.y) * along)), r3 = reflect(-v, normalize(n + vec3(-h.y, 0., h.x) * across));
      r.y = max(r.y, .003); r2.y = max(r2.y, .003); r3.y = max(r3.y, .003);
      // Follow the mirrored ray to where shores and trees stand and look that point up in the mirrored view.
      float reach = mix(26., 120., smoothstep(20., 260., far));
      vec4 q = uMirrorMatrix * vec4(vWp + r * reach, 1.), q2 = uMirrorMatrix * vec4(vWp + r2 * reach, 1.), q3 = uMirrorMatrix * vec4(vWp + r3 * reach, 1.);
      vec2 uv = q.xy / q.w, e2 = (q2.xy / q2.w - uv) * 1.7, e3 = (q3.xy / q3.w - uv) * 1.7;
      vec3 m = textureGrad(uMirrorMap, clamp(uv, .002, .998), e3, e2).rgb;
      vec2 out2 = max(vec2(0.), abs(uv - .5) - .47) * 30.; m = mix(m, textureLod(uSkyMap, skyUv(r), 0.).rgb, clamp(max(out2.x, out2.y), 0., 1.));
      // Sunlight: the share of wave faces that lean exactly right to send it to the eye.
      vec3 hv = normalize(v + uSunDir); vec2 want = -hv.xz / max(hv.y, .02) - s.xy, wide = vary + 2.4e-5;
      float faces = exp(-.5 * dot(want * want, 1. / wide)) / (6.2832 * sqrt(wide.x * wide.y)), fs = .02 + .98 * pow(1. - max(dot(hv, v), 0.), 5.);
      vec3 sparkle = uSunLight * faces * fs / (4. * max(v.y, .03) * pow(max(hv.y, .1), 4.)) * step(0., uSunDir.y);
      gl_FragColor.rgb = gl_FragColor.rgb * (1. - f) + m * f + sparkle; }`,
    uniforms: { uRipple: { value: waves.map }, uMirrorMap: L.uMirrorMap, uMirrorMatrix: L.uMirrorMatrix, uSkyMap: L.uSkyMap, ...set },
  })
}

export { SKY_UV }
