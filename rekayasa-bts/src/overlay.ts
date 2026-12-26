import * as THREE from 'three'
import type { Kind } from '../../film/src/engine/traffic'
import { U, random } from '../../film/src/engine/shared'
import { Fleet, type Motion } from '../../film/src/engine/vehicles'
import type { Flat, Plan } from './data'
import type { Road } from './roads'
import { sticks, type Everyone } from './crowd'
import { AWAY, ROOM } from './glow'
import { ShowFx } from './show'
import { G, GRADE } from './viewer'

/** Colours of Indonesian road signs: red for restrictions, orange for temporary diversions, blue and green for directions. */
export const SIGN = { red: '#d3202a', orange: '#f58220', blue: '#0b57a4', green: '#00794a', teal: '#00a7a0', ink: '#14181d' } as const

const RIBBON = /* glsl */ `
attribute vec2 aSide, aRun; uniform float uHalf; varying vec2 v;
void main(){
  v = vec2(aRun.x, aRun.y); vec3 p = position + vec3(aSide.x, 0., aSide.y) * aRun.x * uHalf; p.y += .7;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`
const PAINT = /* glsl */ `
uniform vec3 uColor, uMark; uniform float uHalf, uTime, uAlpha, uSpeed, uStyle; varying vec2 v;
void main(){
  float a = abs(v.x), px = fwidth(v.x), run = v.y / uHalf; vec3 c = uColor; float alpha = uAlpha;
  if(uStyle < .5){
    // White arrows on a plain band, moving the way traffic goes.
    float s = fract((run - uTime * uSpeed + a * 1.1) / 7.), e = fwidth(run) / 7.; float arrow = smoothstep(0., e, s) * (1. - smoothstep(.17, .17 + e, s)) * (1. - smoothstep(.60, .60 + px, a));
    c = mix(c, uMark, arrow); c = mix(c, vec3(1.), smoothstep(.80 - px, .80, a));
  } else {
    // Hazard stripes that lie on the asphalt.
    float s = fract((run + v.x) / 2.6), e = fwidth(run + v.x) / 2.6; float stripe = smoothstep(0., e, s) * (1. - smoothstep(.5, .5 + e, s));
    alpha *= mix(.62, .92, mix(stripe, .5, clamp(e * 1.5 - .3, 0., 1.))) * (.88 + .12 * sin(uTime * 2.4));
  }
  gl_FragColor = vec4(c, alpha * (1. - smoothstep(1. - px, 1., a)));
}`

/** A band along a line. What is hidden by buildings stays faintly visible, so a route never disappears. */
export class Band {
  readonly group = new THREE.Group()
  readonly uniforms
  constructor(lines: Flat[], color: string, readonly metres: number, options: { style?: 'arrow' | 'stripe'; alpha?: number; speed?: number; mark?: string; order?: number } = {}) {
    const pos: number[] = [], side: number[] = [], run: number[] = [], idx: number[] = []
    for (const l of lines) {
      const n = l.length / 3
      let total = 0
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, dx = l[b] - l[a], dz = l[b + 1] - l[a + 1], d = Math.hypot(dx, dz) || 1
        if (i) total += Math.hypot(l[i * 3] - l[i * 3 - 3], l[i * 3 + 1] - l[i * 3 - 2])
        for (const s of [1, -1]) { pos.push(l[i * 3], l[i * 3 + 2], l[i * 3 + 1]); side.push(dz / d, -dx / d); run.push(s, total) }
        if (i) { const v = pos.length / 3 - 4; idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3) }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 2))
    g.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 2))
    g.setIndex(idx)
    this.uniforms = {
      uColor: { value: new THREE.Color(color).convertLinearToSRGB() }, uMark: { value: new THREE.Color(options.mark ?? '#ffffff').convertLinearToSRGB() },
      uHalf: { value: metres }, uTime: U.uTime, uAlpha: { value: options.alpha ?? 1 }, uSpeed: { value: options.speed ?? 3 }, uStyle: { value: options.style === 'stripe' ? 1 : 0 },
    }
    const make = (hidden: boolean) => new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: RIBBON, fragmentShader: hidden ? PAINT.replace('alpha * (1.', 'alpha * .32 * (1.') : PAINT, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      depthFunc: hidden ? THREE.GreaterDepth : THREE.LessEqualDepth,
    }))
    for (const m of [make(true), make(false)]) { m.frustumCulled = false; m.renderOrder = options.order ?? 1; this.group.add(m) }
  }
  /** Wider when seen from far away, so it stays readable; `most` limits it on real roads. */
  fit(distance: number, share: number) { this.uniforms.uHalf.value = Math.max(this.metres, distance * share) }
}

