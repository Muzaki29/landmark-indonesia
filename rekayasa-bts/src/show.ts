import * as THREE from 'three'
import { Kit } from '../../film/src/engine/kit'
import { NOISE, U, extend, random } from '../../film/src/engine/shared'
import { BOWL, LEVEL, MASTS, PANELS, ROUND, SCREEN, STAGE, ground, outline, spot } from './bowl'
import { ROOM, SCREEN_PICTURE, STAGE_LIGHT } from './glow'
import { SECTIONS } from './seats'
import { G, GRADE } from './viewer'

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const UP = v3(0, 1, 0)
const BLACK = '#101114', STEEL = '#2b2d31'

/** Length of one banner of three screens. */
const BANNER = Math.max(...PANELS.map((p) => p.from + Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]))) + 1.35

/** Both sides of every screen; the picture reads from left to right on each side. */
function screens(out: number) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  for (const p of PANELS) {
    const d = v3(p.b[0] - p.a[0], 0, p.b[1] - p.a[1]), l = d.length(), n = d.normalize().clone().cross(UP)
    for (const side of [1, -1]) {
      const base = pos.length / 3, along = (s: number) => (side > 0 ? p.from + s : BANNER - p.from - s) + p.end * 40
      for (const [s, y] of [[0, 0], [l, 0], [l, 1], [0, 1]]) {
        pos.push(p.a[0] + d.x * s + n.x * side * out, SCREEN.low + (SCREEN.high - SCREEN.low) * y, p.a[1] + d.z * s + n.z * side * out)
        nor.push(n.x * side, 0, n.z * side)
        uv.push(along(s), y)
      }
      idx.push(...(side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => base + i))
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/** Points on top of the trusses where lamps hang. */
export const LAMPS = PANELS.flatMap((p) => Array.from({ length: 9 }, (_, i) => { const t = (i + 0.5) / 9; return v3(p.a[0] + (p.b[0] - p.a[0]) * t, 20.3, p.a[1] + (p.b[1] - p.a[1]) * t) }))

/** Everything that stands on the stage and beside it. Black steel, two banners of screens, fences, tents. */
export function buildStage() {
  const kit = new Kit()
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number, color = STEEL, material = 'steel') => {
    const d = b.clone().sub(a), l = d.length()
    kit.add(material, new THREE.CylinderGeometry(r, r, l, 4, 1, true), color, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), v3(1, 1, 1)))
  }
  /** A square lattice beam from `a` to `b`. */
  const lattice = (a: THREE.Vector3, b: THREE.Vector3, wide: number, step: number, side: THREE.Vector3, r = 0.055) => {
    const d = b.clone().sub(a), l = d.length(), n = Math.max(1, Math.round(l / step)), other = d.normalize().clone().cross(side).normalize(), h = wide / 2
    const corner = (i: number, t: number) => a.clone().addScaledVector(d, t * l).addScaledVector(side, (i === 0 || i === 3 ? -1 : 1) * h).addScaledVector(other, (i < 2 ? -1 : 1) * h)
    for (let i = 0; i < 4; i++) {
      bar(corner(i, 0), corner(i, 1), r)
      for (let k = 0; k < n; k++) { bar(corner(i, k / n), corner((i + 1) % 4, (k + 1) / n), r * 0.55); bar(corner(i, (k + 1) / n), corner((i + 1) % 4, (k + 1) / n), r * 0.55) }
    }
  }
  for (const m of MASTS) {
    const turn = Math.atan2(m.x - BOWL.x, m.z - BOWL.z), side = v3(Math.cos(turn), 0, -Math.sin(turn))
    lattice(v3(m.x, LEVEL.deck, m.z), v3(m.x, m.top, m.z), m.wide, m.wide, side)
    kit.box('steel', BLACK, m.x, LEVEL.deck + 0.35, m.z, m.wide + 1.1, 0.7, m.wide + 1.1, turn)
    kit.box('steel', BLACK, m.x, m.top + 0.15, m.z, m.wide + 0.3, 0.3, m.wide + 0.3, turn)
    // Hanging speakers: a stack that curls towards the seats below it.
    const away = v3(Math.sin(turn), 0, Math.cos(turn))
    let y = m.top - 1.6, lean = 0, out = m.wide / 2 + 0.75
    bar(v3(m.x, m.top, m.z), v3(m.x, m.top, m.z).addScaledVector(away, out), 0.07)
    for (let i = 0; i < 13; i++) {
      const at = v3(m.x, y, m.z).addScaledVector(away, out), t = new THREE.Matrix4().makeRotationY(turn).multiply(new THREE.Matrix4().makeRotationX(lean)).setPosition(at)
      kit.add('steel', new THREE.BoxGeometry(1.32, 0.33, 0.62), '#17181b', t)
      kit.add('steel', new THREE.BoxGeometry(1.2, 0.25, 0.02), '#2a2c30', t.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.315)))
      y -= 0.35 * Math.cos(lean); out -= 0.35 * Math.sin(lean); lean += 0.004 + i * 0.0045
    }
  }
  for (const p of PANELS) {
    const a = v3(p.a[0], 0, p.a[1]), b = v3(p.b[0], 0, p.b[1]), d = b.clone().sub(a), l = d.length(), n = d.normalize().clone().cross(UP), turn = Math.atan2(-d.z, d.x), m = a.clone().add(b).multiplyScalar(0.5)
    lattice(a.clone().addScaledVector(d, -1.3).setY(20), b.clone().addScaledVector(d, 1.3).setY(20), 1.1, 1.1, n, 0.05)
    // The screen is built from cabinets on a frame that hangs from the truss.
    kit.box('steel', '#0b0b0d', m.x, (SCREEN.low + SCREEN.high) / 2, m.z, l + 0.24, SCREEN.high - SCREEN.low + 0.24, 0.34, turn)
    for (let i = 0; i <= 8; i++) { const q = a.clone().addScaledVector(d, i / 8 * l); bar(q.clone().setY(SCREEN.high), q.clone().setY(19.5), 0.035) }
  }
  LAMPS.forEach((q, i) => { kit.box('steel', BLACK, q.x, q.y + 0.62, q.z, 0.42, 0.5, 0.42); kit.box('light', i % 3 ? '#fff1e2' : '#ff2a20', q.x, q.y + 0.9, q.z, 0.3, 0.06, 0.3) })

  // Thin lines of light around the deck and the round part.
  const ring = ground(STAGE)
  const line = (a: THREE.Vector2, b: THREE.Vector2, y: number, color: string, r: number) => bar(v3(a.x, y, a.y), v3(b.x, y, b.y), r, color, 'light')
  ring.forEach((p, i) => line(p, ring[(i + 1) % ring.length], LEVEL.deck, '#ffd9c4', 0.02))
  for (let i = 0; i < 72; i++) { const at = (j: number) => new THREE.Vector2(BOWL.x + Math.cos(j / 36 * Math.PI) * ROUND, BOWL.z + Math.sin(j / 36 * Math.PI) * ROUND); line(at(i), at(i + 1), LEVEL.round, i % 6 ? '#ff3a2c' : '#fff0e6', 0.024) }
  for (let i = 0; i < 20; i++) { const a = (i + 0.5) / 10 * Math.PI; kit.add('steel', new THREE.BoxGeometry(0.7, 0.34, 0.5), BLACK, new THREE.Matrix4().makeRotationY(-a).setPosition(BOWL.x + Math.cos(a) * (ROUND - 0.7), LEVEL.round + 0.17, BOWL.z + Math.sin(a) * (ROUND - 0.7))) }

  // Fence between the stage and the first rows.
  for (const id of SECTIONS) {
    const o = outline('vip', id)
    o.forEach((p, i) => {
      const q = o[(i + 1) % o.length], m = p.clone().add(q).multiplyScalar(0.5)
      // Only the sides that look at the stage.
      if (Math.hypot(m.x - BOWL.x, m.y - BOWL.z) > 34) return
      const l = p.distanceTo(q), n = Math.max(1, Math.round(l / 1.2)), at = (t: number, y: number) => v3(p.x + (q.x - p.x) * t, y, p.y + (q.y - p.y) * t)
      for (const y of [1.72, 1.2, 0.8]) bar(at(0, y), at(1, y), y > 1.5 ? 0.03 : 0.016, '#8d9096')
      for (let k = 0; k <= n; k++) bar(at(k / n, 0.6), at(k / n, 1.74), 0.024, '#8d9096')
    })
  }

  // Sound and light control behind the south block, with a camera stand between the tents.
  for (const w of [12, -12]) {
    const [x, z] = spot(-79.5, w)
    kit.box('cloth', '#141518', x, 0.95, z, 9, 0.7, 6)
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bar(v3(x + i * 4.3, 0.6, z + j * 2.8), v3(x + i * 4.3, 4.3, z + j * 2.8), 0.06)
    kit.box('cloth', '#0f1012', x, 2.9, z + 2.9, 9, 3.2, 0.06)
    const roof = new THREE.ConeGeometry(6.4, 1.7, 4).rotateY(Math.PI / 4).scale(1.02, 1, 0.7)
    kit.add('cloth', roof, '#131417', new THREE.Matrix4().makeTranslation(x, 5.15, z))
    kit.box('steel', '#1c1d21', x, 1.75, z - 2.2, 7.6, 0.9, 0.8)
    kit.box('light', '#8fb7ff', x, 2.32, z - 2.1, 5.6, 0.34, 0.05)
  }
  const [cx, cz] = spot(-78.5, 0)
  kit.box('cloth', '#17181b', cx, 1.5, cz, 4, 1.8, 3)
  lattice(v3(cx - 1.9, 3.5, cz + 1.4), v3(cx + 1.9, 3.5, cz + 1.4), 0.3, 0.6, UP, 0.02)
  kit.box('steel', '#1b1c20', cx, 3.75, cz - 0.4, 0.4, 0.45, 1.1)

  const lit = { uniforms: ROOM, head: STAGE_LIGHT, glow: 'totalEmissiveRadiance += diffuseColor.rgb * stageLight(vWp, wn);', final: 'gl_FragColor.rgb = smoke(gl_FragColor.rgb, vWp);' }
  const group = kit.build({
    steel: extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.6 }), lit),
    cloth: extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), lit),
    // Strips of light are a few centimetres wide, yet from afar never thinner than a pixel.
    light: extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { ...lit, vertexHead: 'uniform float uPx;', vertex: 'transformed += normal * max(0., distance(cameraPosition, transformed) / uPx * .62 - .02);', glow: 'totalEmissiveRadiance += diffuseColor.rgb * uScreen * mix(1.4, mix(3.6, 1.5, uSeat), uShow);' }),
  })
  // A still of the picture belongs to the kept image: it gives the glow around the screens.
  const still = new THREE.Mesh(screens(0.2), extend(new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.5 }), {
    ...lit, vertexHead: 'varying vec2 vRun;', vertex: 'vRun = uv;', head: `varying vec2 vRun;\n${STAGE_LIGHT}\n${SCREEN_PICTURE}`,
    glow: 'totalEmissiveRadiance += pow(screenPicture(vRun.x, vRun.y, 0.), vec3(2.2)) * uScreen * mix(2.6, 2.2, uLamp);',
  }))
  still.name = 'layar'
  group.add(still)
  group.name = 'panggung'
  return group
}

