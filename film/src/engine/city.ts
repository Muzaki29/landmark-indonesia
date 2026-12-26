import * as THREE from 'three'
import { U, extend, random } from './shared'

/** Shape of city.json, written by tools/film/build_city.py. Lengths are decimetres, y points north. */
export interface CityData {
  origin: [number, number]
  bounds: [number, number, number, number]
  count: number
  stats: Record<string, number>
  modelled: Record<string, [number, number][]>
  boxes: number[]
  polys: number[][]
  roads: number[][]
  rivers: number[][]
  trees: number[]
  lamps: number[]
  poles: number[][]
  pylons: number[][]
  masts: number[]
  links: number[][]
  credit: string
}

export const Surface = { Wall: 0, Tile: 1, Flat: 2 } as const

/** Growing vertex list for one map tile. */
export class Mesher {
  pos: number[] = []
  nor: number[] = []
  /** along the wall, up the wall, building height, wall length (metres) */
  uvs: number[] = []
  /** surface + 8 × use, seed */
  kin: number[] = []
  idx: number[] = []

  quad(p: number[][], n: number[], uv: number[][], h: number, len: number, kind: number, seed: number) {
    const b = this.pos.length / 3
    for (let i = 0; i < p.length; i++) {
      this.pos.push(p[i][0], p[i][1], p[i][2])
      this.nor.push(n[0], n[1], n[2])
      this.uvs.push(uv[i][0], uv[i][1], h, len)
      this.kin.push(kind, seed)
    }
    for (let i = 2; i < p.length; i++) this.idx.push(b, b + i - 1, b + i)
  }

  /** The arrays are dropped once they are on the graphics card; the city would otherwise sit in memory twice. */
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uvs, 4))
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kin, 2))
    g.setIndex(this.idx)
    this.pos = this.nor = this.uvs = this.kin = this.idx = []
    g.computeBoundingSphere()
    for (const a of [...Object.values(g.attributes), g.index]) if (a instanceof THREE.BufferAttribute) a.onUpload(function (this: THREE.BufferAttribute) { this.array = new Float32Array(0) })
    return g
  }
}

function wall(m: Mesher, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, h: number, use: number, seed: number) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1
  m.quad([[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]], [-dz / len, 0, dx / len], [[0, y0], [len, y0], [len, y1], [0, y1]], h, len, Surface.Wall + 8 * use, seed)
}

/** A house with a hip (1) or gable (2) roof on a rectangular plan. */
function house(m: Mesher, cx: number, cz: number, ux: number, uz: number, a: number, b: number, h: number, roof: number, use: number, seed: number) {
  const vx = -uz, vz = ux // short axis
  const at = (s: number, t: number, y: number) => [cx + ux * s + vx * t, y, cz + uz * s + vz * t]
  const c = [at(-a, -b, 0), at(a, -b, 0), at(a, b, 0), at(-a, b, 0)]
  for (let i = 0; i < 4; i++) {
    const p = c[(i + 1) % 4], q = c[i]
    wall(m, p[0], p[2], q[0], q[2], 0, h, h, use, seed)
  }
  const over = Math.min(0.7, b * 0.25), pitch = 0.5 + ((seed * 13) % 10) * 0.014
  const A = a + over, B = b + over, eave = h - over * pitch * 0.6, top = eave + B * pitch
  const ridge = roof === 1 ? Math.max(a - b, 0.05) : A
  const slope = Math.hypot(B, top - eave), ny = B / slope, nh = (top - eave) / slope
  const kind = Surface.Tile + 8 * use
  for (const s of [1, -1]) {
    m.quad([at(-A * s, B * s, eave), at(A * s, B * s, eave), at(ridge * s, 0, top), at(-ridge * s, 0, top)],
      [vx * s * nh, ny, vz * s * nh], [[-A, 0], [A, 0], [ridge, slope], [-ridge, slope]], h, A * 2, kind, seed)
    if (roof === 1) {
      const run = A - ridge, sl = Math.hypot(run, top - eave)
      m.quad([at(A * s, B * s, eave), at(A * s, -B * s, eave), at(ridge * s, 0, top)],
        [ux * s * (top - eave) / sl, run / sl, uz * s * (top - eave) / sl], [[-B, 0], [B, 0], [0, sl]], h, B * 2, kind, seed)
    } else {
      m.quad([at(a * s, b * s, h), at(a * s, -b * s, h), at(a * s, 0, top - 0.15)], [ux * s, 0, uz * s], [[0, h], [b * 2, h], [b, top]], h, b * 2, Surface.Wall + 8 * use, seed)
    }
  }
}