// ---- vehicles -----------------------------------------------------------------
interface Car { kind: Kind; tint: number; road: number; way: 1 | -1; lane: number; s: number; v: number }
const PACE = [19, 13, 11, 9, 7, 6, 5, 12]

/** Traffic on the main streets: every vehicle keeps left, holds its lane and picks a way ahead at each junction. */
export class Streets implements Motion {
  readonly vehicles: Car[] = []
  private exits = new Map<string, [number, 1 | -1][]>()
  private runs: Float32Array[]
  private last = 0
  private rnd = random(12)
  private open: number[] = []

  constructor(private roads: Road[], count: number, reach: number) {
    const key = (x: number, z: number) => `${Math.round(x / 1.5)},${Math.round(z / 1.5)}`
    this.runs = roads.map((r) => { const run = new Float32Array(r.x.length); for (let i = 1; i < run.length; i++) run[i] = run[i - 1] + Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]); return run })
    roads.forEach((r, i) => {
      if (r.cls > 3) return
      const e = r.x.length - 1, put = (x: number, z: number, way: 1 | -1) => { const k = key(x, z); this.exits.set(k, [...(this.exits.get(k) ?? []), [i, way]]) }
      put(r.x[0], r.z[0], 1)
      if (!r.oneway) put(r.x[e], r.z[e], -1)
      if (Math.hypot(r.x[0], r.z[0]) < reach) for (let k = 0; k < Math.ceil(this.runs[i][e] * r.lanes / 60); k++) this.open.push(i)
    })
    this.key = key
    for (let i = 0; i < count; i++) {
      const p = this.rnd(), car: Car = { kind: p < 0.36 ? 'mpv' : p < 0.55 ? 'car' : p < 0.6 ? 'truck' : p < 0.625 ? 'bus' : 'moto', tint: this.rnd(), road: 0, way: 1, lane: 0, s: 0, v: 0 }
      this.place(car, this.rnd())
      this.vehicles.push(car)
    }
  }
  private key: (x: number, z: number) => string

  private place(car: Car, share: number) {
    car.road = this.open[Math.floor(this.rnd() * this.open.length)]
    const r = this.roads[car.road]
    this.enter(car, car.road, r.oneway || this.rnd() < 0.5 ? 1 : -1)
    car.s = share * this.length(car.road)
  }
  private length(i: number) { const r = this.runs[i]; return r[r.length - 1] }
  private enter(car: Car, road: number, way: 1 | -1) {
    const r = this.roads[road], lanes = Math.max(1, r.oneway ? r.lanes : Math.round(r.lanes / 2))
    car.road = road; car.way = way; car.s = 0
    car.lane = Math.min(car.lane, lanes - 1)
    if (this.rnd() < 0.35) car.lane = Math.floor(this.rnd() * lanes)
    // Everyone in a lane goes at the same speed, so nobody drives through anybody.
    car.v = PACE[r.cls] * (0.82 + 0.14 * car.lane)
  }

  sample(time: number, show: Parameters<Motion['sample']>[1]) {
    const dt = Math.min(0.1, Math.max(0, time - this.last))
    this.last = time
    this.vehicles.forEach((car, id) => {
      car.s += car.v * dt
      if (car.s > this.length(car.road)) {
        const r = this.roads[car.road], e = r.x.length - 1, end = car.way > 0 ? e : 0, from = car.way > 0 ? e - 1 : 1
        const hx = r.x[end] - r.x[from], hz = r.z[end] - r.z[from], hl = Math.hypot(hx, hz) || 1, over = car.s - this.length(car.road)
        const next = (this.exits.get(this.key(r.x[end], r.z[end])) ?? []).filter(([i]) => i !== car.road).map(([i, way]) => {
          const n = this.roads[i], m = n.x.length - 1, a = way > 0 ? 0 : m, b = way > 0 ? 1 : m - 1, dx = n.x[b] - n.x[a], dz = n.z[b] - n.z[a]
          return { i, way, straight: (dx * hx + dz * hz) / (Math.hypot(dx, dz) || 1) / hl }
        }).filter((o) => o.straight > -0.25)
        if (next.length) {
          const pick = next.reduce((a, b) => (b.straight + this.rnd() * 0.9 > a.straight + this.rnd() * 0.9 ? b : a))
          this.enter(car, pick.i, pick.way)
          car.s = Math.min(over, this.length(pick.i))
        } else this.place(car, 0)
      }
      const r = this.roads[car.road], run = this.runs[car.road], total = this.length(car.road), at = car.way > 0 ? car.s : total - car.s
      let i = 1
      while (i < run.length - 1 && run[i] < at) i++
      const t = (at - run[i - 1]) / (run[i] - run[i - 1] || 1), dx = (r.x[i] - r.x[i - 1]) * car.way, dz = (r.z[i] - r.z[i - 1]) * car.way, l = Math.hypot(dx, dz) || 1
      const lanes = Math.max(1, r.oneway ? r.lanes : Math.round(r.lanes / 2)), wide = r.oneway ? r.width : r.width / 2
      // Metres to the left of the centre line; two-way streets use their left half.
      const left = (r.oneway ? wide / 2 : wide) - (car.lane + 0.5) * wide / lanes + (car.kind === 'moto' ? 0.9 : 0)
      show(id, r.x[i - 1] + (r.x[i] - r.x[i - 1]) * t + dz / l * left, r.y[i - 1] + (r.y[i] - r.y[i - 1]) * t, r.z[i - 1] + (r.z[i] - r.z[i - 1]) * t - dx / l * left, Math.atan2(dx, dz), 0, car.v)
    })
  }
}

