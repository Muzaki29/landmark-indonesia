import * as THREE from 'three'
import { random } from '../engine/shared'
import { Mason, PAINT } from './build'
import { offset, pairs, type Land, type P2 } from './land'
import { real } from './light'
import type { Surfaces } from './surfaces'

/** Smallest box around an outline: centre, half sizes, direction, and how much of it the outline fills. */
export function boxOf(ring: P2[]) {
  let best = { area: Infinity, x: 0, y: 0, a: 0, l: 0, w: 0 }, fill = 0
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; fill += p[0] * q[1] - q[0] * p[1] })
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(a), s = Math.sin(a), u = ring.map(([x, y]) => x * c + y * s), v = ring.map(([x, y]) => y * c - x * s)
    const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), area = (u1 - u0) * (v1 - v0)
    if (area < best.area) { const m = (u0 + u1) / 2, n = (v0 + v1) / 2; best = { area, x: m * c - n * s, y: m * s + n * c, a, l: (u1 - u0) / 2, w: (v1 - v0) / 2 } }
  })
  if (best.w > best.l) best = { ...best, l: best.w, w: best.l, a: best.a + Math.PI / 2 }
  return { ...best, fill: Math.abs(fill) / 2 / best.area }
}

const c = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
const DOME = new THREE.Vector3(698, 1.8, -210)
const ROOFS: [string, THREE.Color][] = [['clay', c(0.17, 0.062, 0.036)], ['clay', c(0.13, 0.055, 0.037)], ['clay', c(0.12, 0.068, 0.05)], ['grey', c(0.12, 0.12, 0.125)], ['reed', c(0.12, 0.095, 0.07)]]
const WALLS = [c(0.55, 0.5, 0.4), c(0.6, 0.58, 0.54), c(0.22, 0.12, 0.07), c(0.46, 0.38, 0.27)]