/** Triangles of a flat outline given as x, z, wound so they face the sky. */
export function facingUp(ring: THREE.Vector2[]) {
  return THREE.ShapeUtils.triangulateShape(ring, []).map(([a, b, c]) => {
    const p = ring[a], q = ring[b], r = ring[c]
    return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) > 0 ? [a, c, b] : [a, b, c]
  })
}

/** Name of the building a point is inside of, or null. `margin` keeps the lens clear of walls and eaves. */
export function insideBuilding(data: CityData, x: number, y: number, z: number, margin = 1) {
  const b = data.boxes
  for (let i = 0; i < b.length; i += 10) {
    const dx = x - b[i] / 10, dz = z + b[i + 1] / 10, ux = b[i + 2] / 1000, uz = -b[i + 3] / 1000
    if (Math.abs(dx) > 40 || Math.abs(dz) > 40 || y > b[i + 6] / 10 + b[i + 5] / 10 * 0.6 + margin) continue
    if (Math.abs(dx * ux + dz * uz) < b[i + 4] / 10 + margin && Math.abs(-dx * uz + dz * ux) < b[i + 5] / 10 + margin) return `rumah di ${Math.round(b[i] / 10)}, ${Math.round(-b[i + 1] / 10)}`
  }
  for (const p of data.polys) {
    if (y > p[0] / 10 + margin || Math.abs(x - p[3] / 10) > 260 || Math.abs(z + p[4] / 10) > 260) continue
    let hit = false, near = Infinity
    const n = (p.length - 3) / 2
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = p[3 + i * 2] / 10, zi = -p[4 + i * 2] / 10, xj = p[3 + j * 2] / 10, zj = -p[4 + j * 2] / 10, ex = xj - xi, ez = zj - zi
      const t = Math.min(1, Math.max(0, ((x - xi) * ex + (z - zi) * ez) / (ex * ex + ez * ez || 1)))
      near = Math.min(near, Math.hypot(x - xi - ex * t, z - zi - ez * t))
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit
    }
    if (hit || near < margin) return `bangunan di ${Math.round(p[3] / 10)}, ${Math.round(-p[4] / 10)}`
  }
  return null
}

/** Any other outline: straight walls, a low parapet and a flat roof. */
function block(m: Mesher, ring: THREE.Vector2[], h: number, use: number, seed: number) {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length]
    wall(m, p.x, p.y, q.x, q.y, 0, h, h, use, seed)
  }
  const y = h - Math.min(0.7, h * 0.12), base = m.pos.length / 3
  for (const p of ring) {
    m.pos.push(p.x, y, p.y)
    m.nor.push(0, 1, 0)
    m.uvs.push(p.x, p.y, h, 0)
    m.kin.push(Surface.Flat + 8 * use, seed)
  }
  for (const t of facingUp(ring)) m.idx.push(base + t[0], base + t[1], base + t[2])
}