/** Shuttle buses, evenly spread over their loop. */
export class Loop implements Motion {
  readonly vehicles: { kind: Kind; tint: number }[]
  private run: number[] = [0]
  constructor(private line: Flat, count: number, private left: number) {
    this.vehicles = Array.from({ length: count }, () => ({ kind: 'busway' as Kind, tint: 0.0003 }))
    for (let i = 3; i < line.length; i += 3) this.run.push(this.run[this.run.length - 1] + Math.hypot(line[i] - line[i - 3], line[i + 1] - line[i - 2]))
  }
  sample(time: number, show: Parameters<Motion['sample']>[1]) {
    const l = this.line, total = this.run[this.run.length - 1]
    this.vehicles.forEach((_, id) => {
      const s = (time * 8 + id / this.vehicles.length * total) % total
      let i = 1
      while (this.run[i] < s) i++
      const t = (s - this.run[i - 1]) / (this.run[i] - this.run[i - 1] || 1), a = (i - 1) * 3, b = i * 3, dx = l[b] - l[a], dz = l[b + 1] - l[a + 1], d = Math.hypot(dx, dz) || 1
      show(id, l[a] + dx * t + dz / d * this.left, l[a + 2] + (l[b + 2] - l[a + 2]) * t, l[a + 1] + dz * t - dx / d * this.left, Math.atan2(dx, dz), 0, 8)
    })
  }
}

