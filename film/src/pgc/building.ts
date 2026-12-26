import * as THREE from 'three'
import type { CityData } from '../engine/city'
import { Face, Kit, paint } from '../engine/kit'
import { U, extend } from '../engine/shared'
import { SHOPS, shopAtlas, shopCode } from './shops'

/**
 * Pusat Grosir Cililitan. The outline is the real one from OpenStreetMap (way
 * 119451617, 10 levels). Colours, bands, corner columns, green roofs, the big
 * screen, the footbridge and the station follow photos from 2022 to 2024 on
 * Wikimedia Commons. Heights inside the façade are estimates. Shop names of
 * real brands are replaced by general words.
 */
const TONE = {
  cream: '#e4dcc6', shade: '#cfc6ae', pink: '#df8299', lime: '#62b329', base: '#c9502f', red: '#a3232a', tower: '#b0543c',
  roof: '#1f7a45', glass: '#1b3f73', dark: '#262a2e', white: '#eef0ef', grey: '#8d9296', purple: '#8c3a86', yellow: '#e8c22a',
}
export const ROOF = 42

/** Height the building has reached. Everything above it is not drawn. */
export const GROW = { value: 200 }
const EDGE = { value: 0 }

const cut = { uniforms: { uGrow: GROW, uEdge: EDGE }, head: 'uniform float uGrow, uEdge;', clip: 'if(vWp.y > uGrow) discard;' }

function materials() {
  const spark = 'totalEmissiveRadiance += vec3(1., .55, .18) * uEdge * 5. * smoothstep(.55, .0, uGrow - vWp.y);'
  const plain = (p: THREE.MeshStandardMaterialParameters, color = '', glow = '', rough = '') =>
    extend(new THREE.MeshStandardMaterial({ vertexColors: true, ...p }), { uniforms: cut.uniforms, head: cut.head, color: cut.clip + color, glow: spark + glow, rough })
  return {
    paint: plain({ roughness: 0.82 }, `
      float gr = fbm(vec2((vWp.x + vWp.z) * .8, vWp.y * .22)), g2 = fbm(vWp.xz * .3 + vWp.y * .5);
      diffuseColor.rgb *= (.86 + .24 * g2) * (1. - .22 * smoothstep(.5, .85, gr) * (1. - upward));
      // Panel joints
      vec2 jp = vec2(dot(vWp.xz, vec2(-wn.z, wn.x)) / 2.4, vWp.y / 1.6); vec2 jf = abs(fract(jp) - .5); float je = max(fwidth(jp.x), fwidth(jp.y));
      diffuseColor.rgb *= 1. - .14 * smoothstep(.5 - je - .012, .5, max(jf.x, jf.y)) * (1. - smoothstep(.15, .5, je)) * (1. - upward);`),
    glass: plain({ roughness: 0.1, metalness: 0.35, envMapIntensity: 1.5 }, `
      vec2 gp = vec2(dot(vWp.xz, vec2(-wn.z, wn.x)) / 1.35, vWp.y / 1.45); vec2 gf = abs(fract(gp) - .5); float ge = max(fwidth(gp.x), fwidth(gp.y));
      float bar = smoothstep(.5 - ge - .035, .5 - .02, max(gf.x, gf.y)) * (1. - smoothstep(.3, .9, ge)); vec2 gi = floor(gp);
      diffuseColor.rgb = mix(diffuseColor.rgb * (.62 + .22 * hash1(gi)), vec3(.05,.055,.07), bar * .8);`, `
      { vec2 room = floor(vec2(gp.x / 4., vWp.y / 4.4)); float on = step(1. - uWindows * .72, hash1(room + 3.)); vec3 lc = mix(vec3(1.,.80,.54), vec3(.80,.90,1.), step(.6, hash1(room + 11.)));
        float up = fract(vWp.y / 4.4), tubes = smoothstep(.10, .0, abs(up - .86)) * step(.25, fract(gp.x * .5)); float things = vnoise(vec2(gp.x * 3.1, vWp.y * 1.7));
        totalEmissiveRadiance += lc * on * uWindows * (1. - bar * .9) * ((.10 + .26 * up) * (.45 + .75 * things) + tubes * 1.5); }`, 'roughnessFactor = mix(roughnessFactor, .6, bar);'),
    // Shop fronts are open to the street: bright inside even by day.
    shop: extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, envMapIntensity: 0.22 }), {
      uniforms: { ...cut.uniforms, uShops: { value: shopAtlas() } }, vertexHead: 'varying vec2 vShop;', vertex: 'vShop = uv;', head: `${cut.head} uniform sampler2D uShops; varying vec2 vShop;`,
      color: `${cut.clip} float shopNo = floor(diffuseColor.r * 8.); vec2 cell = vec2(mod(shopNo, 4.), 1. - floor(shopNo / 4.));
        vec3 inside = texture2D(uShops, (cell + clamp(vShop, .004, .996)) / vec2(4., 2.)).rgb; float open = shopNo == 6. ? 0. : 1.; diffuseColor.rgb = inside * mix(.75, .4, open);`,
      glow: `${spark} totalEmissiveRadiance += inside * open * (.30 + 1.15 * uWindows);`,
    }),
    roof: plain({ roughness: 0.6 }, `
      float rr = fract(vWp.y * 2.6); diffuseColor.rgb *= (.8 + .3 * fbm(vWp.xz * .8)) * (1. - .28 * smoothstep(.75, 1., rr) * (1. - smoothstep(.2, .8, fwidth(vWp.y * 2.6))));`),
    metal: plain({ roughness: 0.42, metalness: 0.65 }),
    lamp: plain({ roughness: 0.4 }, '', 'totalEmissiveRadiance += diffuseColor.rgb * (.25 + 5. * uWindows);'),
  }
}