export const CITY_HEAD = /* glsl */ `
varying vec4 vUv4; varying vec2 vKind;
vec3 wallTone(float r, float use){
  vec3 c = r < .3 ? vec3(.80,.77,.70) : r < .48 ? vec3(.86,.84,.80) : r < .6 ? vec3(.74,.66,.52) : r < .7 ? vec3(.55,.66,.60) : r < .79 ? vec3(.58,.68,.74) : r < .87 ? vec3(.80,.60,.48) : vec3(.56,.55,.53);
  if(use > 1.5) c = mix(c, vec3(.76,.77,.77), .6);
  return c * c;
}
vec3 roofTone(float r){
  return r < .42 ? vec3(.47,.185,.095) : r < .62 ? vec3(.33,.14,.085) : r < .76 ? vec3(.30,.21,.16) : r < .86 ? vec3(.41,.13,.09) : r < .94 ? vec3(.35,.35,.34) : r < .97 ? vec3(.13,.24,.36) : vec3(.14,.29,.2);
}
float box(vec2 p, vec2 lo, vec2 hi, vec2 w){ vec2 a = smoothstep(lo - w, lo + w, p) * (1. - smoothstep(hi - w, hi + w, p)); return a.x * a.y; }
`

export const CITY_COLOR = /* glsl */ `
float seed = vKind.y, surf = mod(vKind.x, 8.), use = floor(vKind.x / 8. + .01);
float r1 = fract(seed * .61803), r2 = fract(seed * .75487), r3 = fract(seed * .56984), r4 = fract(seed * .8191);
float H = vUv4.z, L = max(vUv4.w, .1); vec2 st = vUv4.xy;
float glass = 0., lit = 0.; vec3 litCol = vec3(1.);
float grime = fbm(vWp.xz * .35 + vWp.y * .2);
if(surf < .5){
  vec3 c = wallTone(r1, use);
  float fh = use == 4. ? 6. : 3.4;
  float nf = max(1., floor(H / fh + .2)); float fl = floor(st.y / fh); vec2 cell;
  float bw = use == 3. ? 3.2 : use == 2. ? 2.6 : 2.3 + r2 * 1.7;
  float nb = max(1., floor(L / bw)); float bx = st.x / L * nb; cell.x = fract(bx); cell.y = fract(st.y / fh);
  vec2 id = vec2(floor(bx), fl); vec2 w = vec2(fwidth(bx), fwidth(st.y / fh)) * .7; float fade = 1. - smoothstep(.35, 1.1, max(w.x, w.y));
  float has = step(fl + .5, nf) * step(.2, hash1(id + seed));
  if(use == 3.) has = step(fl + .5, nf);
  vec2 lo = use == 2. ? vec2(.08,.28) : use == 3. ? vec2(.16,.24) : vec2(.24 + .1 * r3,.34), hi = use == 2. ? vec2(.92,.86) : use == 3. ? vec2(.84,.84) : vec2(.76 - .1 * r4,.74);
  if(use == 4.) { has *= .35; lo = vec2(.1,.6); hi = vec2(.9,.8); }
  float win = L > 1.6 ? box(cell, lo, hi, w) * has : 0.;
  float frame = L > 1.6 ? box(cell, lo - vec2(.035,.02), hi + vec2(.035,.02), w) * has - win : 0.;
  win = mix(.18 * has, win, fade); frame *= fade;
  // Ground floor: doors and shutters. Shophouses add a sign band above them.
  if(fl < .5){
    float door = step(.72, hash1(id + seed * 1.7));
    float shutter = use == 1. ? step(.25, hash1(id + 9.)) : door * .8;
    float s = box(cell, vec2(.06,.0), vec2(.94,.70), w) * shutter * (L > 1.6 ? 1. : 0.);
    vec3 metal = mix(vec3(.34,.36,.38), vec3(.16,.26,.38), step(.6, hash1(id + 3.))) * (.82 + .18 * sin(st.y * 38.) * fade);
    c = mix(c, metal, s); win *= 1. - s; frame *= 1. - s;
    if(use == 1. && uWindows > 0.){ float open = step(.38, hash1(id + 21.)); lit = max(lit, s * open * .9); litCol = vec3(1.,.86,.66); }
    if(use == 1.){
      float band = box(vec2(cell.x, cell.y), vec2(.03,.77), vec2(.97,.98), w);
      float g = hash1(id + seed * 2.3); vec3 sg = g < .25 ? vec3(.62,.05,.05) : g < .45 ? vec3(.04,.18,.5) : g < .6 ? vec3(.75,.5,.03) : g < .78 ? vec3(.03,.32,.14) : vec3(.75);
      float txt = step(.42, vnoise(vec2(st.x * 5.5 + seed, floor(cell.y * 34.)))) * box(cell, vec2(.14,.83), vec2(.86,.92), w) * fade;
      sg = mix(sg, g > .78 ? vec3(.5,.03,.03) : vec3(.85), txt); c = mix(c, sg, band); win *= 1. - band; frame *= 1. - band;
      lit = max(lit, band * step(.3, g) * .55); if(band > .5) litCol = sg * 1.6 + .08;
    }
  }
  c *= mix(1., .86, frame); c = mix(c, vec3(.045,.055,.065), win);
  if(use == 3.){ float slab = smoothstep(.06, .02, abs(cell.y - .04)) * fade; c = mix(c, c * .62, slab); }
  float streak = smoothstep(.45, .95, vnoise(vec2(st.x * 1.6 + seed, st.y * .12))) * smoothstep(0., H, st.y);
  c *= 1. - .34 * streak * (1. - win) - .3 * (1. - smoothstep(0., 1.3, st.y)) * grime;
  c *= .86 + .28 * grime;
  glass = win;
  float on = step(1. - uWindows * (use == 3. ? .66 : use == 0. ? .36 : .5), hash1(id * 1.31 + seed));
  if(win > 0. && uWindows > 0.){ lit = max(lit, win * on); float t = hash1(id + seed * .3); vec3 lc = t < .74 ? vec3(1.,.70,.36) : t < .95 ? vec3(.86,.93,1.) : vec3(.6,1.,.86); litCol = mix(litCol, lc * (.45 + .8 * hash1(id + 5.)), step(.01, win * on)); }
  diffuseColor.rgb = c;
} else if(surf < 1.5){
  vec3 c = roofTone(r1) * (.72 + .6 * r2);
  float px = max(fwidth(st.y), fwidth(st.x)), f = 1. - smoothstep(.08, .3, px);
  float row = fract(st.y / .34), col = fract(st.x / .28 + .5 * floor(st.y / .34));
  c *= 1. - f * (.42 * smoothstep(.72, 1., row) + .18 * smoothstep(.7, 1., abs(col - .5) * 2.));
  c *= .8 + .42 * mix(.5, hash1(floor(vec2(st.x / .28, st.y / .34)) + seed), f);
  c = mix(c, vec3(.09,.085,.065), .55 * smoothstep(.45, .8, fbm(vWp.xz * .7 + seed)) );
  diffuseColor.rgb = c;
} else {
  vec3 c = mix(vec3(.30,.295,.285), use > 1.5 ? vec3(.40,.40,.39) : vec3(.23,.27,.25), r3);
  c *= .6 + .75 * fbm(vWp.xz * .5 + seed); c = mix(c, c * .5, smoothstep(.55, .8, fbm(vWp.xz * .13 + 3.)));
  diffuseColor.rgb = c;
}`