/** Head and tail lights that stay visible from high above, where a car is only a few pixels. */
class Glints {
  readonly points: THREE.Points
  private pos: THREE.BufferAttribute
  constructor(private source: Motion) {
    const n = source.vehicles.length, g = new THREE.BufferGeometry(), tint = new Float32Array(n * 6)
    source.vehicles.forEach((v, i) => { const k = v.kind === 'moto' ? 0.55 : 1; tint.set([1 * k, 0.9 * k, 0.72 * k, 0.95 * k, 0.05 * k, 0.03 * k], i * 6) })
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3)
    this.pos.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos)
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3))
    this.points = lights(g, U.uLamp, 9, 1.7, 9)
  }
  update(at: Float32Array) {
    const a = this.pos.array as Float32Array
    for (let i = 0; i < this.source.vehicles.length; i++) {
      const k = this.source.vehicles[i].kind, half = k === 'moto' ? 1 : k === 'bus' || k === 'busway' ? 6 : k === 'truck' ? 3.2 : 2.2, dx = Math.sin(at[i * 4 + 3]) * half, dz = Math.cos(at[i * 4 + 3]) * half
      a.set([at[i * 4] + dx, at[i * 4 + 1] + 0.8, at[i * 4 + 2] + dz, at[i * 4] - dx, at[i * 4 + 1] + 0.9, at[i * 4 + 2] - dz], i * 6)
    }
    this.pos.needsUpdate = true
  }
}

/** Glowing dots with a smallest and largest size in pixels. */
function lights(g: THREE.BufferGeometry, power: { value: number }, size: number, least: number, most: number) {
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { power, uTime: U.uTime, uScale: SCALE },
    vertexShader: `attribute vec3 tint; varying vec3 c; uniform float power, uTime, uScale;
      void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; float d = max(-p.z, 1.), s = ${size.toFixed(1)} * uScale / d;
        gl_PointSize = clamp(s, ${least.toFixed(1)}, ${most.toFixed(1)}) * max(uScale / 900., .8); float k = clamp(s / ${least.toFixed(1)}, .28, 1.);
        c = tint * power * k; if(power < .01) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: 'varying vec3 c; void main(){ vec2 q = gl_PointCoord - .5; float a = max(0., 1. - dot(q, q) * 4.); gl_FragColor = vec4(c * a * a * 1.5, 1.); }',
  }))
  p.frustumCulled = false
  p.renderOrder = 5
  return p
}
/** height of the picture in pixels */
const SCALE = { value: 900 }

/** Light sticks. From above they are a glitter in the bowl; from a seat each one is a small globe that sways with the music. */
function stickLights(g: THREE.BufferGeometry) {
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { ...ROOM, uTime: U.uTime, uScale: SCALE },
    vertexShader: `attribute vec3 tint; attribute vec2 phase; varying vec3 c; varying float core; uniform float uShow, uFull, uSeat, uPx, uTime, uScale;
      ${AWAY}
      void main(){
        vec3 at = position; float beat = uTime * 2.2 + phase.y * 1.5; at.xz += vec2(-sin(phase.y), cos(phase.y)) * sin(beat + phase.x * .7) * .16 * uSeat; at.y += (phase.x - .5) * .26 * uSeat;
        vec4 p = modelViewMatrix * vec4(at, 1.); gl_Position = projectionMatrix * p; float d = max(-p.z, 1.);
        float s = mix(2.6 * uScale, .34 * uPx, uSeat) / d, least = mix(1.5, 1.9, uSeat); gl_PointSize = clamp(s, least, mix(7., 26., uSeat)) * max(uScale / 900., .8);
        float k = clamp(s / least, .28, 1.), wave = .5 + .5 * sin(uTime * 2.6 + phase.y * 3. + phase.x * 1.4);
        k *= mix(.45 + .55 * wave * wave + .35 * step(.93, fract(phase.x * 7. + uTime * .8)), .72 + .28 * wave, uSeat);
        // All sticks are switched together during a show: a ring of another colour runs around the stands.
        vec3 tone = mix(tint, vec3(1., .34, .62), uSeat * smoothstep(.75, 1., sin(phase.y * 2. - uTime * .55)) * .8);
        c = tone * uShow * k; core = uSeat; if(uShow < .01 || phase.x > uFull || uSeat > .5 && away(position) < uNear) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: 'varying vec3 c; varying float core; void main(){ vec2 q = gl_PointCoord - .5; float r = dot(q, q) * 4., a = max(0., 1. - r); gl_FragColor = vec4((c + core * .35 * smoothstep(.22, .02, r)) * a * a * 1.5, 1.); }',
  }))
  p.frustumCulled = false
  p.renderOrder = 5
  return p
}

