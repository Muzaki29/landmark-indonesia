import * as THREE from 'three'
import { random } from '../engine/shared'
import { real, type Patch } from './light'

/**
 * Surfaces of the park. Each one is a photograph of the real material when the
 * file is on disk (tools/film/fetch_assets.py), otherwise a drawn stand-in with
 * the same size in metres. Photographs give the pattern; the colour comes from
 * the model, so a wall keeps the colour measured on site.
 */
type Kind = 'grass' | 'litter' | 'grain' | 'pavers' | 'hexagons' | 'slabs' | 'stones' | 'bricks' | 'glazed' | 'upright' | 'shingles' | 'tiles' | 'planks' | 'fibre' | 'bark'

export const SKINS = {
  grass: { file: 'leafy_grass', size: 2, kind: 'grass' },
  litter: { file: 'brown_mud_leaves_01', size: 1.3, kind: 'litter' },
  asphalt: { file: 'clean_asphalt', size: 2.1, kind: 'grain' },
  pavers: { file: 'concrete_pavers', size: 1.92, kind: 'pavers' },
  /** six-sided concrete blocks of 21 cm; there is no photograph of these, so they are always drawn */
  hexpaver: { file: '-', size: 1.26, kind: 'hexagons' },
  granite: { file: 'granite_tile_03', size: 1.8, kind: 'slabs' },
  riverstone: { file: 'rock_wall_12', size: 1.6, kind: 'stones' },
  concrete: { file: 'concrete_wall_008', size: 2.7, kind: 'grain' },
  plaster: { file: 'white_plaster_rough_01', size: 1, kind: 'grain' },
  brick: { file: 'red_brick', size: 1.4, kind: 'bricks' },
  /** brick-shaped glazed tiles, the same set on end, and flat roof shingles; always drawn */
  glazed: { file: '-', size: 2, kind: 'glazed' },
  upright: { file: '-', size: 2, kind: 'upright' },
  shingle: { file: '-', size: 2.1, kind: 'shingles' },
  claytile: { file: 'clay_roof_tiles_03', size: 2.6, kind: 'tiles' },
  greytile: { file: 'grey_roof_tiles', size: 3, kind: 'tiles' },
  ijuk: { file: 'thatch_roof_angled', size: 0.54, kind: 'fibre' },
  reed: { file: 'reed_roof_03', size: 2.5, kind: 'fibre' },
  darkwood: { file: 'dark_wooden_planks', size: 2, kind: 'planks' },
  oldwood: { file: 'weathered_brown_planks', size: 1.8, kind: 'planks' },
  bark: { file: 'bark_brown_02', size: 1, kind: 'bark' },
  palmbark: { file: 'palm_bark', size: 1.86, kind: 'bark' },
} satisfies Record<string, { file: string; size: number; kind: Kind }>

export type SkinName = keyof typeof SKINS
interface Skin { dif: THREE.Texture; nor: THREE.Texture; arm: THREE.Texture; mean: THREE.Color; size: number; photo: boolean }

/** Noise that repeats at the edges. */
function field(cells: number, seed: number) {
  const rnd = random(seed), v = Float32Array.from({ length: cells * cells }, rnd)
  return (x: number, y: number) => {
    const u = x * cells, w = y * cells, i = Math.floor(u), j = Math.floor(w)
    let a = u - i, b = w - j
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b)
    const at = (p: number, q: number) => v[((p % cells) + cells) % cells + (((q % cells) + cells) % cells) * cells]
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }
}