export function cityMaterial() {
  return extend(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, side: THREE.DoubleSide, envMapIntensity: 0.9 }), {
    vertexHead: 'attribute vec4 aUv; attribute vec2 aKind; varying vec4 vUv4; varying vec2 vKind;',
    vertex: 'vUv4 = aUv; vKind = aKind;',
    head: CITY_HEAD,
    color: CITY_COLOR,
    rough: 'roughnessFactor = mix(roughnessFactor, .12, glass);',
    glow: 'totalEmissiveRadiance += litCol * lit * uWindows * 1.5;',
  })
}

const TILE = 330

/** Every ordinary building, merged into map tiles so off-screen parts are skipped. */
export function buildCity(data: CityData, skip: (x: number, z: number) => boolean = () => false) {
  const tiles = new Map<string, Mesher>()
  const tile = (x: number, z: number) => {
    const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`
    let m = tiles.get(k)
    if (!m) tiles.set(k, m = new Mesher())
    return m
  }
  const b = data.boxes
  for (let i = 0; i < b.length; i += 10) {
    const x = b[i] / 10, z = -b[i + 1] / 10
    if (skip(x, z)) continue
    house(tile(x, z), x, z, b[i + 2] / 1000, -b[i + 3] / 1000, b[i + 4] / 10, b[i + 5] / 10, b[i + 6] / 10, b[i + 7], b[i + 8], b[i + 9])
  }
  for (const p of data.polys) {
    const ring: THREE.Vector2[] = []
    for (let i = 3; i < p.length; i += 2) ring.push(new THREE.Vector2(p[i] / 10, -p[i + 1] / 10))
    if (skip(ring[0].x, ring[0].y)) continue
    block(tile(ring[0].x, ring[0].y), ring, p[0] / 10, p[1], p[2])
  }
  const material = cityMaterial(), group = new THREE.Group()
  for (const m of tiles.values()) {
    const mesh = new THREE.Mesh(m.geometry(), material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  group.name = 'bangunan'
  return group
}

/** Low filler houses beyond the mapped square, so the horizon is not an edge. Not real buildings. */
export function buildOutskirts(data: CityData) {
  const [x0, y0, x1, y1] = data.bounds, rnd = random(11), m = new Mesher(), cx = (x0 + x1) / 2, cz = -(y0 + y1) / 2, half = (x1 - x0) / 2
  for (let i = 0; i < 15000; i++) {
    const a = rnd() * Math.PI * 2, r = half * (1.02 + 1.75 * Math.sqrt(rnd()))
    const x = cx + Math.cos(a) * r * 1.2, z = cz + Math.sin(a) * r * 1.2
    if (Math.abs(x - cx) < half && Math.abs(z - cz) < half) continue
    const t = rnd() * Math.PI, tall = rnd()
    if (tall > 0.988) {
      const s = 14 + rnd() * 14, h = 45 + rnd() * 110
      block(m, [[-s, -s], [-s, s], [s, s], [s, -s]].map(([p, q]) => new THREE.Vector2(x + p, z + q)), h, 3, Math.floor(rnd() * 9000))
    } else house(m, x, z, Math.cos(t), Math.sin(t), 7 + rnd() * 13, 5 + rnd() * 6, 4 + rnd() * 5, 1, 0, Math.floor(rnd() * 9000))
  }
  const mesh = new THREE.Mesh(m.geometry(), cityMaterial())
  mesh.name = 'pinggiran'
  return mesh
}

/** Bare ground, coloured from the map: greenery, river banks and packed neighbourhoods. */
export function buildGround(data: CityData, map: THREE.Texture) {
  const [x0, y0, x1, y1] = data.bounds
  map.colorSpace = THREE.NoColorSpace
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping
  map.anisotropy = 8
  const material = extend(new THREE.MeshStandardMaterial({ roughness: 0.97 }), {
    uniforms: { uMap: { value: map }, uBox: { value: new THREE.Vector4(x0, -y1, x1 - x0, y1 - y0) } },
    head: 'uniform sampler2D uMap; uniform vec4 uBox; float water = 0.;',
    color: /* glsl */ `
      vec2 g = (vWp.xz - uBox.xy) / uBox.zw; g.y = 1. - g.y;
      vec3 k = texture2D(uMap, g).rgb; float inside = step(0., g.x) * step(g.x, 1.) * step(0., g.y) * step(g.y, 1.); k = mix(vec3(.25,0.,.6), k, inside);
      float n = fbm(vWp.xz * .09), n2 = fbm(vWp.xz * 1.3), n3 = fbm(vWp.xz * .012);
      vec3 paved = mix(vec3(.20,.195,.185), vec3(.29,.27,.245), n2), dirt = mix(vec3(.22,.165,.115), vec3(.30,.235,.17), n2), grass = mix(vec3(.045,.085,.025), vec3(.12,.165,.055), n2);
      float gr = clamp(k.r * 1.3 + smoothstep(.52, .72, n) * .75 * (1. - k.b * .7), 0., 1.);
      vec3 c = mix(mix(paved, dirt, smoothstep(.4, .7, n) * .7), grass, smoothstep(.25, .75, gr + (n2 - .5) * .5));
      water = smoothstep(.35, .6, k.g) * inside;
      c = mix(c, mix(vec3(.105,.085,.05), vec3(.13,.115,.07), n3), water);
      diffuseColor.rgb = c * (.82 + .3 * n3);`,
    rough: 'roughnessFactor = mix(roughnessFactor, .16, water);',
    bump: `if(water > .1){ vec2 q = vWp.xz * .9 + uTime * vec2(.35,.2); vec3 d = vec3(vnoise(q) - .5, 0., vnoise(q + 9.) - .5) * .10 * water; normal = normalize(normal + (viewMatrix * vec4(d, 0.)).xyz); }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2), material)
  mesh.receiveShadow = true
  mesh.name = 'tanah'
  return mesh
}