export class Overlay {
  readonly group = new THREE.Group()
  readonly segments: Record<string, Band> = {}
  readonly routes: Record<string, Band> = {}
  readonly shuttle: Band
  /** ways on foot from a gate to a plaza, named plaza-gate */
  readonly walks: Record<string, Band> = {}
  readonly crowd: THREE.Points
  readonly show: ShowFx
  /** lines and vehicles, which a visitor in the stadium cannot see */
  private street = new THREE.Group()
  private fleets: { fleet: Fleet; glints: Glints; at: Float32Array; motion: Motion }[] = []

  constructor(plan: Plan, roads: Road[], cars: number, all: Everyone, private many: { above: number; seat: number }) {
    this.group.add(this.street)
    for (const [id, rows] of Object.entries(plan.segments)) {
      const band = this.segments[id] = new Band(rows.map((r) => r.line), SIGN.red, 4, { style: 'stripe', alpha: 0.86, order: 1 })
      this.street.add(band.group)
    }
    for (const [id, r] of Object.entries(plan.routes)) {
      const band = this.routes[id] = new Band([r.line], SIGN.orange, 6, { order: 3 })
      band.group.visible = false
      this.street.add(band.group)
    }
    this.shuttle = new Band([plan.shuttle.line], SIGN.teal, 4, { order: 2, speed: 2 })
    this.street.add(this.shuttle.group)
    for (const [id, line] of Object.entries(plan.walks)) {
      const band = this.walks[id] = new Band([line], '#ffd400', 2.6, { order: 4, mark: SIGN.ink, speed: 2.2 })
      band.group.visible = false
      this.street.add(band.group)
    }
    for (const m of [new Streets(roads, cars, 2600), new Loop(plan.shuttle.line, 9, 1.6)]) this.addFleet(m)
    this.crowd = stickLights(sticks(all, many.seat))
    this.show = new ShowFx(many.seat > 20000 ? 54 : 27)
    this.group.add(this.crowd, this.show.group)
    this.seat(false)
  }

  /** Only the stadium's own lights are drawn for someone who sits in it. */
  seat(on: boolean) {
    this.street.visible = !on
    this.show.seat(on)
    this.crowd.geometry.setDrawRange(0, on ? this.many.seat : this.many.above)
  }

  private addFleet(motion: Motion) {
    const at = new Float32Array(motion.vehicles.length * 4), seen: Motion = {
      vehicles: motion.vehicles,
      sample: (time, show) => motion.sample(time, (i, x, y, z, yaw, brake, speed) => { at.set([x, y, z, yaw], i * 4); show(i, x, y, z, yaw, brake, speed) }),
    }
    const fleet = new Fleet(seen, false, 'gl_FragColor.rgb = grade(gl_FragColor.rgb);'), glints = new Glints(motion)
    fleet.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = false; addGrade(o.material as THREE.Material) } })
    this.street.add(fleet.group, glints.points)
    this.fleets.push({ fleet, glints, at, motion })
  }

  update(time: number, distance: number, height: number) {
    SCALE.value = height
    if (!this.street.visible) return
    // From far away a car is smaller than a pixel: it would only speckle the lines.
    const near = distance < 3400
    for (const f of this.fleets) { f.fleet.group.visible = f.glints.points.visible = near; if (near) { f.fleet.update(time, null); f.glints.update(f.at) } }
    for (const b of Object.values(this.routes)) b.fit(distance, 0.0062)
    for (const b of Object.values(this.segments)) b.fit(distance, 0.0022)
    this.shuttle.fit(distance, 0.0036)
    for (const b of Object.values(this.walks)) b.fit(distance, 0.0042)
  }
}

const graded = new WeakSet<THREE.Material>()
/** Vehicles are drawn straight to the screen, so their shader needs the grading functions too. */
function addGrade(m: THREE.Material) {
  if (graded.has(m)) return
  graded.add(m)
  const before = m.onBeforeCompile
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer)
    Object.assign(shader.uniforms, G)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${GRADE}`)
  }
}