/** Depth twin that stops at the same height, so an unfinished floor casts no ghost shadow. */
function growDepth() {
  const m = new THREE.MeshDepthMaterial()
  m.customProgramCacheKey = () => 'pgc-grow'
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, cut.uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <project_vertex>', '#include <project_vertex>\nvH = (modelMatrix * vec4(transformed, 1.)).y;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; uniform float uGrow;').replace('#include <clipping_planes_fragment>', 'if(vH > uGrow) discard;\n#include <clipping_planes_fragment>')
  }
  return m
}

/** Lit lettering on a flat panel. */
function sign(text: string, w: number, h: number, ink: string, back: string | null, power = 1) {
  const H = 128, W = Math.round(H * w / h)
  const map = paint(W, H, (g) => {
    if (back) { g.fillStyle = back; g.fillRect(0, 0, W, H) }
    g.fillStyle = ink
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let size = H * 0.74
    g.font = `800 ${size}px Bahnschrift, Arial Narrow, sans-serif`
    const fit = W * 0.88 / g.measureText(text).width
    if (fit < 1) size *= fit
    g.font = `800 ${size}px Bahnschrift, Arial Narrow, sans-serif`
    g.fillText(text, W / 2, H * 0.54)
  })
  const material = extend(new THREE.MeshStandardMaterial({ map, transparent: !back, alphaTest: back ? 0 : 0.4, roughness: 0.5 }), {
    uniforms: { ...cut.uniforms, power: { value: power } }, head: `${cut.head} uniform float power;`, color: cut.clip,
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * (.12 + 2.6 * uWindows) * power;',
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material)
  mesh.castShadow = false
  return mesh
}

function hang(mesh: THREE.Object3D, face: Face, s: number, y: number, out: number) {
  mesh.position.copy(face.at(s, y, out))
  mesh.rotation.y = face.turn
  return mesh
}

/** Two-tier hipped roof on a square pavilion, the shape locals recognise first. */
function pavilion(kit: Kit, x: number, z: number, size: number, y: number, h: number, turn: number, body = TONE.cream) {
  const r = size / 2, m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)
  const put = (mat: string, c: string, cx: number, cy: number, cz: number, w: number, hh: number, d: number) =>
    kit.add(mat, new THREE.BoxGeometry(w, hh, d), c, new THREE.Matrix4().makeTranslation(cx, cy, cz).premultiply(m))
  put('paint', body, 0, y + h / 2, 0, size, h, size)
  put('paint', TONE.shade, 0, y + h * 0.30, 0, size + 0.7, 0.45, size + 0.7)
  put('paint', TONE.white, 0, y + h - 0.35, 0, size + 1.2, 0.6, size + 1.2)
  for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) {
    put('glass', TONE.dark, i * size * 0.29, y + h * 0.63, s * r, size * 0.17, h * 0.34, 0.22)
    put('glass', TONE.dark, s * r, y + h * 0.63, i * size * 0.29, 0.22, h * 0.34, size * 0.17)
  }
  const rings = [[r + size * 0.19, 0], [r * 0.93, size * 0.17], [r * 0.80, size * 0.21], [r * 0.09, size * 0.56], [0.01, size * 0.60]]
  const pos: number[] = []
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < 4; k++) {
    const c = (ri: number[], q: number) => { const a = Math.PI / 4 + q * Math.PI / 2; return [Math.cos(a) * ri[0] * 1.4142, y + h + ri[1], Math.sin(a) * ri[0] * 1.4142] }
    const a = c(rings[i - 1], k), b = c(rings[i - 1], k + 1), d = c(rings[i], k), e = c(rings[i], k + 1)
    pos.push(...a, ...d, ...b, ...b, ...d, ...e)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  kit.add('roof', g, TONE.roof, m)
  // Pale ridge lines
  for (let k = 0; k < 4; k++) for (let i = 1; i < 4; i++) {
    const c = (ri: number[]) => { const a = Math.PI / 4 + k * Math.PI / 2; return new THREE.Vector3(Math.cos(a) * ri[0] * 1.4142, y + h + ri[1] + 0.06, Math.sin(a) * ri[0] * 1.4142).applyMatrix4(m) }
    kit.rod('paint', '#8fc7a0', c(rings[i - 1]), c(rings[i]), 0.13, 5)
  }
  put('paint', '#8fc7a0', 0, y + h + size * 0.62, 0, 0.35, 1.1, 0.35)
}