/** Water tanks and air conditioners: small things that make a roofscape read as Jakarta. */
export function buildRoofClutter(data: CityData, near: (x: number, z: number) => boolean) {
  const rnd = random(5), tanks: THREE.Matrix4[] = [], tones: THREE.Color[] = [], units: THREE.Matrix4[] = []
  const palette = ['#d9641e', '#d9641e', '#2c62a8', '#c9ced1', '#e0b12c'].map((c) => new THREE.Color(c))
  const put = (x: number, y: number, z: number) => {
    const s = 0.75 + rnd() * 0.45
    tanks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(s, s * (1 + rnd() * 0.3), s)))
    tones.push(palette[Math.floor(rnd() * palette.length)])
  }
  for (const p of data.polys) {
    const n = (p.length - 3) / 2
    let x = 0, y = 0
    for (let i = 0; i < n; i++) { x += p[3 + i * 2] / 10 / n; y += p[4 + i * 2] / 10 / n }
    if (!near(x, -y)) continue
    const h = p[0] / 10, tx = lerpTo(x, p[3] / 10, 0.45), ty = lerpTo(y, p[4] / 10, 0.45)
    if (rnd() < 0.55 && h < 30) put(tx, h + 0.9, -ty)
    for (let k = 0; k < (h > 9 ? 3 : 1); k++) if (rnd() < 0.5) units.push(new THREE.Matrix4().makeTranslation(lerpTo(x, p[5] / 10, 0.2 + rnd() * 0.3), h - 0.2, -lerpTo(y, p[6] / 10, 0.2 + rnd() * 0.3)))
  }
  const b = data.boxes
  for (let i = 0; i < b.length; i += 10) {
    const x = b[i] / 10, z = -b[i + 1] / 10
    if (rnd() > 0.22 || !near(x, z)) continue
    const a = b[i + 4] / 10 + 0.9
    put(x + b[i + 2] / 1000 * a, b[i + 6] / 10 + 1.2 + rnd(), z - b[i + 3] / 1000 * a)
  }
  const group = new THREE.Group()
  const barrel = new THREE.CylinderGeometry(0.62, 0.62, 1.5, 12)
  barrel.translate(0, 0.35, 0)
  const tank = new THREE.InstancedMesh(barrel, extend(new THREE.MeshStandardMaterial({ roughness: 0.55 }), {}), tanks.length)
  tanks.forEach((m, i) => { tank.setMatrixAt(i, m); tank.setColorAt(i, tones[i]) })
  const ac = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.9, 0.8), extend(new THREE.MeshStandardMaterial({ color: 0xb8bab8, roughness: 0.7 }), {}), units.length)
  units.forEach((m, i) => ac.setMatrixAt(i, m))
  for (const m of [tank, ac]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m) }
  return group
}

