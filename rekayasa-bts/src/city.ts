import * as THREE from 'three'
import { CITY_COLOR, CITY_HEAD, facingUp } from '../../film/src/engine/city'
import { depthTwin, extend } from '../../film/src/engine/shared'
import type { Pack } from './data'

/**
 * Towers around Senayan and Sudirman: curtain walls, ribbon windows or framed
 * windows, chosen by the building's seed. Low buildings keep the film's shader.
 */
const TOWER = /* glsl */ `
  float family = fract(seed * .3183), fh = 3.9; float nf = max(1., floor(H / fh + .3)); fh = H / nf;
  float nb = max(1., floor(L / (family < .5 ? 1.55 : 3.1) + .5)); vec2 g = vec2(st.x / L * nb, st.y / fh), id = floor(g), w = max(fwidth(g), 1e-4);
  float near = 1. - smoothstep(.35, 1.1, max(w.x, w.y));
  vec3 tint = r2 < .38 ? vec3(.52,.66,.76) : r2 < .60 ? vec3(.47,.63,.62) : r2 < .74 ? vec3(.68,.60,.50) : vec3(.62,.66,.70);
  vec3 solid = r3 < .4 ? vec3(.74,.72,.67) : r3 < .66 ? vec3(.56,.55,.53) : r3 < .9 ? vec3(.80,.80,.79) : vec3(.50,.40,.33);
  float win, frame = 0.;
  if(family < .5){
    // Curtain wall: thin posts, and a darker band that hides each floor slab.
    win = .92 * (1. - fill(g.x, .0, .07, w.x)); frame = fill(g.y, .0, .26, w.y); solid = tint * .7;
  } else if(family < .78){
    win = fill(g.y, .30, .84, w.y) * (1. - .7 * fill(g.x, .0, .06, w.x));
  } else {
    win = fill(g.x, .14, .86, w.x) * fill(g.y, .22, .86, w.y);
    solid *= 1. - .4 * fill(g.y, .0, .1, w.y);
  }
  solid *= .84 + .3 * grime; tint *= mix(1., .86 + .28 * hash1(id + seed), near);
  diffuseColor.rgb = mix(solid, tint * (1. - .35 * frame), win);
  glass = win; metal = win * .62 * (1. - .4 * frame);
  float busy = family < .78 ? .5 : .6, on = step(1. - uWindows * busy, hash1(id * 1.31 + seed)) * step(.12, hash1(vec2(id.y, seed)));
  on = mix(uWindows * busy * .88, on, near);
  float t = hash1(id + seed * .3); vec3 lc = t < .55 ? vec3(1.,.78,.5) : t < .9 ? vec3(.92,.95,1.) : vec3(1.,.62,.32);
  lit = win * on * (1. - .7 * frame); litCol = mix(vec3(1.,.82,.6) * .42, lc * (.3 + .5 * hash1(id + 5.)), near);
  // A lit line around the crown, as on most of these towers.
  float crown = smoothstep(H - 3.2, H - 2.4, st.y) * step(.45, r4) * step(70., H); lit = max(lit, crown * .9); litCol = mix(litCol, r4 > .8 ? vec3(.55,.35,1.) : vec3(1.,.9,.75), crown);
`
/** Flat roofs: sheet metal on halls, slabs with plant and tanks on the rest. `st` runs along the longest wall. */
const FLAT_ROOF = /* glsl */ `} else {
  float n = fbm(vWp.xz * .5 + seed), stain = smoothstep(.5, .78, fbm(vWp.xz * .11 + seed)); vec2 w = max(fwidth(st), 1e-4); vec3 c;
  if(use == 4.){
    vec3 sheet = r1 < .42 ? vec3(.50,.51,.52) : r1 < .6 ? vec3(.33,.40,.47) : r1 < .74 ? vec3(.42,.31,.26) : r1 < .92 ? vec3(.60,.60,.59) : vec3(.33,.41,.36);
    c = sheet * (.84 + .22 * n) * (1. - .16 * stain);
    c *= 1. - .22 * fill(st.x / 1.1, .0, .22, w.x / 1.1); c *= 1. - .16 * fill(st.y / 14., .0, .03, w.y / 14.);
    c = mix(c, vec3(.62,.66,.68), .55 * fill(st.x / 11., .46, .55, w.x / 11.) * fill(st.y / 14., .15, .85, w.y / 14.) * step(.35, r2));
  } else {
    c = mix(vec3(.40,.39,.37), use > 1.5 ? vec3(.50,.50,.49) : vec3(.34,.37,.35), r3) * (.74 + .4 * n) * (1. - .3 * stain);
    c *= 1. - .22 * fill(st.x / 4.6, .0, .03, w.x / 4.6) - .22 * fill(st.y / 4.6, .0, .03, w.y / 4.6);
    // Air conditioners, tanks and stair heads: a light top with a short shadow beside it.
    vec2 cell = floor(st / 7.5), q = fract(st / 7.5) - .5, o = vec2(hash1(cell + seed), hash1(cell + seed + 4.7)) * .4 - .2, half_ = vec2(.10 + .16 * hash1(cell + 2.), .08 + .13 * hash1(cell + 6.));
    float has = step(.52, hash1(cell * 1.7 + seed)), soft = max(w.x, w.y) / 7.5;
    vec2 e = abs(q - o) - half_, sh = abs(q - o - vec2(.05, -.05)) - half_;
    c *= 1. - .5 * has * (1. - smoothstep(-soft, soft, max(sh.x, sh.y))); c = mix(c, hash1(cell + 11.) < .7 ? vec3(.60,.60,.59) : vec3(.24,.34,.46), has * (1. - smoothstep(-soft, soft, max(e.x, e.y))));
  }
  diffuseColor.rgb = c;
}`
const swap = (text: string, from: string, to: string) => {
  if (!text.includes(from)) throw new Error(`The film's city shader changed near "${from.slice(0, 40)}"`)
  return text.replace(from, to)
}
const LOW = 'if(surf < .5){\n  vec3 c = wallTone(r1, use);', TAIL = CITY_COLOR.slice(CITY_COLOR.lastIndexOf('} else {'))
const COLOR = [[LOW, `if(surf < .5 && use == 3.){\n${TOWER}\n} else ${LOW}`], [TAIL, FLAT_ROOF], ['roofTone(r1) * (.72 + .6 * r2)', 'roofTone(r1) * vec3(.80, .90, 1.02) * (.62 + .62 * r2)']]
  .reduce((text, [from, to]) => swap(text, from, to), CITY_COLOR)