const ORDER = [SHOPS.phones, SHOPS.clothes, SHOPS.hijab, SHOPS.shoes, SHOPS.clothes, SHOPS.batik, SHOPS.phones, SHOPS.snacks, SHOPS.clothes, SHOPS.shutter]
let nextShop = 0

function shopRow(face: Face, s0: number, s1: number, count: number, w: number, out = 0.42) {
  for (let i = 0; i < count; i++) {
    const m = s0 + (s1 - s0) / count * (i + 0.5)
    face.panel('shop', shopCode(ORDER[nextShop++ % ORDER.length]), m - w / 2, m + w / 2, 0.25, 4.1, 0.2, out)
  }
}

/** The long cream façades: shops below, pink window band, blue glass, small windows and concrete ribs. */
function mall(face: Face, s0: number, s1: number, opt: { glass?: boolean; ribs?: boolean; band?: string; top?: number } = {}) {
  const w = s1 - s0, bays = Math.max(1, Math.round(w / 5.6)), small = Math.max(2, Math.round(w / 3.6)), top = opt.top ?? ROOF, band = opt.band ?? TONE.pink
  face.panel('paint', TONE.base, s0, s1, 0, 9, 0, 0.35)
  shopRow(face, s0, s1, bays, w / bays - 0.9)
  face.panel('paint', TONE.lime, s0, s1, 5.9, 6.5, 0.2, 1.5)
  face.panel('metal', TONE.grey, s0, s1, 4.4, 4.6, 0.3, 2.6)
  face.panel('paint', band, s0, s1, 9, 15.6, 0, 0.3)
  face.panel('paint', TONE.cream, s0, s1, 9, 9.5, 0.1, 0.62)
  face.panel('paint', TONE.cream, s0, s1, 15.1, 15.7, 0.1, 0.62)
  face.row('glass', TONE.glass, s0, s1, bays, w / bays * 0.62, 10.5, 14.1, 0.2, 0.44)
  if (opt.glass ?? true) {
    face.panel('glass', TONE.glass, s0 + 0.8, s1 - 0.8, 17.6, 26.4, 0.1, 0.48)
    face.panel('paint', band, s0 + 0.4, s1 - 0.4, 16.9, 17.6, 0.1, 0.72)
    face.panel('paint', band, s0 + 0.4, s1 - 0.4, 26.4, 27.1, 0.1, 0.72)
  }
  for (const y of [28.9, 33.1]) face.row('glass', '#33383b', s0, s1, small, 1.95, y, y + 1.75, 0.05, 0.2)
  face.panel('paint', TONE.shade, s0, s1, 31.6, 32.05, 0.05, 0.42)
  for (let i = 0; i < small; i += 2) face.panel('metal', '#c4c7c6', s0 + w / small * (i + 0.5) - 0.45, s0 + w / small * (i + 0.5) + 0.45, 27.6, 28.3, 0.1, 0.62)
  face.panel('paint', TONE.pink, s0, s1, 36.2, 36.75, 0.05, 0.5)
  if (opt.ribs ?? true) {
    const n = Math.max(2, Math.round(w / 3.4))
    face.row('paint', TONE.cream, s0, s1, n, 0.55, 34.6, top + 0.9, 0.1, 1.35)
    face.row('paint', TONE.cream, s0, s1, n, 0.55, top + 0.2, top + 0.95, -4.6, 1.35)
    for (const o of [1.0, -1.6, -4.3]) face.panel('paint', TONE.pink, s0, s1, top + 0.9, top + 1.25, o - 0.25, o + 0.25)
  }
}

