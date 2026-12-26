import * as THREE from 'three'
import { Face, Kit, paint } from '../engine/kit'
import { extend, random } from '../engine/shared'

const at = (x: number, y: number, h = 0) => new THREE.Vector3(x, h, -y)

/** Footbridge line and stairs, from OpenStreetMap (ways 512054490, 590649599, 590649600, 1109083588). */
export const BRIDGE = { east: at(92, -55), middle: at(74.5, -43.5), west: at(59, -33), deck: 6.2 }

function plainMaterials() {
  const p = (o: THREE.MeshStandardMaterialParameters, s = {}) => extend(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), s)
  return {
    paint: p({ roughness: 0.78 }, { color: 'diffuseColor.rgb *= .82 + .3 * fbm(vWp.xz * 1.1 + vWp.y * .7);' }),
    metal: p({ roughness: 0.45, metalness: 0.55 }),
    sheet: p({ roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }, { color: 'diffuseColor.rgb *= .78 + .3 * smoothstep(.2, .8, abs(fract(dot(vWp.xz, vec2(.62, .78)) * 4.) - .5) * 2.);' }),
    glass: p({ roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.38, envMapIntensity: 1.4 }),
    lit: p({ roughness: 0.4 }, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * (.15 + 4.5 * uLamp);' }),
  }
}

function railing(kit: Kit, f: Face, s0: number, s1: number, y0: number, y1: number, out: number, color: string) {
  const n = Math.max(2, Math.round((s1 - s0) / 0.22)), a = (t: number, h: number) => f.at(s0 + (s1 - s0) * t, y0 + (y1 - y0) * t + h, out)
  kit.rod('metal', color, a(0, 1.12), a(1, 1.12), 0.035, 6).rod('metal', color, a(0, 0.12), a(1, 0.12), 0.025, 5)
  for (let i = 0; i <= n; i++) kit.rod('metal', color, a(i / n, 0.1), a(i / n, 1.1), i % 9 ? 0.012 : 0.032, 4)
}

/** Shallow arch of corrugated sheet over a walkway that may slope. */
function canopy(kit: Kit, f: Face, s0: number, s1: number, y0: number, y1: number, half: number, color: string) {
  const pos: number[] = [], n = 8, slices = Math.max(1, Math.round((s1 - s0) / 3))
  const p = (i: number, k: number) => {
    const t = i / slices, a = (k / n - 0.5) * 2
    return f.at(s0 + (s1 - s0) * t, y0 + (y1 - y0) * t + 0.55 * (1 - a * a), a * half).toArray()
  }
  for (let i = 0; i < slices; i++) for (let k = 0; k < n; k++) pos.push(...p(i, k), ...p(i, k + 1), ...p(i + 1, k), ...p(i, k + 1), ...p(i + 1, k + 1), ...p(i + 1, k))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  kit.add('sheet', g, color)
}

function walkway(kit: Kit, a: THREE.Vector3, b: THREE.Vector3, y: number) {
  const f = new Face(kit, a, b), L = f.length, w = 1.75
  f.panel('paint', '#8f9395', -0.6, L + 0.6, y - 0.55, y, -w, w)
  for (const o of [-w, w]) {
    f.panel('paint', '#b9bdbe', -0.6, L + 0.6, y - 0.75, y + 0.1, o - 0.1, o + 0.1)
    railing(kit, f, 0, L, y, y, o, '#c3c7c8')
    for (let s = 0; s <= L + 0.1; s += L / Math.round(L / 3)) kit.rod('metal', '#d7dadb', f.at(s, y, o), f.at(s, y + 2.75, o), 0.05, 6)
    kit.rod('metal', '#d7dadb', f.at(0, y + 2.75, o), f.at(L, y + 2.75, o), 0.05, 6)
  }
  canopy(kit, f, -1, L + 1, y + 2.75, y + 2.75, w + 0.45, '#cdd2d3')
  for (let s = 2; s < L; s += 4.5) f.panel('lit', '#fff1d2', s - 0.55, s + 0.55, y + 3, y + 3.06, -0.12, 0.12)
  return f
}

function pillars(kit: Kit, p: THREE.Vector3, along: THREE.Vector3, y: number) {
  const side = new THREE.Vector3(-along.z, 0, along.x)
  for (const s of [-1.1, 1.1]) {
    const c = p.clone().addScaledVector(side, s)
    kit.rod('paint', '#a9abab', c.clone().setY(0), c.clone().setY(y - 0.7), 0.42, 16)
  }
  kit.box('paint', '#9b9e9e', p.x, y - 0.85, p.z, 0.9, 0.5, 3.6, Math.atan2(-along.z, along.x))
}