/** Share of a pixel, `w` cells wide around `x`, that falls between a and b of a repeating cell. */
const FILL = 'float fill(float x, float a, float b, float w){ vec2 e = x + vec2(-.5, .5) * w; vec2 i = floor(e) * (b - a) + clamp(fract(e) - a, 0., b - a); return (i.y - i.x) / w; }'

function material(s: { vertexHead: string; vertex: string; normal?: string; uniforms?: Record<string, THREE.IUniform> }) {
  const m = extend(new THREE.MeshStandardMaterial({ roughness: 0.86, side: THREE.DoubleSide, envMapIntensity: 0.9 }), {
    ...s, head: `float metal = 0.;\n${FILL}\n${CITY_HEAD}`, color: COLOR,
    rough: 'roughnessFactor = mix(roughnessFactor, .1, glass);',
    glow: 'totalEmissiveRadiance += litCol * lit * uWindows * 1.25;',
  })
  const before = m.onBeforeCompile
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metal;')
  }
  return m
}

// ---- houses -------------------------------------------------------------------
/** Each corner of the one shared house: part, position along that part, 0 low or 1 high, which side. */
const HOUSE_HEAD = /* glsl */ `
attribute vec4 aC, iS, iK; attribute vec2 iP;
varying vec4 vUv4; varying vec2 vKind;
void house(out vec3 at, out vec3 out_, out vec4 uv, out vec2 kind){
  float h = iS.x * .1, a = iS.y * .1, b = iS.z * .1, turn = iS.w * .01227185, roof = mod(iK.x, 4.), use = floor(iK.x / 4. + .01), seed = iK.y * 39. + 7.;
  float flat_ = step(2.5, roof), over = min(.7, b * .25) * (1. - flat_), pitch = (.5 + mod(seed * 13., 10.) * .014) * (1. - flat_);
  float A = a + over, B = b + over, eave = h - over * pitch * .6, top = eave + B * pitch, rise = top - eave;
  float ridge = roof < 1.5 ? max(a - b, .05) : A, surf = 0., L; vec3 p, n; vec2 st;
  if(aC.x < .5){ p = vec3(aC.y * a, aC.z * h, aC.w * b); n = vec3(0., 0., aC.w); L = 2. * a; st = vec2((aC.y * .5 + .5) * L, p.y); }
  else if(aC.x < 1.5){ p = vec3(aC.w * a, aC.z * h, aC.y * b); n = vec3(aC.w, 0., 0.); L = 2. * b; st = vec2((aC.y * .5 + .5) * L, p.y); }
  else if(aC.x < 2.5){
    float sl = length(vec2(B, rise)); L = 2. * A; surf = flat_ > .5 ? 2. : 1.;
    p = aC.z < .5 ? vec3(aC.y * A, eave, aC.w * B) : vec3(aC.y * ridge, top, 0.); n = vec3(0., B / sl, aC.w * rise / sl); st = vec2(p.x, aC.z * sl);
  } else if(roof < 1.5){
    float run = A - ridge, sl = length(vec2(run, rise)); L = 2. * B; surf = 1.;
    p = aC.z < .5 ? vec3(aC.w * A, eave, aC.y * B) : vec3(aC.w * ridge, top, 0.); n = vec3(aC.w * rise / sl, run / sl, 0.); st = vec2(aC.y * B, aC.z * sl);
  } else {
    L = 2. * b; p = aC.z < .5 ? vec3(aC.w * a, h, aC.y * b) : vec3(aC.w * a, max(top - .15, h), 0.); n = vec3(aC.w, 0., 0.); st = vec2((aC.y * .5 + .5) * L, p.y);
  }
  vec2 u = vec2(cos(turn), sin(turn)), v = vec2(-u.y, u.x);
  at = vec3(iP.x * .25 + u.x * p.x + v.x * p.z, p.y, iP.y * .25 + u.y * p.x + v.y * p.z);
  out_ = vec3(u.x * n.x + v.x * n.z, n.y, u.y * n.x + v.y * n.z);
  uv = vec4(st, h, L); kind = vec2(surf + 8. * use, seed);
}`