/** Height and brightness of the drawn stand-ins, for x and y from 0 to 1. The last number is 1 in the joints. */
function pattern(kind: Kind, size: number): (x: number, y: number) => [height: number, bright: number, rough: number, joint?: number] {
  const a = field(8, 1), b = field(32, 2), c = field(128, 3), d = field(256, 4), mix = (x: number, y: number) => a(x, y) * 0.35 + b(x, y) * 0.3 + c(x, y) * 0.2 + d(x, y) * 0.15
  const hash = random(5), table = Float32Array.from({ length: 4096 }, hash), pick = (i: number, j: number) => table[((i * 73 + j * 179) % 4096 + 4096) % 4096]
  const edge = (t: number, w: number) => Math.min(1, Math.min(t, 1 - t) / w)
  const cell = (nx: number, ny: number, shift: number, gap: number, vary = 0.4) => (x: number, y: number): [number, number, number, number] => {
    const j = Math.floor(y * ny), u = x * nx + (j % 2) * shift, i = Math.floor(u) % nx, e = edge(u - Math.floor(u), gap * nx / size) * edge(y * ny - j, gap * ny / size)
    const m = Math.min(1, e), t = pick(i, j), n = mix(x, y)
    return [m * (0.8 + 0.2 * n) + t * 0.06, m > 0.6 ? 0.94 + vary * (t - 0.5) + 0.25 * (n - 0.5) : 1.05 + 0.2 * (n - 0.5), 0.75 + 0.2 * n, 1 - m]
  }
  if (kind === 'bricks') return cell(6, 18, 0.5, 0.006, 0.16)
  if (kind === 'glazed') return cell(9, 18, 0.5, 0.011, 0.3)
  if (kind === 'upright') return cell(18, 10, 0.5, 0.007, 0.22)
  if (kind === 'shingles') return (x, y) => {
    const nx = 10, ny = 9, j = Math.floor(y * ny), v = y * ny - j, u = x * nx + (j % 2) * 0.5, f = u - Math.floor(u), t = pick(Math.floor(u) % nx, j), e = edge(f, 0.035)
    return [((1 - v) * 0.7 + 0.12 * t) * (0.55 + 0.45 * e), (0.92 + 0.15 * t) * (0.62 + 0.38 * Math.min(1, v * 14)) * (0.66 + 0.34 * e) * (0.86 + 0.26 * mix(x, y)), 0.8]
  }
  if (kind === 'pavers') return cell(8, 8, 0.5, 0.004, 0.2)
  if (kind === 'hexagons') return (x, y) => {
    // The two nearest centres of a honeycomb of 6 by 7 rows; every second row is shifted by half a block.
    const nx = 6, ny = 6, u = x * nx, v = y * ny
    let one = 9, two = 9, id = 0
    for (let q = -1; q < 2; q++) { const j = Math.floor(v) + q, shift = ((j % 2) + 2) % 2 * 0.5; for (let p = -1; p < 2; p++) { const i = Math.floor(u - shift) + p, l = Math.hypot(i + 0.5 + shift - u, (j + 0.5 - v) * 0.93); if (l < one) { two = one; one = l; id = ((i % nx) + nx) % nx + (((j % ny) + ny) % ny) * nx } else if (l < two) two = l } }
    const m = Math.min(1, (two - one) / 0.085), t = pick(id, 3), n = mix(x, y)
    return [m * (0.78 + 0.22 * n) + t * 0.09, m > 0.55 ? 0.86 + 0.34 * t + 0.3 * (n - 0.5) : 0.42 + 0.2 * n, 0.78 + 0.18 * n]
  }
  if (kind === 'slabs') return cell(3, 3, 0, 0.005, 0.09)
  if (kind === 'tiles') return (x, y) => {
    const nx = Math.round(size / 0.24), ny = Math.round(size / 0.3), j = Math.floor(y * ny), v = y * ny - j, u = x * nx + (j % 2) * 0.5, f = u - Math.floor(u), t = pick(Math.floor(u) % nx, j)
    return [Math.sin(f * Math.PI) * 0.55 + (1 - v) * 0.45, (0.72 + 0.42 * t) * (0.62 + 0.38 * Math.min(1, (1 - v) * 9)) * (0.8 + 0.3 * mix(x, y)), 0.8]
  }
  if (kind === 'planks') return (x, y) => {
    const ny = Math.round(size / 0.145), j = Math.floor(y * ny), v = y * ny - j, g = b(x * 0.25 + pick(j, 1), y * 6) * 0.5 + d(x * 0.12 + pick(j, 7), y) * 0.5
    return [edge(v, 0.05) * 0.8 + g * 0.2, (0.72 + 0.35 * pick(j, 3)) * (0.7 + 0.55 * g) * (0.4 + 0.6 * edge(v, 0.03)), 0.75]
  }
  if (kind === 'stones') {
    const n = 7, sites = Float32Array.from({ length: n * n * 2 }, hash)
    return (x, y) => {
      const u = x * n, v = y * n, i = Math.floor(u), j = Math.floor(v)
      let one = 9, two = 9, id = 0
      for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) {
        const k = ((i + p + n) % n) + ((j + q + n) % n) * n, dx = i + p + sites[k * 2] - u, dy = j + q + sites[k * 2 + 1] - v, l = Math.hypot(dx, dy)
        if (l < one) { two = one; one = l; id = k } else if (l < two) two = l
      }
      const joint = 1 - Math.min(1, (two - one) / 0.13)
      return [Math.max(joint * 0.95, Math.min(1, (two - one) * 1.6) * 0.6), joint > 0.35 ? 1.3 : (0.62 + 0.5 * pick(id, 9)) * (0.75 + 0.5 * mix(x, y)), 0.85]
    }
  }
  if (kind === 'fibre') return (x, y) => { const s = d(x, y * 0.06) * 0.5 + c(x, y * 0.09) * 0.3 + b(x, y * 0.5) * 0.2; return [s, 0.55 + 0.9 * s, 0.95] }
  if (kind === 'bark') return (x, y) => { const s = Math.abs(b(x + (a(x, y) - 0.5) * 0.12, y * 0.28) - 0.5) * 2, t = c(x, y * 0.5); return [Math.min(1, s * 1.5) * 0.75 + t * 0.25, 0.55 + 0.55 * Math.min(1, s * 1.4) + 0.25 * t, 0.95] }
  if (kind === 'grass') return (x, y) => { const s = d(x + (b(x, y) - 0.5) * 0.02, y * 0.35) * 0.5 + d(x * 0.35, y + (c(x, y) - 0.5) * 0.02) * 0.5, m = b(x, y); return [s, 0.5 + 0.75 * s + 0.25 * m, 0.95] }
  if (kind === 'litter') return (x, y) => { const m = mix(x, y), s = c(x, y); return [m * 0.6 + (s > 0.62 ? 0.4 : 0), s > 0.66 ? 1.45 : 0.65 + 0.7 * m, 0.95] }
  return (x, y) => { const m = mix(x, y), s = d(x, y); return [m * 0.5 + s * 0.5, 0.82 + 0.24 * m + 0.14 * s, 0.86] }
}