function stairs(kit: Kit, top: THREE.Vector3, foot: THREE.Vector3, y: number, color: string, roof = true) {
  const f = new Face(kit, top, foot), L = f.length, n = 34
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n * L, h = y * (1 - (i + 1) / n)
    f.panel('paint', '#8b8f90', s - L / n / 2, s + L / n / 2 + 0.02, h - 0.16, h + y / n, -1.15, 1.15)
  }
  for (const o of [-1.2, 1.2]) {
    for (let i = 0; i < 12; i++) {
      const s = (i + 0.5) / 12 * L, h = y * (1 - (i + 0.5) / 12)
      kit.add('paint', new THREE.BoxGeometry(Math.hypot(L, y) / 12 + 0.05, 0.62, 0.12), color, new THREE.Matrix4().makeRotationZ(-Math.atan2(y, L)).premultiply(new THREE.Matrix4().makeRotationY(f.turn)).setPosition(f.at(s, h, o)))
    }
    railing(kit, f, 0, L, y, 0, o, '#c3c7c8')
    if (roof) for (let i = 0; i <= 8; i++) kit.rod('metal', '#d7dadb', f.at(L * i / 8, y * (1 - i / 8), o), f.at(L * i / 8, y * (1 - i / 8) + 2.7, o), 0.045, 6)
  }
  if (roof) canopy(kit, f, 0, L, y + 2.7, 2.7, 1.6, '#cdd2d3')
  for (const t of [0.34, 0.68]) { const p = f.at(L * t, 0); kit.rod('paint', '#a9abab', p, p.clone().setY(y * (1 - t) - 0.3), 0.26, 12) }
}

function label(text: string, sub: string, w: number, h: number, back: string, ink = '#ffffff', glow = 1) {
  const map = paint(Math.round(256 * w / h), 256, (g) => {
    const W = g.canvas.width
    g.fillStyle = back
    g.fillRect(0, 0, W, 256)
    g.fillStyle = ink
    g.textAlign = 'center'
    const fit = (t: string, size: number) => { g.font = `700 ${size}px Bahnschrift, Arial Narrow, sans-serif`; const k = Math.min(1, W * 0.88 / g.measureText(t).width); g.font = `700 ${size * k}px Bahnschrift, Arial Narrow, sans-serif` }
    fit(text, sub ? 112 : 150)
    g.fillText(text, W / 2, sub ? 128 : 178)
    if (sub) { fit(sub, 74); g.fillText(sub, W / 2, 216) }
  })
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), extend(new THREE.MeshStandardMaterial({ map, roughness: 0.45 }), { glow: `totalEmissiveRadiance += diffuseColor.rgb * uLamp * ${(1.1 * glow).toFixed(2)};` }))
}