/** Corners and faces of the shared house, wound so the outside is the front. */
function houseShape() {
  const c: number[] = [], idx: number[] = []
  const add = (rows: number[][]) => { const b = c.length / 4; c.push(...rows.flat()); return b }
  for (const f of [1, -1]) {
    // Which way a face winds depends on the axis it looks along.
    const quad = (part: number, flip: boolean) => {
      const b = add([[part, -1, 0, f], [part, 1, 0, f], [part, 1, 1, f], [part, -1, 1, f]])
      idx.push(...(flip ? [b, b + 2, b + 1, b, b + 3, b + 2] : [b, b + 1, b + 2, b, b + 2, b + 3]))
    }
    quad(0, f < 0)
    quad(1, f > 0)
    quad(2, f < 0)
    const b = add([[3, -1, 0, f], [3, 1, 0, f], [3, 0, 1, f]])
    idx.push(...(f > 0 ? [b, b + 2, b + 1] : [b, b + 1, b + 2]))
  }
  return { corners: new Float32Array(c), index: new Uint16Array(idx) }
}

export interface Houses { group: THREE.Group; /** draw fewer of the small ones in tiles far from the camera */ thin(eye: THREE.Vector3, near: number): void }

/** Pitched-roof houses: one shared shape, twelve bytes per house, one mesh per map tile. */
export function buildHouses(pack: Pack, keep: (x: number, z: number) => boolean = () => true): Houses {
  const raw = pack.bytes('houses'), tiles = pack.ints('houseTiles'), size = pack.info.tile, shape = houseShape()
  const corners = new THREE.BufferAttribute(shape.corners, 4), index = new THREE.BufferAttribute(shape.index, 1)
  const look = material({
    vertexHead: HOUSE_HEAD, normal: 'vec3 hAt, hN; vec4 hUv; vec2 hKind; house(hAt, hN, hUv, hKind); objectNormal = hN;',
    vertex: 'transformed = hAt; vUv4 = hUv; vKind = hKind;',
  })
  const depth = depthTwin({ vertexHead: HOUSE_HEAD, vertex: 'vec3 hAt, hN; vec4 hUv; vec2 hKind; house(hAt, hN, hUv, hKind); transformed = hAt;' })
  depth.side = THREE.DoubleSide
  const group = new THREE.Group(), all: { g: THREE.InstancedBufferGeometry; x: number; z: number; count: number }[] = []
  for (let i = 0; i < tiles.length; i += 4) {
    const cx = (tiles[i] + 0.5) * size, cz = -(tiles[i + 1] + 0.5) * size, first = tiles[i + 2], count = tiles[i + 3]
    if (!keep(cx, cz)) continue
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', corners)
    g.setAttribute('aC', corners)
    g.setIndex(index)
    const part = raw.slice(first * 12, (first + count) * 12), s = new THREE.InstancedInterleavedBuffer(new Int16Array(part.buffer), 6), b = new THREE.InstancedInterleavedBuffer(part, 12)
    g.setAttribute('iP', new THREE.InterleavedBufferAttribute(s, 2, 0))
    g.setAttribute('iS', new THREE.InterleavedBufferAttribute(b, 4, 4))
    g.setAttribute('iK', new THREE.InterleavedBufferAttribute(b, 4, 8))
    g.instanceCount = count
    all.push({ g, x: cx, z: cz, count })
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 6, cz), size * 0.75 + 20)
    const mesh = new THREE.Mesh(g, look)
    mesh.customDepthMaterial = depth
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  group.name = 'rumah'
  return {
    group,
    thin(eye, near) {
      for (const t of all) {
        const d = Math.hypot(eye.x - t.x, eye.y, eye.z - t.z)
        t.g.instanceCount = Math.ceil(t.count * THREE.MathUtils.clamp((near / d) ** 1.1, 0.16, 1))
      }
    },
  }
}