/** Lime column with thin pink bands that marks the rounded corners. */
function striped(kit: Kit, face: Face, s0: number, s1: number, top: number) {
  face.panel('paint', TONE.lime, s0, s1, 0, top, 0.05, 0.9)
  for (let y = 6.5; y < top - 2; y += 2.7) face.panel('paint', TONE.pink, s0 - 0.04, s1 + 0.04, y, y + 0.75, 0.05, 1.08)
  face.panel('paint', TONE.cream, s0 - 0.3, s1 + 0.3, top - 0.7, top + 0.3, 0.05, 1.4)
  void kit
}

export interface Mall {
  group: THREE.Group
  outline: [number, number][]
  /** 0..1 lines of the finished building, drawn before it exists */
  blueprint: { value: number }
  /** 0..1 outlines of the old bus terminal */
  ghost: { value: number }
  crane: THREE.Group
  update(time: number): void
}

export function buildMall(data: CityData): Mall {
  const ring = data.modelled['way/119451617'].map(([x, y]) => [x, -y] as [number, number])
  const v = ring.map(([x, z]) => new THREE.Vector3(x, 0, z)), kit = new Kit(), group = new THREE.Group()
  const face = (i: number, j: number) => new Face(kit, v[i], v[j])
  const signs: THREE.Object3D[] = [], depth = growDepth()

  // Body: cream walls to the parapet, roof deck slightly below it.
  kit.prism('paint', TONE.cream, ring, 0, ROOF - 1.2)
  for (let i = 0; i < ring.length; i++) face(i, (i + 1) % ring.length).panel('paint', TONE.cream, 0, v[i].distanceTo(v[(i + 1) % ring.length]), ROOF - 1.4, ROOF, -0.6, 0.12)

  // West corner towards Jalan Dewi Sartika
  const nw = face(20, 0)
  striped(kit, nw, nw.length - 9, nw.length, ROOF + 1.5)
  mall(nw, 0.5, nw.length - 9.6, { glass: false })
  const west = face(0, 1)
  striped(kit, west, 0, 4.6, ROOF + 1.5)
  mall(west, 5, west.length - 4)
  west.panel('paint', TONE.red, west.length - 3.8, west.length - 0.4, 0, ROOF + 2.4, 0, 1)

  // Hotel side: white fins over the old parking decks, yellow frames
  const sw = face(1, 2), hotel = 25
  sw.panel('paint', '#7d6f95', 0.2, hotel, 7, ROOF - 4, 0, 0.3)
  sw.row('glass', '#4a3f63', 0.2, hotel, 17, 0.75, 8, ROOF - 5, 0.2, 0.42)
  sw.row('paint', TONE.white, 0.2, hotel, 18, 0.42, 7, ROOF - 3.6, 0.2, 1.0)
  for (let y = 10.6; y < ROOF - 5; y += 3.5) sw.panel('paint', '#d9d4e2', 0.2, hotel, y, y + 0.35, 0.2, 0.6)
  for (const [s, y, w, h] of [[3, 22, 3.4, 12], [16.5, 24.5, 3.4, 3.4], [21, 13, 3, 6.6], [8.6, 9, 6, 3.4]]) {
    for (const [a, b, c, d] of [[s, s + w, y, y + 0.45], [s, s + w, y + h, y + h + 0.45], [s, s + 0.45, y, y + h], [s + w - 0.45, s + w, y, y + h]]) sw.panel('paint', TONE.yellow, a, b, c, d, 0.6, 1.35)
  }
  sw.panel('paint', TONE.red, 0.2, hotel, 0, 5.2, 0, 0.5)
  shopRow(sw, 0.4, hotel, 5, 3.9, 0.56)
  sw.panel('paint', TONE.purple, 0.2, hotel, 5.2, 7, 0, 0.9)
  signs.push(hang(sign('hotel', 9, 2.4, '#ffffff', null, 1.4), sw, hotel - 5.4, ROOF - 2, 0.8))
  sw.panel('paint', TONE.cream, 0.2, hotel, ROOF - 3.6, ROOF + 0.4, 0, 0.6)
  mall(sw, hotel + 0.4, sw.length, { ribs: true })

  // South front with the big screen
  mall(face(2, 3), 0, face(2, 3).length)
  const south = face(3, 4)
  mall(south, 0, south.length, { glass: false })
  south.panel('metal', TONE.dark, 6.6, 17.8, 15.2, 34, 0.3, 1.5)

  // The rounded tip facing the crossroads
  const tip = face(4, 5), tip2 = face(5, 6), notch = face(6, 7)
  striped(kit, tip, 0, tip.length, ROOF + 2.6)
  striped(kit, tip2, 0, 4.4, ROOF + 2.6)
  mall(tip2, 4.8, tip2.length, { ribs: false })
  notch.panel('glass', TONE.glass, 0.3, notch.length, 9.4, 35, 0.05, 0.5)
  notch.panel('paint', TONE.base, 0, notch.length, 0, 9.2, 0, 0.5)
  shopRow(notch, 0.6, notch.length, 3, 4.6, 0.56)
  for (let y = 9.2; y < 36; y += 5.2) notch.panel('paint', TONE.pink, 0, notch.length, y, y + 0.55, 0.05, 0.8)

  // Main entrance tower
  const main = face(8, 9)
  for (const f of [face(7, 8), main, face(9, 10)]) f.panel('paint', TONE.tower, 0, f.length, 9, ROOF + 3, 0, 0.35)
  main.panel('paint', TONE.base, 0, main.length, 0, 9, 0, 0.45)
  main.panel('glass', TONE.glass, 3, main.length - 3, 10.5, 34, 0.2, 0.62)
  main.row('paint', TONE.tower, 3, main.length - 3, 4, 1.1, 9, 36, 0.2, 1.2)
  for (let y = 15; y < 34; y += 6.2) main.panel('paint', TONE.tower, 2.4, main.length - 2.4, y, y + 0.8, 0.2, 0.95)
  main.panel('paint', TONE.cream, 0, main.length, 36.6, 38, 0.1, 0.9)
  main.panel('paint', TONE.cream, 0, main.length, ROOF + 2, ROOF + 3.4, 0.1, 0.9)
  for (let i = 0; i < 5; i++) { const m = 3 + (main.length - 6) / 5 * (i + 0.5); main.panel('shop', shopCode([SHOPS.clothes, SHOPS.entrance, SHOPS.entrance, SHOPS.entrance, SHOPS.phones][i]), m - 2.4, m + 2.4, 0.2, 5, 0.35, 0.6) }
  main.panel('metal', TONE.white, 1, main.length - 1, 6.2, 6.7, 0.4, 7.6)
  main.panel('paint', TONE.red, 1, main.length - 1, 6.7, 7.9, 6.9, 7.6)
  signs.push(hang(sign('PUSAT GROSIR CILILITAN', 25, 1.15, '#ffffff', TONE.red, 0.6), main, main.length / 2, 7.3, 7.66))
  // Two leaning masts hold the entrance canopy
  for (const s of [main.length * 0.3, main.length * 0.62]) {
    const foot = main.at(s, 0, 6.6), head = main.at(s + 2.2, 34.5, 2.2)
    kit.rod('metal', TONE.white, foot, head, 0.26)
    for (const d of [-7, -3.5, 3.5, 7]) kit.rod('metal', '#c9cdd0', head, main.at(s + d, 6.7, 7.2), 0.045, 5)
  }
  main.panel('paint', TONE.white, 11.5, 22.5, ROOF - 2.6, ROOF + 2, 0.7, 1.5)
  signs.push(hang(sign('PGC', 10, 4.2, '#c8321f', '#e9e9e4', 0.26), main, 17, ROOF - 0.3, 1.56))

  // Long wing along Jalan Mayjen Sutoyo
  const wing = face(10, 11), wing2 = face(11, 12)
  nextShop = 0
  mall(wing, 0, wing.length)
  striped(kit, wing, wing.length * 0.52, wing.length * 0.52 + 3.2, ROOF + 1)
  mall(wing2, 0, wing2.length, { glass: false })
  for (const [i, j] of [[12, 13], [13, 14], [14, 15]]) { const f = face(i, j); if (f.length > 4) mall(f, 0, f.length, { ribs: false }) }
  // The back is plainer: bands and small windows
  for (const [i, j] of [[15, 16], [16, 17], [17, 18], [18, 19], [19, 20]]) {
    const f = face(i, j)
    f.panel('paint', TONE.base, 0, f.length, 0, 6, 0, 0.3)
    for (const y of [15.4, 26.6, 36.2]) f.panel('paint', TONE.pink, 0, f.length, y, y + 0.6, 0, 0.45)
    for (const y of [10, 19, 23, 29, 33]) f.row('glass', '#33383b', 0, f.length, Math.max(2, Math.round(f.length / 4.4)), 2, y, y + 1.8, 0, 0.18)
  }

  // Shop signs with general words, not brands
  const word = (f: Face, s: number, text: string, w: number, ink: string, back: string) => signs.push(hang(sign(text, w, 1.5, ink, back, 0.9), f, s, 7.7, 0.62))
  word(south, 4, 'AYAM GORENG', 6.4, '#ffffff', '#b3151b'); word(south, 12.5, 'KOPI', 4, '#3a2413', '#e9d9b8')
  word(face(2, 3), 6, 'BUSANA MUSLIM', 7.6, '#ffffff', '#17633a'); word(tip2, 9, 'BIOSKOP', 5.6, '#f3d679', '#1c1c20')
  word(wing, 7, 'SERVIS HP', 6, '#ffffff', '#174b9c'); word(wing, 17, 'BATIK', 5, '#5a2d0c', '#e7c98a'); word(wing, 41, 'AKSESORIS', 6, '#ffffff', '#b42f6d')
  word(west, 14, 'SEPATU & TAS', 6.6, '#ffffff', '#1f5d77'); word(west, 26, 'PULSA', 4.4, '#ffffff', '#c0451a'); word(sw, 31, 'JAM TANGAN', 5.6, '#20242a', '#f0c63a')

  const banner = (f: Face, s: number, y: number, w: number, h: number, lines: string[], ink: string, back: string) => {
    const map = paint(256, Math.round(256 * h / w), (g) => {
      const H = g.canvas.height
      g.fillStyle = back
      g.fillRect(0, 0, 256, H)
      g.fillStyle = 'rgba(255,255,255,.14)'
      g.beginPath(); g.moveTo(0, H * 0.55); g.lineTo(256, H * 0.38); g.lineTo(256, H * 0.62); g.lineTo(0, H * 0.79); g.fill()
      g.fillStyle = ink
      g.textAlign = 'center'
      lines.forEach((t, i) => {
        g.font = '800 88px Bahnschrift, Arial Narrow, sans-serif'
        g.font = `800 ${88 * Math.min(1.2, 224 / g.measureText(t).width)}px Bahnschrift, Arial Narrow, sans-serif`
        g.fillText(t, 128, H * 0.3 + i * 96)
      })
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), extend(new THREE.MeshStandardMaterial({ map, roughness: 0.7, side: THREE.DoubleSide }), { uniforms: cut.uniforms, head: cut.head, color: cut.clip, glow: 'totalEmissiveRadiance += diffuseColor.rgb * uWindows * .35;' }))
    mesh.castShadow = true
    mesh.customDepthMaterial = depth
    signs.push(hang(mesh, f, s, y, 0.95))
  }
  banner(wing, 5.4, 22, 4.4, 10.5, ['GROSIR', 'BAJU', 'ANAK'], '#ffffff', '#c8232c')
  banner(wing, 22, 22, 4.4, 10.5, ['PUSAT', 'HP &', 'PULSA'], '#ffe14d', '#1b3f8f')
  banner(wing, 40, 22, 4.4, 10.5, ['BATIK', 'MURAH'], '#fff3d6', '#7a3b12')
  banner(tip2, 9.2, 31.6, 5.2, 6.4, ['BUKA', 'TIAP', 'HARI'], '#ffffff', '#16713f')

  // Corner pavilions
  pavilion(kit, 32, 49, 14.6, ROOF + 2.4, 5.4, main.turn)
  pavilion(kit, -4, 64, 10.4, ROOF, 4.6, 0.35)
  pavilion(kit, -47, 47, 8.8, ROOF, 4.4, 0.75)
  pavilion(kit, 63, 3, 8.8, ROOF, 4.4, wing.turn)
  pavilion(kit, 77, -27, 9.6, ROOF, 4.6, 0.05)
  pavilion(kit, -92, -20, 8.8, ROOF, 4.4, 0.35)

  // Roof: plant rooms, tanks, chillers, and the two aerial masts seen in every photo
  for (const [x, z, w, h, d] of [[-30, 5, 24, 4.5, 14], [18, -14, 30, 3.6, 16], [40, -20, 12, 5, 10], [-60, -12, 16, 3.4, 12]]) kit.box('paint', TONE.shade, x, ROOF - 1.2 + h / 2, z, w, h, d, 0.12)
  for (let i = 0; i < 12; i++) kit.box('metal', '#a9aeb0', -20 + (i % 6) * 4.4, ROOF + 0.2, 26 + Math.floor(i / 6) * 4.6, 3, 2.4, 3)
  for (const [x, z, h] of [[-38, 22, 27], [-14, 18, 21]]) {
    const n = 11
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const p = (t: number, q: number) => { const r = 1 - 0.62 * t, a = q * 2.094; return new THREE.Vector3(x + Math.cos(a) * r, ROOF - 1 + h * t, z + Math.sin(a) * r) }
      kit.rod('metal', i % 4 < 2 ? '#c8403a' : '#e7e7e5', p(i / n, k), p((i + 1) / n, k), 0.09, 5)
      kit.rod('metal', '#d6d6d4', p(i / n, k), p((i + 1) / n, k + 1), 0.05, 4)
    }
  }

  const solid = kit.build(materials(), depth)
  group.add(solid, ...signs)

  // The screen shows its own welcome loop.
  const screen = paint(360, 640, () => undefined), ctx = (screen.image as HTMLCanvasElement).getContext('2d')
  const led = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 18), extend(new THREE.MeshStandardMaterial({ map: screen, roughness: 0.4 }), {
    uniforms: cut.uniforms, head: cut.head, color: cut.clip,
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * (1.1 - .25 * uWindows); diffuseColor.rgb *= .1;',
  }))
  hang(led, south, 12.2, 24.6, 1.56)
  group.add(led)

  const blueprint = { value: 0 }, ghost = { value: 0 }
  group.add(outlineOf(solid, blueprint))
  const old = terminal(ghost)
  group.add(old)
  const crane = towerCrane()
  group.add(crane)

  let shown = -1
  const update = (time: number) => {
    EDGE.value = GROW.value < ROOF + 24 ? 1 : 0
    const slide = Math.floor(time / 1.6) % 4
    if (!ctx || slide === shown) return
    shown = slide
    const [back, ink, lines] = ([['#e23d28', '#ffffff', ['SELAMAT', 'DATANG', 'DI PGC']], ['#0f8f4a', '#ffffff', ['GROSIR', '&', 'ECERAN']], ['#1746a2', '#ffe14d', ['TERIMA', 'SERVIS', 'HP']], ['#f2b01e', '#38210c', ['HATI-HATI', 'DI', 'JALAN']]] as const)[slide]
    ctx.fillStyle = back
    ctx.fillRect(0, 0, 360, 640)
    ctx.fillStyle = 'rgba(255,255,255,.12)'
    ctx.beginPath(); ctx.arc(300, 110, 210, 0, 7); ctx.fill()
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    lines.forEach((t, i) => {
      ctx.font = '800 92px Bahnschrift, Arial Narrow, sans-serif'
      const k = Math.min(1, 320 / ctx.measureText(t).width)
      ctx.font = `800 ${92 * k}px Bahnschrift, Arial Narrow, sans-serif`
      ctx.fillText(t, 180, 250 + i * 108)
    })
    screen.needsUpdate = true
  }
  update(0)
  return { group, outline: ring, blueprint, ghost, crane, update }
}