/** Buildings of the park without a model of their own: walls, a deep eave and a hipped roof. */
export function buildHouses(land: Land, s: Surfaces, skip: Set<number>) {
  const k = new Mason(), rnd = random(9), seen = new Set<number>()
  for (const h of land.park.houses) {
    if (skip.has(h.id) || seen.has(h.id)) continue
    seen.add(h.id)
    const ring = pairs(h.ring), b = boxOf(ring), g = land.height(b.x, b.y), turn = b.a, [mat, tone] = ROOFS[Math.floor(rnd() * rnd() * ROOFS.length)], wall = WALLS[Math.floor(rnd() * WALLS.length)], open = h.kind === 'roof'
    if (b.l > 60 || b.l < 1) continue
    if (b.fill < 0.72 || b.w > 17 || h.kind === 'parking') {
      const flip = (r: P2[]) => r.map(([x, y]): [number, number] => [x, -y]), y = g + h.height * 0.8, left = ring.reduce((a, p, i) => a + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0) > 0
      k.prism('wall', wall, flip(ring), g - 0.6, y).prism(mat, tone, flip(offset(ring, left ? 0.6 : -0.6)), y, y + 0.35)
      continue
    }
    const eave = g + Math.max(2.6, h.height * 0.52), top = g + h.height, l = b.l + 1.1, w = b.w + 1.1, ridge = Math.max(0.15, b.l - b.w * 0.85)
    if (!open) k.box('wall', wall, b.x, (g + eave) / 2 - 0.3, -b.y, b.l * 1.94, eave - g + 0.6, b.w * 1.94, turn)
    else for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box('wall', PAINT.steel, b.x + Math.cos(turn) * u * b.l * 0.9 - Math.sin(turn) * v * b.w * 0.9, (g + eave) / 2, -(b.y + Math.sin(turn) * u * b.l * 0.9 + Math.cos(turn) * v * b.w * 0.9), 0.24, eave - g, 0.24, turn)
    if (!open) {
      const n = Math.max(2, Math.round(b.l / 1.6))
      for (let i = 0; i < n; i++) for (const v of [-1, 1]) { const u = ((i + 0.5) / n * 2 - 1) * b.l * 0.9, o = v * b.w * 0.97; k.box('dark', PAINT.glass, b.x + Math.cos(turn) * u - Math.sin(turn) * o, g + 1.7, -(b.y + Math.sin(turn) * u + Math.cos(turn) * o), 0.95, 1.5, 0.08, turn) }
    }
    // Slopes turn up a little towards the ridge, as on most Indonesian roofs.
    const mid = 0.5, y1 = eave + (top - eave) * 0.36, l1 = l + (ridge - l) * mid, w1 = w * (1 - mid), quad = (a: number[][]) => {
      const p = new THREE.BufferGeometry()
      p.setAttribute('position', new THREE.Float32BufferAttribute([a[0], a[1], a[2], a[0], a[2], a[3]].flat(), 3))
      p.computeVertexNormals()
      k.add(mat, p, tone, new THREE.Matrix4().makeRotationY(turn).setPosition(b.x, 0, -b.y))
    }
    for (const q of [1, -1]) {
      quad([[-l * q, eave, w * q], [l * q, eave, w * q], [l1 * q, y1, w1 * q], [-l1 * q, y1, w1 * q]])
      quad([[-l1 * q, y1, w1 * q], [l1 * q, y1, w1 * q], [ridge * q, top, 0], [-ridge * q, top, 0]])
      quad([[l * q, eave, w * q], [l * q, eave, -w * q], [l1 * q, y1, -w1 * q], [l1 * q, y1, w1 * q]])
      quad([[l1 * q, y1, w1 * q], [l1 * q, y1, -w1 * q], [ridge * q, top, 0], [ridge * q, top, 0]])
    }
    k.box('wall', PAINT.teak, b.x, eave - 0.06, -b.y, l * 2, 0.12, w * 2, turn)
  }
  const both = THREE.DoubleSide
  return k.build({
    wall: s.material('plaster', { stain: 0.5, macro: 0.3 }), clay: s.material('claytile', { macro: 0.5, stain: 0.2, side: both }), grey: s.material('greytile', { macro: 0.4, side: both }), reed: s.material('reed', { macro: 0.4, side: both }), dark: s.plain(0.15),
  })
}

/** The neighbourhoods around the park, as plain blocks with roofs and rows of windows. */
export function buildCity(land: Land) {
  const f = land.park.city, n = f.length / 6, g = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0)
  const m = new THREE.InstancedMesh(g, real(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
    vertexHead: 'varying vec3 vSpot; varying vec2 vWall;',
    vertex: `#ifdef USE_INSTANCING
      vSpot = instanceMatrix[3].xyz; { vec3 q = (instanceMatrix * vec4(position, 1.)).xyz - instanceMatrix[3].xyz; vWall = vec2(abs(normal.x) > .5 ? position.z * length(instanceMatrix[2].xyz) : position.x * length(instanceMatrix[0].xyz), q.y); }
      #endif`,
    head: 'varying vec3 vSpot; varying vec2 vWall;',
    color: `float h = hash1(vSpot.xz), k = hash1(vSpot.zx + 3.1); bool top = wn.y > .5;
      vec3 roof = h < .55 ? vec3(.24, .095, .058) : h < .75 ? vec3(.14, .1, .085) : vec3(.27, .265, .25), wall = mix(vec3(.62, .58, .5), vec3(.42, .36, .28), k * k);
      vec2 w = vec2(fract(vWall.x / 2.7), fract(vWall.y / 3.2)); float glass = step(.28, w.x) * step(w.x, .72) * step(.34, w.y) * step(w.y, .78);
      diffuseColor.rgb = top ? roof * (.75 + .5 * vnoise(vWp.xz * .7)) : mix(wall * (.7 + .4 * fbm(vWall * .4 + h * 40.)), vec3(.05, .055, .06), glass);`,
    glow: 'totalEmissiveRadiance += vec3(1.6, 1.05, .55) * uLamps * (top ? 0. : glass) * step(.55, hash1(floor(vWall / vec2(2.7, 3.2)) + vSpot.xz));',
  }), n)
  const t = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < n; i++) {
    const [x, y, turn, a, b, h] = f.slice(i * 6, i * 6 + 6)
    m.setMatrixAt(i, t.compose(new THREE.Vector3(x, land.height(x, y) - 0.5, -y), q.setFromAxisAngle(up, turn), new THREE.Vector3(a, h + 0.5, b)))
  }
  m.castShadow = m.receiveShadow = true
  m.frustumCulled = false
  return m
}