function drawn(kind: Kind, size: number): Skin {
  const n = 512, f = pattern(kind, size), h = new Float32Array(n * n), dif = new Uint8Array(n * n * 4), nor = new Uint8Array(n * n * 4), arm = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = x + y * n, [height, bright, rough, joint = 0] = f(x / n, y / n)
    h[k] = height
    dif.set([bright * 150, bright * 150, bright * 150, 255].map((v) => Math.min(255, v)), k * 4)
    arm.set([Math.min(255, 130 + 125 * height), rough * 255, kind === 'glazed' || kind === 'upright' ? joint * 255 : 0, 255], k * 4)
  }
  const steep = { grass: 5, litter: 4, grain: 1.2, pavers: 3, hexagons: 3.4, slabs: 2, stones: 7, bricks: 3.5, glazed: 3, upright: 2, shingles: 5, tiles: 9, planks: 3, fibre: 5, bark: 7 }[kind]
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const at = (i: number, j: number) => h[((i + n) % n) + ((j + n) % n) * n], dx = (at(x - 1, y) - at(x + 1, y)) * steep, dy = (at(x, y - 1) - at(x, y + 1)) * steep, l = Math.hypot(dx, dy, 1)
    nor.set([(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], (x + y * n) * 4)
  }
  const make = (data: Uint8Array<ArrayBuffer>, srgb: boolean) => ready(new THREE.DataTexture(data, n, n), srgb)
  return { dif: make(dif, true), nor: make(nor, false), arm: make(arm, false), mean: new THREE.Color().setRGB(0.55, 0.55, 0.55, THREE.SRGBColorSpace), size, photo: false }
}