// ---- every other outline --------------------------------------------------------
const FLAT = 2
/** Walls, a flat roof and, on towers, a plant room, built straight into compact arrays. */
class Blocks {
  private at = 0
  private tri = 0
  readonly pos: Float32Array
  readonly nor: Int8Array
  readonly uv: Uint16Array
  readonly kin: Uint16Array
  readonly idx: Uint32Array

  constructor(vertices: number, triangles: number) {
    this.pos = new Float32Array(vertices * 3)
    this.nor = new Int8Array(vertices * 4)
    this.uv = new Uint16Array(vertices * 4)
    this.kin = new Uint16Array(vertices * 2)
    this.idx = new Uint32Array(triangles * 3)
  }

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, h: number, l: number, kind: number, seed: number) {
    const i = this.at++
    this.pos.set([x, y, z], i * 3)
    this.nor.set([nx * 127, ny * 127, nz * 127], i * 4)
    this.uv.set([u * 32, v * 32, h * 32, l * 32], i * 4)
    this.kin.set([kind, seed], i * 2)
    return i
  }

  prism(ring: THREE.Vector2[], faces: number[][], y0: number, y1: number, use: number, seed: number) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length], dx = q.x - p.x, dz = q.y - p.y, len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len, h = y1 - y0
      const a = this.vertex(p.x, y0, p.y, nx, 0, nz, 0, 0, h, len, 8 * use, seed)
      this.vertex(q.x, y0, q.y, nx, 0, nz, len, 0, h, len, 8 * use, seed)
      this.vertex(q.x, y1, q.y, nx, 0, nz, len, h, h, len, 8 * use, seed)
      this.vertex(p.x, y1, p.y, nx, 0, nz, 0, h, h, len, 8 * use, seed)
      this.idx.set([a, a + 2, a + 1, a, a + 3, a + 2], this.tri)
      this.tri += 6
    }
    // The roof is measured along the longest wall, so its seams follow the building.
    const y = y1 - Math.min(0.7, (y1 - y0) * 0.12), b = this.at
    let u = new THREE.Vector2(1, 0), best = 0
    ring.forEach((p, i) => { const d = ring[(i + 1) % ring.length].clone().sub(p); if (d.length() > best) { best = d.length(); u = d.normalize() } })
    const s = ring.map((p) => p.x * u.x + p.y * u.y), t = ring.map((p) => p.y * u.x - p.x * u.y), s0 = Math.min(...s), t0 = Math.min(...t)
    ring.forEach((p, i) => this.vertex(p.x, y, p.y, 0, 1, 0, s[i] - s0, t[i] - t0, y1 - y0, 0, FLAT + 8 * use, seed))
    for (const f of faces) { this.idx.set([b + f[0], b + f[1], b + f[2]], this.tri); this.tri += 3 }
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 4, true))
    g.setAttribute('aUv', new THREE.BufferAttribute(this.uv, 4))
    g.setAttribute('aKind', new THREE.BufferAttribute(this.kin, 2))
    g.setIndex(new THREE.BufferAttribute(this.idx, 1))
    g.computeBoundingSphere()
    return g
  }
}