/** Things that rise above the trees in the distance and give the skyline its measured points. */
export function buildSkyline(s: Surfaces) {
  const k = new Mason(), group = new THREE.Group()
  // Tent roof of the restaurant south of the lake.
  k.lathe('cloth', c(0.42, 0.05, 0.045), 698, 136, 28.3, [[4.5, 0], [3.8, 0.8], [2.2, 2.5], [1.3, 4.2], [0.42, 7.3], [0.05, 7.4]], 40).drum('dark', c(0.07, 0.07, 0.08), 698, 136, 12, 28.4, 3.5, 3.5, 24).rod('steel', PAINT.white, new THREE.Vector3(698, 35.6, 136), new THREE.Vector3(698, 37.8, 136), 0.09, 5)
  // Transmission mast far to the east.
  for (let i = 0; i < 12; i++) {
    const y0 = 8 + i * 4.4, r0 = 2.4 * (1 - i / 13), r1 = 2.4 * (1 - (i + 1) / 13), tone = i % 2 ? PAINT.white : c(0.5, 0.05, 0.03), p = (y: number, r: number, j: number) => new THREE.Vector3(2350 + (j % 3 ? r : -r), y, -(183 + (j > 1 ? r : -r)))
    for (let j = 0; j < 4; j++) { k.rod('steel', tone, p(y0, r0, j), p(y0 + 4.4, r1, j), 0.16, 5); k.rod('steel', tone, p(y0, r0, j), p(y0 + 4.4, r1, (j + 1) % 4), 0.09, 4) }
  }
  // Net dome of the bird park: height, width and the size of its triangles are read from the reference photo.
  const ball = new THREE.IcosahedronGeometry(22.7, 6).attributes.position, seen = new Set<string>(), at = (i: number) => new THREE.Vector3().fromBufferAttribute(ball, i)
  for (let i = 0; i < ball.count; i++) {
    const a = at(i), b = at(i % 3 === 2 ? i - 2 : i + 1), mid = a.clone().add(b).multiplyScalar(0.5), id = mid.toArray().map((v) => v.toFixed(1)).join()
    if (mid.y < 0 || seen.has(id)) continue
    seen.add(id)
    k.rod('steel', c(0.2, 0.2, 0.21), a.add(DOME), b.add(DOME), 0.07, 4)
  }
  group.add(k.build({ cloth: s.plain(0.8, 0, { shine: '.2', color: 'float turn = atan(vWp.z - 136., vWp.x - 698.) * 2.5465; diffuseColor.rgb *= mix(.86, 1.04, smoothstep(.0, .5, abs(fract(turn) - .5))) * (.9 + .15 * vnoise(vec2(turn * 3., vWp.y * .6)));' }, { side: THREE.DoubleSide }), steel: s.plain(0.6), dark: s.plain(0.8) }))
  const dome = new THREE.Mesh(new THREE.SphereGeometry(22.6, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2), real(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.24, 0.245, 0.25), roughness: 0.7, side: THREE.DoubleSide }), { color: 'if(sieve() > .26) discard;' }))
  dome.position.copy(DOME)
  dome.castShadow = true
  group.add(dome)
  return group
}