function ready<T extends THREE.Texture>(t: T, srgb: boolean) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 16
  t.needsUpdate = true
  return t
}

/** Average colour of a picture, in linear light. */
function meanOf(image: CanvasImageSource) {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) throw new Error('2D canvas is not available')
  g.drawImage(image, 0, 0, 32, 32)
  const d = g.getImageData(0, 0, 32, 32).data, sum = new THREE.Color(0, 0, 0), one = new THREE.Color()
  for (let i = 0; i < d.length; i += 4) sum.add(one.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace))
  return sum.multiplyScalar(4 / d.length)
}

/** Which of the optional photographs are on disk. */
export async function present(base: string): Promise<Set<string>> {
  const list = await fetch(`${base}/aset/daftar.json`).then((r) => r.ok ? r.json() as Promise<string[]> : []).catch(() => [])
  return new Set(list)
}

/** A photograph brings light and dark, and only a little of its own colours: over a surface of another colour they would turn pink or blue. */
export const CALM = 'vec3 calm(vec3 c){ return mix(vec3(dot(c, vec3(.3333))), c, .35); }'

const HEAD = /* glsl */ `
${CALM}
uniform sampler2D tDif, tNor, tArm; uniform vec3 uMean; uniform float uTile, uBump, uMacro, uRough, uStain;
vec2 skUv, skDx, skDy; vec3 skT, skB;
/**
 * Lay the picture along walls and slopes in real metres, so courses of brick stay level.
 * Round walls are treated as many narrow flat ones; where two meet they are blended.
 */
void skinFrame(vec3 n){
  vec3 dx = dFdx(vWp), dy = dFdy(vWp); float tall = 1.;
  if(abs(n.y) > .8){ skT = vec3(1., 0., 0.); skB = vec3(0., 0., -1.); }
  else {
    float a = atan(n.x, n.z) * 5.0929582, bend = step(1e-4, length(fwidth(n.xz)) * step(abs(n.y), .8));
    a = floor(a + .5 + bend * (sieve() - .5) * .8) / 5.0929582;
    skT = vec3(cos(a), 0., -sin(a)); skB = vec3(0., 1., 0.); tall = 1. / max(sqrt(1. - n.y * n.y), .3);
  }
  skUv = vec2(dot(vWp, skT), dot(vWp, skB) * tall) / uTile;
  skDx = vec2(dot(dx, skT), dot(dx, skB) * tall) / uTile; skDy = vec2(dot(dy, skT), dot(dy, skB) * tall) / uTile;
  if(abs(n.y) <= .8) skB = normalize(cross(n, skT));
}
vec3 skin(sampler2D t){ return textureGrad(t, skUv, skDx, skDy).rgb; }
/** The same picture, shifted from patch to patch so that repeats do not show. After Inigo Quilez. */
vec3 patchy(sampler2D t, vec2 uv){
  float k = vnoise(uv * .31) * 8., i = floor(k), f = k - i; vec2 dx = dFdx(uv), dy = dFdy(uv);
  vec3 a = textureGrad(t, uv + sin(vec2(3., 7.) * i), dx, dy).rgb, b = textureGrad(t, uv + sin(vec2(3., 7.) * (i + 1.)), dx, dy).rgb;
  return mix(a, b, smoothstep(.2, .8, f - .1 * (a.r + a.g + a.b - b.r - b.g - b.b)));
}
`