const glowLines = (g: THREE.BufferGeometry, power: { value: number }, color: number, rule: string) => {
  const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { power, uGrow: GROW, color: { value: new THREE.Color(color) }, uMirror: U.uMirror },
    vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
    fragmentShader: `varying vec3 w; uniform float power, uGrow; uniform vec3 color; void main(){ float a = power; ${rule} if(a <= .002) discard; gl_FragColor = vec4(color * a, 1.); }`,
  }))
  m.frustumCulled = false
  m.renderOrder = 15
  return m
}

/** Outline of the whole building, visible only above the floor that is already built. */
function outlineOf(solid: THREE.Group, power: { value: number }) {
  const pts: number[] = []
  for (const mesh of solid.children) {
    if (!(mesh instanceof THREE.Mesh) || !['paint', 'glass', 'roof'].includes(mesh.name)) continue
    pts.push(...Array.from(new THREE.EdgesGeometry(mesh.geometry, 40).attributes.position.array))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return glowLines(g, power, 0xffd9a0, 'a *= smoothstep(-.2, .6, w.y - uGrow) * .5;')
}

/**
 * The bus terminal that stood here before the mall. No plan of it was found, so
 * this is an illustration: platforms, parking bays and buses as light only.
 */
function terminal(power: { value: number }) {
  const pts: number[] = [], bodies: THREE.Matrix4[] = [], line = (a: number[], b: number[]) => pts.push(...a, ...b)
  const cage = (x: number, z: number, w: number, h: number, d: number, turn: number, y = 0) => {
    const c = Math.cos(turn), s = Math.sin(turn), p = (i: number, j: number, k: number) => { const a = (i - 0.5) * w, b = (k - 0.5) * d; return [x + a * c + b * s, y + j * h, z - a * s + b * c] }
    for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]]) for (const j of [0, 1]) line(p(a & 1, j, a >> 1), p(b & 1, j, b >> 1))
    for (let q = 0; q < 4; q++) line(p(q & 1, 0, q >> 1), p(q & 1, 1, q >> 1))
    return p
  }
  for (let r = 0; r < 4; r++) {
    const z = 30 - r * 19, x0 = -52 + r * 5 - (r > 2 ? 20 : 0), x1 = 26 + r * 13
    cage((x0 + x1) / 2, z, x1 - x0, 0.3, 4.2, 0)
    cage((x0 + x1) / 2, z, x1 - x0, 0.35, 6.4, 0, 4.4)
    bodies.push(new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, 4.58, z), new THREE.Quaternion(), new THREE.Vector3(x1 - x0, 0.35, 6.4)))
    for (let x = x0 + 3; x < x1; x += 9) line([x, 0.3, z], [x, 4.4, z])
    for (let x = x0 + 5; x < x1 - 4; x += 5.4) {
      if ((x * 7 + r * 13) % 5 < 1.2) continue
      const p = cage(x, z - 9.4, 2.5, 2.9, 10.5, 0.5, 0.35)
      bodies.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 1.8, z - 9.4), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5), new THREE.Vector3(2.5, 2.9, 10.5)))
      for (const k of [0.42, 0.78]) { line(p(0, k, 0), p(0, k, 1)); line(p(1, k, 0), p(1, k, 1)) }
      for (let i = 1; i < 7; i++) for (const e of [0, 1]) line(p(e, 0.42, i / 7), p(e, 0.78, i / 7))
      line(p(0, 0.42, 0), p(1, 0.42, 0))
    }
  }
  const g = new THREE.BufferGeometry(), group = new THREE.Group()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  group.add(glowLines(g, power, 0xffb765, 'a *= 2.1 + .5 * sin(w.x * .7 + w.z * .4);'))
  const veil = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { power, uMirror: U.uMirror },
    vertexShader: 'varying float h; void main(){ h = position.y + .5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying float h; uniform float power; void main(){ gl_FragColor = vec4(vec3(1., .62, .28) * power * (.20 - .13 * h), 1.); }',
  }), bodies.length)
  bodies.forEach((m, i) => veil.setMatrixAt(i, m))
  veil.frustumCulled = false
  veil.renderOrder = 14
  group.add(veil)
  return group
}