/** Footbridge between Halte Cililitan and the mall, with its red ramp into the second floor. */
export function buildBridge(wall: { a: THREE.Vector3; b: THREE.Vector3 }) {
  const kit = new Kit(), group = new THREE.Group(), { east, middle, west, deck } = BRIDGE
  const a = walkway(kit, east, middle, deck), b = walkway(kit, middle, west, deck)
  for (const [p, d] of [[a.at(0.6, 0), a.dir], [a.at(a.length * 0.52, 0), a.dir], [b.at(0.4, 0), b.dir], [b.at(b.length - 0.6, 0), b.dir]] as const) pillars(kit, p, d, deck)
  stairs(kit, at(91, -56.6), at(78.4, -74.6), deck, '#a93029')
  stairs(kit, at(73, -45), at(58.4, -65), deck, '#a93029')
  stairs(kit, at(61.4, -31.4), at(80.6, -7.6), deck, '#a93029')

  // Enclosed red ramp climbing along the façade
  const f = new Face(kit, wall.a, wall.b), s = west.clone().sub(wall.a).dot(f.dir), gap = west.clone().sub(wall.a).dot(f.normal)
  const link = new Face(kit, west, f.at(s, 0, 2.2))
  link.panel('paint', '#a93029', -0.5, link.length + 1.4, deck - 0.9, deck + 0.1, -1.9, 1.9)
  canopy(kit, link, -0.6, link.length + 1.4, deck + 2.9, deck + 2.9, 2.2, '#c4cacb')
  for (const o of [-1.8, 1.8]) for (let q = 0; q <= link.length; q += 1.6) kit.rod('metal', '#e4e6e6', link.at(q, deck, o), link.at(q, deck + 2.9, o), 0.05, 6)
  const run = 13, rise = 5.4
  for (let i = 0; i < 12; i++) {
    const t = (i + 0.5) / 12, m = new THREE.Matrix4().makeRotationZ(-Math.atan2(rise, run)).premultiply(new THREE.Matrix4().makeRotationY(f.turn))
    kit.add('paint', new THREE.BoxGeometry(run / 12 + 0.35, 1.5, 3.4), '#a93029', m.clone().setPosition(f.at(s - run * t, deck + rise * t - 0.4, 2.1)))
    kit.rod('metal', '#e9ebeb', f.at(s - run * t, deck + rise * t, 3.8), f.at(s - run * t, deck + rise * t + 2.9, 3.8), 0.06, 6)
  }
  canopy(kit, new Face(kit, f.at(s + 1.6, 0, 2.1), f.at(s - run - 1, 0, 2.1)), 0, run + 2.6, deck + 2.6, deck + rise + 3.2, 2.1, '#c4cacb')
  kit.rod('paint', '#a9abab', f.at(s, 0, 3.4), f.at(s, deck - 0.8, 3.4), 0.34, 14).rod('paint', '#a9abab', f.at(s - 9, 0, 3.4), f.at(s - 9, deck + 2.6, 3.4), 0.34, 14)
  void gap

  group.add(kit.build(plainMaterials()))
  const board = label('Halte Bus Transjakarta', 'Cililitan  →', 4.6, 1.9, '#0a6b43')
  board.position.copy(b.at(b.length * 0.5, deck + 0.3, 1.98))
  board.rotation.y = b.turn
  const back = board.clone()
  back.position.copy(b.at(b.length * 0.5, deck + 0.3, -1.98))
  back.rotation.y = b.turn + Math.PI
  group.add(board, back)
  return group
}

/** Halte Cililitan after its 2023 revitalisation: white panels, tall slots, dark lifted roof. */
export function buildStation(outline: [number, number][]) {
  const [p0, p1, p2, p3] = outline.map(([x, y]) => at(x, y)), kit = new Kit(), group = new THREE.Group()
  const faces = [new Face(kit, p1, p2), new Face(kit, p2, p3), new Face(kit, p3, p0), new Face(kit, p0, p1)]
  const long = [faces[1], faces[3]]
  kit.prism('paint', '#43474b', [p0, p1, p2, p3].map((p) => [p.x, p.z] as [number, number]).reverse(), 0, 1.05)
  for (const f of long) {
    const L = f.length
    f.panel('paint', '#33373a', 0, L, 0, 1.05, 0, 0.12)
    for (const [s0, s1] of [[0.4, L * 0.24], [L * 0.62, L - 0.4]]) {
      f.panel('paint', '#e6e8e6', s0, s1, 1.05, 4, -0.18, 0.02)
      const n = Math.round((s1 - s0) / 2.1)
      f.row('glass', '#1a1f24', s0, s1, n, 0.42, 1.5, 3.7, -0.1, 0.05)
      for (let i = 1; i < n; i++) f.panel('paint', '#b9bcba', s0 + (s1 - s0) * i / n - 0.02, s0 + (s1 - s0) * i / n + 0.02, 1.05, 4, 0, 0.035)
    }
    f.row('paint', '#dfe2e0', L * 0.26, L * 0.6, 6, 1.2, 1.05, 2.25, -0.2, 0)
    f.row('metal', '#3b3f43', L * 0.24, L * 0.62, 5, 0.18, 1.05, 4.6, -0.3, -0.1)
    f.panel('paint', '#4b5054', -0.6, L + 0.6, 4, 4.75, -0.1, 0.35)
    f.panel('lit', '#fff4da', 1, L - 1, 3.93, 3.99, -0.7, -0.45)
  }
  const mid = p0.clone().add(p1).add(p2).add(p3).multiplyScalar(0.25), f = faces[3], tilt = new THREE.Matrix4().makeRotationX(0.07)
  kit.add('sheet', new THREE.BoxGeometry(f.length + 3.4, 0.34, 9.8), '#5a5f64', new THREE.Matrix4().makeRotationY(f.turn).multiply(tilt).setPosition(mid.x, 5.15, mid.z))
  group.add(kit.build(plainMaterials()))
  long.forEach((g, i) => {
    const s = label('Cililitan', '', 5.4, 0.78, '#1d2430')
    s.position.copy(g.at(g.length * 0.42, 4.37, 0.38))
    s.rotation.y = g.turn
    group.add(s)
    const n = label(i ? '7' : '5C', '', 0.7, 0.7, i ? '#d5185a' : '#2a9ad4')
    n.position.copy(g.at(g.length * 0.42 - 3.4, 4.37, 0.39))
    n.rotation.y = g.turn
    group.add(n)
  })
  return group
}