export interface Finish {
  /** size of the picture in metres, when it differs from the photograph */
  size?: number
  bump?: number
  rough?: number
  metal?: number
  /** slow changes of brightness across large areas, 0..1 */
  macro?: number
  /** streaks and grime that run down walls, 0..1 */
  stain?: number
  /** mix repeats, for ground and other surfaces without courses */
  loose?: boolean
  shine?: number
  side?: THREE.Side
  /** further edits */
  patch?: Patch
}

export class Surfaces {
  private constructor(private skins: Map<SkinName, Skin>) {}

  static async load(base: string) {
    const have = await present(base), loader = new THREE.TextureLoader(), skins = new Map<SkinName, Skin>()
    await Promise.all((Object.keys(SKINS) as SkinName[]).map(async (name) => {
      const s = SKINS[name], path = (k: string) => `permukaan/${s.file}_${k}.jpg`
      if (!['diffuse', 'nor_gl', 'arm'].every((k) => have.has(path(k)))) { skins.set(name, drawn(s.kind, s.size)); return }
      const [dif, nor, arm] = await Promise.all(['diffuse', 'nor_gl', 'arm'].map((k) => loader.loadAsync(`${base}/aset/${path(k)}`)))
      skins.set(name, { dif: ready(dif, true), nor: ready(nor, false), arm: ready(arm, false), mean: meanOf(dif.image as CanvasImageSource), size: s.size, photo: true })
    }))
    return new Surfaces(skins)
  }

  skin(name: SkinName) {
    const s = this.skins.get(name)
    if (!s) throw new Error(`Surface "${name}" is missing`)
    return s
  }

  /** How many surfaces are photographs, for the log. */
  get photos() { return [...this.skins.values()].filter((s) => s.photo).length }

  material(name: SkinName, f: Finish = {}) {
    const s = this.skin(name), p = f.patch ?? {}
    const look = f.loose ? 'patchy(tDif, skUv)' : 'skin(tDif)'
    return real(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: f.metal ?? 0, side: f.side ?? THREE.FrontSide }), {
      ...p,
      shine: p.shine ?? String((f.shine ?? 0.5).toFixed(3)),
      head: `${HEAD}\n${p.head ?? ''}`,
      color: `
        vec3 gn = gl_FrontFacing ? wn : -wn; skinFrame(gn);
        vec3 arm = skin(tArm);
        diffuseColor.rgb *= clamp(calm(${look} / uMean), .12, 3.2) * mix(1., .55 + .45 * arm.r, .7);
        float macro = fbm(vWp.xz * .11 + vWp.y * .07) * 1.07;
        diffuseColor.rgb *= mix(1., .62 + .76 * macro, uMacro);
        float streak = vnoise(vec2(dot(vWp, skT) * 2.7, vWp.y * .22)) * vnoise(vec2(dot(vWp, skT) * .6, vWp.y * .5 + 9.));
        diffuseColor.rgb *= 1. - uStain * step(abs(gn.y), .8) * smoothstep(.22, .7, streak) * .55;
        ${p.color ?? ''}`,
      rough: `roughnessFactor = clamp(arm.g * uRough, .05, 1.);\n${p.rough ?? ''}`,
      bump: `{ vec3 t = skin(tNor) * 2. - 1.; normal = normalize((viewMatrix * vec4(gn * max(t.z, .15) + (skT * t.x + skB * t.y) * uBump, 0.)).xyz); }\n${p.bump ?? ''}`,
      uniforms: {
        ...p.uniforms, tDif: { value: s.dif }, tNor: { value: s.nor }, tArm: { value: s.arm }, uMean: { value: s.mean },
        uTile: { value: f.size ?? s.size }, uBump: { value: f.bump ?? 1 }, uMacro: { value: f.macro ?? 0.35 }, uRough: { value: f.rough ?? 1 }, uStain: { value: f.stain ?? 0 },
      },
    })
  }

  /** Metal, glass, paint and other surfaces without a pattern. */
  plain(roughness: number, metalness = 0, patch: Patch = {}, extra: THREE.MeshStandardMaterialParameters = {}) {
    return real(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, ...extra }), { shine: '.85', ...patch })
  }
}