const lerpTo = (a: number, b: number, t: number) => a + (b - a) * t

/** Street light seen from above: drawn into a texture that every surface reads. */
export class LampMap {
  readonly far: THREE.WebGLRenderTarget
  readonly near: THREE.WebGLRenderTarget
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1000)
  private statics: THREE.InstancedMesh
  private moving: THREE.InstancedMesh
  private movingCount = 0

  constructor(private renderer: THREE.WebGLRenderer, private farHalf: number, spots: { x: number; z: number; r: number; c: THREE.Color }[], maxMoving = 1600) {
    const opts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }
    this.far = new THREE.WebGLRenderTarget(2048, 2048, opts)
    this.near = new THREE.WebGLRenderTarget(1024, 1024, opts)
    const material = new THREE.ShaderMaterial({
      transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 q; varying vec3 c; void main(){ q = position.xz * 2.; c = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      // Light from a point above the ground falls off faster than its distance.
      fragmentShader: 'varying vec2 q; varying vec3 c; void main(){ float d = dot(q, q); float e = max(0., pow(1. + d * 9., -1.5) - .0316); gl_FragColor = vec4(c * e, 1.); }',
    })
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.statics = new THREE.InstancedMesh(quad, material, spots.length)
    const m = new THREE.Matrix4()
    spots.forEach((s, i) => {
      this.statics.setMatrixAt(i, m.makeScale(s.r * 2, 1, s.r * 2).setPosition(s.x, 0, s.z))
      this.statics.setColorAt(i, s.c)
    })
    this.moving = new THREE.InstancedMesh(quad, material, maxMoving)
    this.moving.setColorAt(0, new THREE.Color())
    this.statics.frustumCulled = this.moving.frustumCulled = false
    this.scene.add(this.statics, this.moving)
    this.camera.position.y = 500
    this.camera.up.set(0, 0, 1)
    this.camera.lookAt(0, 0, 0)
    // Match texture coordinates to world x and z: v grows with z.
    this.moving.count = 0
    this.draw(this.far, 0, 0, farHalf)
    U.uLampFar.value = this.far.texture
    U.uLampNear.value = this.near.texture
    U.uLampFarBox.value.set(0, 0, farHalf)
  }

  begin() { this.movingCount = 0 }

  add(matrix: THREE.Matrix4, color: THREE.Color) {
    if (this.movingCount >= this.moving.instanceMatrix.count) return
    this.moving.setMatrixAt(this.movingCount, matrix)
    this.moving.setColorAt(this.movingCount++, color)
  }

  /** Redraw the sharp map around a point, with vehicle lights included. */
  update(x: number, z: number, half: number) {
    this.moving.count = this.movingCount
    this.moving.instanceMatrix.needsUpdate = true
    if (this.moving.instanceColor) this.moving.instanceColor.needsUpdate = true
    this.draw(this.near, x, z, half)
    U.uLampNearBox.value.set(x, z, half)
  }

  private draw(target: THREE.WebGLRenderTarget, x: number, z: number, half: number) {
    const c = this.camera, r = this.renderer
    c.position.set(x, 500, z)
    // Looking straight down with +z up on screen puts +x on the left, so flip the sides.
    c.left = half; c.right = -half; c.top = half; c.bottom = -half
    c.updateProjectionMatrix()
    const old = r.getRenderTarget()
    r.setRenderTarget(target)
    r.setClearColor(0, 1)
    r.clear()
    r.render(this.scene, c)
    r.setRenderTarget(old)
  }

  get farSize() { return this.farHalf }
}