/** A yellow tower crane that stands while the floors rise. */
function towerCrane() {
  const kit = new Kit(), y = '#e2a71d', p = (a: number, h: number, b: number) => new THREE.Vector3(a, h, b)
  const truss = (from: THREE.Vector3, to: THREE.Vector3, r: number, n: number) => {
    const d = to.clone().sub(from), u = Math.abs(d.y) > 1 ? p(1, 0, 0) : p(0, 1, 0), w = p(0, 0, 1)
    const q = (t: number, k: number) => from.clone().addScaledVector(d, t).addScaledVector(u, (k & 1 ? 1 : -1) * r).addScaledVector(w, (k & 2 ? 1 : -1) * r)
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      kit.rod('steel', y, q(i / n, k), q((i + 1) / n, k), 0.11, 4)
      kit.rod('steel', y, q(i / n, k), q((i + 1) / n, k ^ (i % 2 ? 1 : 2)), 0.06, 4)
    }
  }
  const top = 74
  truss(p(0, 0, 0), p(0, top, 0), 0.9, 34)
  const group = new THREE.Group(), steel = { steel: extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 }), {}) }
  group.add(kit.build(steel))
  truss(p(-15, top, 0), p(46, top, 0), 0.8, 28)
  kit.rod('steel', y, p(0, top, 0), p(0, top + 8, 0), 0.4)
  kit.rod('steel', '#777777', p(0, top + 8, 0), p(32, top + 0.8, 0), 0.06, 4).rod('steel', '#777777', p(0, top + 8, 0), p(-13, top + 0.8, 0), 0.06, 4)
  kit.box('steel', '#8b8b87', -13, top - 1.6, 0, 3.6, 3.4, 2.4).box('steel', '#f1f1ec', 1.8, top - 1.4, 1.5, 1.7, 2, 1.7)
  kit.rod('steel', '#333333', p(30, top, 0), p(30, top - 22, 0), 0.05, 4).box('steel', '#c9c4b7', 30, top - 23, 0, 5, 1.6, 1.4)
  const jib = kit.build(steel)
  jib.name = 'jib'
  group.add(jib)
  group.position.set(8, 0, -6)
  return group
}