/** What moves on and above the stage, drawn over the kept picture in every frame. */
export class ShowFx {
  readonly group = new THREE.Group()
  private beams: THREE.Mesh
  constructor(count: number) {
    const uniforms = { ...ROOM, ...G, uTime: U.uTime, uLamp: U.uLamp, uNoise: U.uNoise }
    const picture = new THREE.Mesh(screens(0.26), new THREE.ShaderMaterial({
      toneMapped: false, uniforms,
      vertexShader: 'varying vec2 vRun; varying vec3 vN, vP; void main(){ vRun = uv; vN = normal; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `varying vec2 vRun; varying vec3 vN, vP; uniform float uTime, uScreen, uLamp; ${NOISE}\n${GRADE}\n${SCREEN_PICTURE}
        void main(){
          vec3 c = pow(screenPicture(vRun.x, vRun.y, uTime), vec3(2.2)); vec2 cab = vec2(vRun.x, vRun.y * 8.), w = fwidth(cab), e = abs(fract(cab) - .5);
          // Seams between cabinets, visible from the first rows only; a screen dims when seen from the side.
          c *= 1. - .22 * max(smoothstep(.49 - w.x, .5, e.x) * (1. - smoothstep(.02, .06, w.x)), smoothstep(.49 - w.y, .5, e.y) * (1. - smoothstep(.02, .06, w.y)));
          c *= .45 + .55 * smoothstep(.0, .45, abs(dot(normalize(cameraPosition - vP), vN)));
          gl_FragColor = vec4(grade(mix(vec3(.008), c * mix(2.6, 1.15, uLamp), uScreen)), 1.); }`,
    }))
    picture.renderOrder = 2

    // Beams from the trusses and from the edge of the round stage, as ribbons that turn to the viewer.
    const rnd = random(61), corner: number[] = [], from: number[] = [], move: number[] = [], tone: number[] = [], idx: number[] = []
    const colors = ['#8a4dff', '#5b7bff', '#ff4fa0', '#fff0e0', '#ff3b30', '#b98cff'].map((c) => new THREE.Color(c))
    for (let i = 0; i < count; i++) {
      const truss = i % 3 !== 2, q = truss ? LAMPS[Math.floor(rnd() * LAMPS.length)] : v3(BOWL.x + Math.cos(i * 2.4) * (ROUND + 0.4), LEVEL.deck + 0.2, BOWL.z + Math.sin(i * 2.4) * (ROUND + 0.4))
      const yaw = Math.atan2(q.x - BOWL.x, q.z - BOWL.z), c = colors[Math.floor(rnd() * colors.length)], b = corner.length / 2
      for (const [x, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { corner.push(x, t); from.push(q.x, q.y + (truss ? 0.9 : 0), q.z); move.push(yaw + (i % 5 - 2) * 0.16, truss ? 0.5 + (i % 4) * 0.16 : 1.15, i * 0.7, truss ? 1 : 0); tone.push(c.r, c.g, c.b) }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(from, 3))
    g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2))
    g.setAttribute('move', new THREE.Float32BufferAttribute(move, 4))
    g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 3))
    g.setIndex(idx)
    this.beams = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, uniforms,
      vertexShader: /* glsl */ `attribute vec2 corner; attribute vec4 move; attribute vec3 tone; uniform float uTime, uShow; varying vec2 v; varying vec3 c; varying float vRun;
        void main(){
          float yaw = move.x + sin(uTime * .32 + move.z) * .55, tilt = move.y + sin(uTime * .23 + move.z * 1.7) * .32; vec3 d = vec3(sin(yaw) * cos(tilt), sin(tilt), cos(yaw) * cos(tilt));
          float l = mix(46., 78., move.w); vec3 p = position + d * corner.y * l, s = normalize(cross(d, cameraPosition - p)); p += s * corner.x * mix(.16, 2.1, corner.y);
          v = corner; vRun = corner.y * l; c = tone * (.55 + .45 * sin(uTime * .9 + move.z * 2.3)); gl_Position = uShow < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec2 v; varying vec3 c; varying float vRun; uniform float uTime, uShow; ${NOISE}
        void main(){ float a = 1. - abs(v.x); a = a * a * pow(1. - v.y, 1.7) * (.6 + .7 * fbm(vec2(vRun * .16 - uTime * .5, v.x + vRun * .05))); gl_FragColor = vec4(c * a * uShow * .34, 1.); }`,
    }))
    this.beams.renderOrder = 6
    for (const m of [picture, this.beams]) { m.frustumCulled = false; this.group.add(m) }
  }
  /** Beams are for the seats; from high above they would only blur the map. */
  seat(on: boolean) { this.beams.visible = on }
}