export interface Beacon { x: number; y: number; z: number }

export function buildBlocks(pack: Pack) {
  const stream = pack.shorts('blocks'), tiles = pack.ints('blockTiles'), unit = pack.info.unit
  const look = material({ vertexHead: 'attribute vec4 aUv; attribute vec2 aKind; varying vec4 vUv4; varying vec2 vKind;', vertex: 'vUv4 = aUv * .03125; vKind = aKind;' })
  const group = new THREE.Group(), beacons: Beacon[] = []
  for (let t = 0; t < tiles.length; t += 4) {
    const list: { ring: THREE.Vector2[]; faces: number[][]; h: number; use: number; seed: number; top: THREE.Vector2[] | null }[] = []
    let at = tiles[t + 2], vertices = 0, triangles = 0
    for (let k = 0; k < tiles[t + 3]; k++) {
      const h = stream[at] / 10, use = stream[at + 1], seed = stream[at + 2], n = stream[at + 3], ring: THREE.Vector2[] = []
      at += 4
      for (let i = 0; i < n; i++, at += 2) ring.push(new THREE.Vector2(stream[at] * unit, stream[at + 1] * unit))
      const faces = facingUp(ring), c = ring.reduce((s, p) => s.addScaledVector(p, 1 / n), new THREE.Vector2())
      const reach = Math.min(...ring.map((p) => p.distanceTo(c))), tall = h > 45 && reach > 7
      const top = tall ? ring.map((p) => p.clone().lerp(c, 0.42)) : null
      if (h > 60) beacons.push({ x: c.x, y: h + (tall ? 6 : 1), z: c.y })
      vertices += n * 5 * (top ? 2 : 1)
      triangles += (n * 2 + faces.length) * (top ? 2 : 1)
      list.push({ ring, faces, h, use, seed, top })
    }
    const b = new Blocks(vertices, triangles)
    for (const p of list) {
      b.prism(p.ring, p.faces, 0, p.h, p.use, p.seed)
      if (p.top) b.prism(p.top, p.faces, p.h - 0.7, p.h + 5, 4, p.seed)
    }
    const mesh = new THREE.Mesh(b.geometry(), look)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  group.name = 'gedung'
  return { group, beacons }
}