/** Direction signs, planters and street stalls around the crossroads. Positions are illustrative. */
export function buildFurniture() {
  const kit = new Kit(), group = new THREE.Group(), rnd = random(31)
  const gantry = (x: number, y: number, turn: number, text: string, sub: string) => {
    const p = at(x, y)
    kit.rod('metal', '#9aa0a2', p, p.clone().setY(6.4), 0.09, 8)
    const s = label(text, sub, 3.5, 1.5, '#0a6b43')
    s.position.set(p.x, 5.5, p.z)
    s.rotation.y = turn
    group.add(s)
    kit.box('metal', '#7c8283', p.x - Math.sin(turn) * 0.06, 5.5, p.z - Math.cos(turn) * 0.06, 3.6, 1.6, 0.06, turn)
  }
  gantry(-3, -190, 0, '← Condet', 'Cawang ↑')
  gantry(38, -200, Math.PI, 'Kp. Rambutan ↑', 'Bogor ↑')
  gantry(-30, -86, 0.5, '← Dewi Sartika', 'Cawang →')

  // Stalls with bright umbrellas along the pavement below the mall
  const tint = ['#d9402f', '#2b7fc4', '#e9b52a', '#2d9a57', '#c4457e', '#ef7d2b']
  const spots: [number, number][] = [[33, -70], [30, -78], [24, -80], [66, -23], [70, -18], [-54, -72], [-60, -66], [-66, -59], [96, -62], [100, -57], [88, -70], [-20, -86], [-26, -83]]
  for (const [x, y] of spots) {
    const c = tint[Math.floor(rnd() * tint.length)], p = at(x, y), t = rnd() * 3
    kit.box('paint', ['#b9c4c9', '#7aa5c0', '#c98d4e'][Math.floor(rnd() * 3)], p.x, 0.75, p.z, 1.7, 0.85, 0.85, t)
    kit.box('paint', '#40362c', p.x, 0.25, p.z, 1.5, 0.3, 0.7, t)
    kit.box('lit', '#ffe9b8', p.x, 1.24, p.z, 1.3, 0.05, 0.5, t)
    kit.rod('metal', '#d0d0cc', p, p.clone().setY(2.5), 0.03, 6)
    kit.add('sheet', new THREE.ConeGeometry(1.5, 0.62, 10, 1, true), c, new THREE.Matrix4().makeTranslation(p.x, 2.42, p.z))
  }
  // Clothes rails pushed out in front of the shops
  const a = at(43.49, -37.36), d = new THREE.Vector3(34.2, 0, -42.36).normalize(), n = new THREE.Vector3(-d.z, 0, d.x), turn = Math.atan2(-d.z, d.x)
  for (const s of [19, 22.4, 26, 33.5, 37, 41.5, 45, 49]) {
    const c = a.clone().addScaledVector(d, s).addScaledVector(n, 1.35)
    for (const e of [-0.85, 0.85]) kit.rod('metal', '#c9cdce', c.clone().addScaledVector(d, e), c.clone().addScaledVector(d, e).setY(1.55), 0.02, 6)
    kit.rod('metal', '#c9cdce', c.clone().addScaledVector(d, -0.85).setY(1.55), c.clone().addScaledVector(d, 0.85).setY(1.55), 0.018, 6)
    for (let i = 0; i < 15; i++) {
      const p = c.clone().addScaledVector(d, -0.78 + i * 0.111), h = 0.62 + rnd() * 0.34
      kit.box('paint', new THREE.Color().setHSL(rnd(), 0.2 + rnd() * 0.5, 0.25 + rnd() * 0.5), p.x, 1.5 - h / 2, p.z, 0.05, h, 0.42, turn + (rnd() - 0.5) * 0.25)
    }
  }
  // Planters on the median, as in the older photos
  for (let i = 0; i < 9; i++) {
    const p = at(23 + i * 0.2, -178 - i * 7.4)
    kit.add('paint', new THREE.CylinderGeometry(0.62, 0.5, 1.05, 12), '#a65a3a', new THREE.Matrix4().makeTranslation(p.x, 0.6, p.z))
    kit.add('paint', new THREE.IcosahedronGeometry(0.78, 1), '#3f6b2c', new THREE.Matrix4().makeScale(1, 0.85, 1).setPosition(p.x, 1.55, p.z))
  }
  group.add(kit.build(plainMaterials()))
  return group
}
