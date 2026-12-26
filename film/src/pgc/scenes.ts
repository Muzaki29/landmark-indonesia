import * as THREE from 'three'
import { sway, track, type Key } from '../engine/camera'
import type { Hud } from '../engine/hud'
import { People, type Walk } from '../engine/people'
import { insideBuilding } from '../engine/city'
import type { Pipeline, Shot } from '../engine/pipeline'
import { U, clamp, smooth } from '../engine/shared'
import { BASE_LOOK, mixLook, type Look } from '../engine/sky'
import { Traffic, type TrafficOptions } from '../engine/traffic'
import { Fleet, parked } from '../engine/vehicles'
import { Clouds, Rain, bolt, lightning } from '../engine/weather'
import { GROW } from './building'
import { SCENES, sceneAt, type Line } from './timeline'
import type { World } from './world'

const look = (o: Partial<Look>): Look => ({ ...BASE_LOOK, ...o })

/** Light through one day in late December, when the sun rises south of east over Jakarta. */
const DAWN = look({
  sunAz: 113, sunEl: 7, sun: [1, 0.56, 0.28], sunPower: 4.6, zenith: [0.13, 0.22, 0.44], horizon: [0.62, 0.42, 0.38], glow: [1.25, 0.66, 0.32], sky: 0.62,
  haze: 0.00052, hazeFall: 0.0062, clouds: 0.5, lamp: 0.35, windows: 0.25, exposure: 1.02, contrast: 1.1, saturation: 1.12, shadowTint: [0.012, 0.012, 0.035], lightTint: [1.02, 0.99, 0.96], bloom: 0.9, vignette: 0.34,
})
const MORNING = look({
  sunAz: 113, sunEl: 17, sun: [1, 0.76, 0.5], sunPower: 5.6, zenith: [0.14, 0.31, 0.62], horizon: [0.72, 0.62, 0.52], glow: [1.2, 0.84, 0.5], sky: 0.74,
  haze: 0.00042, hazeFall: 0.006, clouds: 0.4, exposure: 0.9, contrast: 1.12, saturation: 1.1, shadowTint: [0.006, 0.01, 0.03], lightTint: [1.02, 1, 0.965], bloom: 0.75, vignette: 0.32,
})
const FORENOON = look({ sunAz: 118, sunEl: 42, exposure: 0.82, contrast: 1.12, saturation: 1.1, bloom: 0.55 })
const NOON = look({ sunAz: 150, sunEl: 66, sun: [1, 0.95, 0.87], sunPower: 6.4, exposure: 0.78, clouds: 0.5, contrast: 1.12, saturation: 1.1 })
const GLOOM = look({
  sunAz: 235, sunEl: 40, sun: [0.8, 0.86, 0.95], sunPower: 0.35, zenith: [0.13, 0.16, 0.2], horizon: [0.32, 0.37, 0.42], glow: [0.42, 0.46, 0.5], sky: 0.62,
  haze: 0.0019, hazeFall: 0.004, clouds: 0.95, cloudDark: 1, wet: 1, rain: 1, lamp: 0.55, windows: 0.75, exposure: 1.32, contrast: 1.12, saturation: 1.02, shadowTint: [0, 0.008, 0.02], lightTint: [0.97, 1, 1.03], bloom: 0.9, vignette: 0.42,
})
const DUSK = look({
  sunAz: 246, sunEl: 1.5, sun: [1, 0.45, 0.22], sunPower: 0.25, zenith: [0.045, 0.085, 0.2], horizon: [0.3, 0.2, 0.24], glow: [0.7, 0.32, 0.18], sky: 0.42,
  haze: 0.0008, hazeFall: 0.005, clouds: 0.62, cloudDark: 0.4, stars: 0.05, wet: 0.95, lamp: 1, windows: 1, exposure: 1.18, contrast: 1.12, saturation: 1.12, shadowTint: [0.004, 0.006, 0.028], lightTint: [1.01, 1, 0.99], bloom: 1.25, vignette: 0.4,
})
const NIGHT = look({
  sunAz: 246, sunEl: -4, sun: [0.3, 0.4, 0.7], sunPower: 0.02, zenith: [0.018, 0.032, 0.085], horizon: [0.13, 0.11, 0.15], glow: [0.2, 0.13, 0.12], sky: 0.42,
  haze: 0.00042, hazeFall: 0.0045, clouds: 0.5, cloudDark: 0.5, stars: 0.4, wet: 0.7, lamp: 1, windows: 1, exposure: 1.3, contrast: 1.14, saturation: 1.14, shadowTint: [0.004, 0.006, 0.026], bloom: 1.3, vignette: 0.42,
})

interface Set {
  /** one path, or several with a cut between them; key times count from the start of the scene */
  camera: Key[] | Key[][]
  shake?: number
  shadowFar: number
  aperture?: number
  /** seconds into the scene → weather and light */
  look(t: number): Look
  traffic: Partial<TrafficOptions>
  walks: Walk[]
  leaves: number
  /** centre and half size of the sharp street-light map */
  lamps?: [number, number, number]
  play?(t: number, stage: Stage): void
}

const p = (x: number, y: number, h = 0.12) => new THREE.Vector3(x, h, -y)
const deck = 6.2
const MIX = { mpv: 3.2, car: 1.6, angkot: 1.5, bus: 0.25, busway: 0.22, truck: 0.35, moto: 6.5 }

/** Pavements around the mall, the footbridge, and the crossings. */
const CROWD = {
  front: { path: [p(30, -71), p(49.8, -43.5), p(83.5, 0.3)], count: 60, speed: 1.15, spread: 1.5, both: true },
  windows: { path: [p(46.6, -35.9), p(78.4, 3.5)], count: 22, speed: 0, spread: 0.4 },
  door: { path: [p(24, -70), p(40, -50), p(52, -38)], count: 34, speed: 0, spread: 3.2 },
  tip: { path: [p(-72, -46), p(-50, -72), p(-20, -86), p(8, -84), p(22, -74)], count: 46, speed: 1.1, spread: 1.7, both: true },
  bridge: { path: [p(92, -55, deck), p(74.5, -43.5, deck), p(59, -33, deck)], count: 26, speed: 1.2, spread: 1.15, both: true },
  eastStairs: { path: [p(78.4, -74.6), p(91, -56.6, deck)], count: 7, speed: 0.75, spread: 0.7, both: true },
  westStairs: { path: [p(80.6, -7.6), p(61.4, -31.4, deck)], count: 8, speed: 0.75, spread: 0.7, both: true },
  crossing: { path: [p(-1, -124), p(9, -128), p(36, -133)], count: 14, speed: 1.3, spread: 1.3, both: true },
  east: { path: [p(74, -88), p(104, -48), p(128, -14)], count: 26, speed: 1.05, spread: 1.6, both: true },
  bogor: { path: [p(-3, -330), p(-6, -245), p(-9, -190), p(-22, -150)], count: 30, speed: 1.1, spread: 1.2, both: true },
} satisfies Record<string, Walk>

/** Everyone who does not need the footbridge, which is not built yet in that scene. */
const onGround = [CROWD.front, CROWD.tip, CROWD.crossing, CROWD.east, CROWD.bogor]
const wetCrowd = (w: Walk, count: number): Walk => ({ ...w, count, umbrella: 0.72 })

const SETS: Record<string, Set> = {
  awan: {
    camera: [
      { t: 0, pos: [-2150, 760, 420], look: [-900, 560, 120], fov: 46 },
      { t: 2.6, pos: [-1700, 560, 330], look: [-560, 330, 70], fov: 46 },
      { t: 5, pos: [-1190, 300, 215], look: [-240, 90, 20], fov: 44 },
      { t: 7.5, pos: [-700, 150, 120], look: [40, 22, 0], fov: 42 },
    ],
    shake: 0.5, shadowFar: 1900, leaves: 500, look: (t) => mixLook(DAWN, { ...DAWN, sunEl: 8.5 }, t / 7.5),
    traffic: { count: 700, radius: 1300 }, walks: [],
  },
  jalan: {
    camera: [
      { t: 0, pos: [38.5, 4.4, 452], look: [27, 8, 330], fov: 44 },
      { t: 3.6, pos: [28.5, 7, 366], look: [14, 14, 180], fov: 42 },
      { t: 7.5, pos: [19.5, 12.5, 276], look: [6, 24, 60], fov: 40 },
    ],
    shake: 0.12, shadowFar: 420, leaves: 460, look: () => MORNING, traffic: { count: 900, radius: 800, seed: 12 }, walks: [CROWD.bogor, CROWD.crossing, CROWD.tip, CROWD.front],
  },
  bangun: {
    camera: [
      { t: 0, pos: [122, 37, 54], look: [-8, 0, -4], fov: 46 },
      { t: 2.2, pos: [134, 45, 112], look: [-2, 6, 2], fov: 44 },
      { t: 5, pos: [110, 50, 222], look: [5, 23, 12], fov: 41 },
      { t: 10, pos: [24, 40, 262], look: [6, 28, 30], fov: 38 },
    ],
    shake: 0.2, shadowFar: 720, leaves: 480, look: () => FORENOON, traffic: { count: 900, radius: 800, seed: 4 }, walks: onGround,
    play(t, { world }) {
      const rise = clamp((t - 2.45) / 2.5) ** 1.15
      GROW.value = t < 2.4 ? 0 : t < 5 ? 0.2 + rise * 64 : 200
      world.mall.ghost.value = smooth(0.15, 0.9, t) * (1 - smooth(2.4, 3.8, t)) * 1.5
      world.mall.blueprint.value = smooth(1.7, 2.6, t) * (1 - smooth(4.8, 5.4, t))
      world.mall.crane.position.y = -96 * smooth(5.1, 6.3, t) - 96 * (1 - smooth(1.4, 2.5, t))
      world.mall.crane.visible = t > 1.4 && t < 6.3
      const jib = world.mall.crane.getObjectByName('jib')
      if (jib) jib.rotation.y = 0.5 + t * 0.32
      world.later.forEach((o) => { const up = smooth(4.6, 5.6, t); o.visible = up > 0; o.position.y = -11 * (1 - up) })
    },
  },
  jpo: {
    camera: [
      [
        { t: 0, pos: [98.5, 7.75, 50], look: [66, 10.5, 36.5], fov: 50 },
        { t: 5, pos: [84.5, 7.9, 41.2], look: [50, 13.5, 32], fov: 50 },
      ],
      [
        { t: 5, pos: [56.6, 1.9, 27.8], look: [71.6, 3.5, 6.6], fov: 54 },
        { t: 10, pos: [62, 2, 21], look: [76.6, 3.5, 0.2], fov: 54 },
      ],
    ],
    shake: 0.05, shadowFar: 260, leaves: 260, look: () => NOON, traffic: { count: 850, radius: 700, seed: 23 }, walks: [{ ...CROWD.front, count: 80 }, CROWD.windows, { ...CROWD.door, count: 40 }, { ...CROWD.bridge, count: 30 }, CROWD.eastStairs, CROWD.westStairs, CROWD.tip, CROWD.east],
  },
  hujan: {
    camera: [
      [
        { t: 0, pos: [52.9, 1.5, 44.4], look: [69, 3.6, 23], fov: 50 },
        { t: 5, pos: [49.5, 1.65, 49], look: [66.6, 4.6, 26], fov: 50 },
      ],
      [
        { t: 5, pos: [15.5, 6.2, 232], look: [7, 26, 60], fov: 47 },
        { t: 10, pos: [13.5, 7.2, 210], look: [8, 28, 50], fov: 47 },
      ],
    ],
    shake: 0.04, shadowFar: 240, leaves: 260, look: (t) => ({ ...GLOOM, rain: 0.75 + 0.25 * smooth(0, 3, t) }), lamps: [40, 50, 260],
    traffic: { count: 700, radius: 700, seed: 31, pace: 0.62 },
    walks: [wetCrowd(CROWD.front, 38), wetCrowd(CROWD.tip, 22), { ...CROWD.bridge, count: 18 }, { path: [p(58, -35), p(65, -26)], count: 13, speed: 0, spread: 1.1 }, wetCrowd(CROWD.east, 12)],
  },
  malam: {
    camera: [
      { t: 0, pos: [20.4, 1.3, 218], look: [10.5, 17, 90], fov: 50 },
      { t: 7.5, pos: [18.8, 1.6, 193], look: [9, 21, 70], fov: 50 },
    ],
    shake: 0.03, shadowFar: 260, leaves: 300, look: (t) => mixLook(DUSK, NIGHT, 0.25 + t / 30), lamps: [10, 90, 260],
    traffic: { count: 950, radius: 800, seed: 41, pace: 0.85 }, walks: [CROWD.tip, CROWD.crossing, CROWD.front, CROWD.bogor],
  },
  naik: {
    camera: [
      { t: 0, pos: [15, 24, 226], look: [9, 25, 40], fov: 46 },
      { t: 3.4, pos: [52, 104, 312], look: [4, 25, 10], fov: 46 },
      { t: 7.5, pos: [150, 330, 560], look: [-40, 30, -160], fov: 46 },
      { t: 12.5, pos: [186, 392, 640], look: [-60, 40, -260], fov: 46 },
    ],
    shake: 0.25, shadowFar: 900, leaves: 420, look: () => NIGHT, lamps: [10, 40, 420], traffic: { count: 1250, radius: 1700, seed: 52 }, walks: [CROWD.tip, CROWD.front, CROWD.crossing],
  },
}
// The closing card continues the same rising shot.
SETS.tutup = SETS.naik

/** The path in use at `t` seconds into a scene. */
const cutAt = (camera: Key[] | Key[][], t: number) => {
  const paths = (Array.isArray(camera[0]) ? camera : [camera]) as Key[][]
  return [...paths].reverse().find((k) => k[0].t <= t + 1e-4) ?? paths[0]
}

const SIGNS: Record<string, [string, string, number, number]> = {
  jalan: ['Jalan Raya Bogor', 'ke arah Cililitan', 0.5, 4.2],
  bangun: ['PGC', 'Pusat Grosir Cililitan', 5.1, 9.8],
  jpo: ['JPO Cililitan', 'Jalan Mayjen Sutoyo', 0.4, 3.8],
  hujan: ['Di bawah JPO', 'Jalan Mayjen Sutoyo', 0.5, 4.2],
  malam: ['Jalan Raya Bogor', 'arah pulang', 0.5, 3.8],
}

/** Holds what belongs to the scene on screen and moves it to any moment. */
export class Stage {
  private id = ''
  private fleet: Fleet | null = null
  private people: People | null = null
  private waiting: Fleet
  private lot: Fleet
  private rain = new Rain()
  private clouds = new Clouds()
  private strike = bolt(new THREE.Vector3(-150, 620, -640), new THREE.Vector3(-64, 30, -560), 4)
  private camera: THREE.PerspectiveCamera

  constructor(readonly pipe: Pipeline, readonly world: World) {
    this.camera = new THREE.PerspectiveCamera(40, pipe.width / pipe.height, 0.35, 14000)
    // Riders who pulled over to wait out the rain. They stand in two loose rows at the kerb below the bridge.
    this.waiting = new Fleet(parked(Array.from({ length: 13 }, (_, i) => {
      const row = i % 2, s = (i >> 1) * 1.05 - 3, x = 63.2 + s * 0.61 - row * 1.45, y = -34.2 + s * 0.79 + row * 1.15
      return { kind: 'moto' as const, tint: (i * 0.377 + 0.11) % 1, x, z: -y, yaw: Math.PI - 0.66 + ((i * 7) % 5 - 2) * 0.09 }
    })), true)
    // Cars standing in the open yard east of the road, so it does not look abandoned.
    this.lot = new Fleet(parked(Array.from({ length: 34 }, (_, i) => {
      const row = Math.floor(i / 9), s = (i % 9) * 2.7, skip = (i * 5) % 7 === 0
      return { kind: (i * 3) % 8 === 0 ? 'car' as const : 'mpv' as const, tint: (i * 0.618) % 1, x: skip ? 4000 : 108 + s * 0.6 + row * 7.6, z: 96 - s * 0.8 + row * 6, yaw: 0.93 + (row % 2) * Math.PI }
    })), false)
    this.lot.update(0, null)
    pipe.scene.add(this.rain.group, this.strike, this.waiting.group, this.lot.group)
    // Dry strip under the footbridge
    this.rain.cover(0, 75.5, 44, 21, 2.2, Math.atan2(22, 33), deck - 0.4)
  }

  private enter(id: string) {
    // The closing card shares its set with the rising shot, so nothing is rebuilt between them.
    if (id === this.id || id === 'tutup' && this.id === 'naik') return
    this.id = id === 'tutup' ? 'naik' : id
    const { pipe, world } = this, set = SETS[id], start = SCENES.find((s) => s.id === this.id)?.start ?? 0, last = this.id === 'naik' ? 12.6 : 10.1
    for (const old of [this.fleet, this.people]) old?.dispose()
    if (this.fleet) pipe.scene.remove(this.fleet.group)
    if (this.people) pipe.scene.remove(this.people.mesh)
    const traffic = new Traffic(world.data.links, { count: 800, radius: 800, seed: 1, mix: MIX, ...set.traffic }).record(last)
    this.fleet = new Fleet(traffic, id === 'hujan')
    this.people = new People(set.walks, Math.round(start * 7) + 3)
    pipe.scene.add(this.fleet.group, this.people.mesh)
    const length = Math.max(...set.camera.flat().map((k) => k.t))
    world.trees.focus(Array.from({ length: 17 }, (_, i) => track(cutAt(set.camera, i / 16 * length))(i / 16 * length).pos), set.leaves)
    GROW.value = 200
    world.mall.ghost.value = world.mall.blueprint.value = 0
    world.mall.crane.visible = false
    this.waiting.group.visible = id === 'hujan'
    this.waiting.update(0, null)
    world.later.forEach((o) => { o.visible = true; o.position.y = 0 })
  }

  /** Draw one film frame. `samples` sub-frames are averaged for blur, soft shadows and smooth edges. */
  draw(frame: number, fps: number, samples: number) {
    const now = frame / fps, scene = sceneAt(now)
    this.enter(scene.id)
    const { pipe, world } = this, set = SETS[scene.id], start = SCENES.find((s) => s.id === this.id)?.start ?? 0, t = now - start
    const path = track(cutAt(set.camera, t)), mood = set.look(t), shutter = 0.5 / fps
    U.uTime.value = now
    U.uFlash.value = scene.id === 'hujan' ? lightning(t - 0.6) * 0.7 + lightning(t - 6.55) : 0
    pipe.setLook(mood)
    this.rain.group.visible = mood.rain > 0.02
    this.rain.light.setRGB(...mood.horizon).multiplyScalar(mood.sky * 2.1)
    this.strike.visible = U.uFlash.value > 0.01

    const cloudy = scene.id === 'awan'
    pipe.blend = cloudy ? this.clouds.pass : null
    pipe.beforeBlend = null
    if (cloudy) {
      const u = this.clouds.uniforms
      u.sunLight.value.setRGB(...mood.sun).multiplyScalar(2.5)
      u.skyLight.value.setRGB(...mood.zenith).lerp(new THREE.Color(...mood.horizon), 0.55).multiplyScalar(mood.sky * 1.5)
      pipe.beforeBlend = (camera, sub) => this.clouds.aim(camera, sub)
    }

    let first = true
    pipe.render(samples, frame, (u) => {
      // The shutter of the very first frame would otherwise open before the film begins.
      const time = Math.max(0, now + (u - 0.5) * shutter), local = clamp(time - start, 0, 99)
      U.uTime.value = time
      set.play?.(local, this)
      world.mall.update(time)
      if (first) world.lamps.begin()
      this.fleet?.update(local, first && mood.lamp > 0.05 ? world.lamps : null)
      this.people?.update(local)
      if (first && mood.lamp > 0.05) world.lamps.update(...(set.lamps ?? [0, 40, 420]))
      first = false
      const at = path(local), drift = sway(time, set.shake ?? 0), c = this.camera
      c.fov = at.fov
      c.position.copy(at.pos).add(drift)
      c.up.set(0, 1, 0)
      c.near = Math.max(0.2, at.pos.y * 0.02)
      c.lookAt(at.look.add(drift.multiplyScalar(0.4)))
      const shot: Shot = { camera: c, shadowFar: set.shadowFar, aperture: set.aperture, focus: at.look.distanceTo(at.pos) }
      return shot
    })
    return { t, scene: scene.id }
  }

  /** Every tenth of a second: is the lens inside a building, or does a vehicle drive through it? */
  audit(seconds: number) {
    const found: string[] = []
    let last = ''
    for (let i = 0; i < seconds * 10; i++) {
      const now = i / 10, scene = sceneAt(now)
      this.enter(scene.id)
      const start = SCENES.find((s) => s.id === this.id)?.start ?? 0, set = SETS[scene.id], c = track(cutAt(set.camera, now - start))(now - start).pos
      const wall = insideBuilding(this.world.data, c.x, c.y, c.z), hit = wall ?? this.fleet?.touches(now - start, c) ?? null
      if (hit && hit !== last) found.push(`${now.toFixed(1)} dtk ${scene.id}: kamera ${c.toArray().map((v) => v.toFixed(1)).join(', ')} kena ${hit}`)
      last = hit ?? ''
    }
    return found
  }

  /** Titles, place names, subtitles and credits for the same moment. */
  write(hud: Hud, now: number, lines: Line[]) {
    const scene = sceneAt(now), t = now - scene.start, sign = SIGNS[scene.id]
    if (scene.id === 'awan') hud.title('CILILITAN', 'Jakarta Timur   6,26° LS  106,87° BT', now, 0.5, 5.9, 0.4)
    if (sign) hud.sign(sign[0], sign[1], scene.clock, t, sign[2], sign[3])
    if (scene.id === 'bangun') {
      hud.counter('Dulu', 'terminal bus (ilustrasi)', t, 0.4, 2.5, 0.29)
      const year = t < 3.35 ? 2002 : t < 4.2 ? 2003 : 2004
      hud.counter(String(year), 'gedung dibangun', t, 2.6, 5.05, 0.29)
    }
    for (const l of lines) hud.caption(l, now)
    if (scene.id !== 'tutup') return
    hud.shade('#05070c', 0.52 * smooth(0, 0.9, t))
    hud.title('PGC', '', now, scene.start + 0.35, scene.end + 9, 0.37, 380)
    const a = smooth(0.9, 1.5, t), b = smooth(1.5, 2.1, t)
    hud.text('Pusat Grosir Cililitan', 0.5, 0.412, 58, 600, a)
    hud.text(`${thousands(this.world.data.count)} bangunan dari peta asli`, 0.5, 0.447, 40, 500, a, 'rgba(255,255,255,.85)')
    const c = smooth(1.9, 2.5, t), quiet = 'rgba(255,255,255,.82)'
    hud.text('Dibuat dengan kode oleh SyahduLab', 0.5, 0.52, 42, 500, b)
    hud.text('syahdulab.biz.id', 0.5, 0.554, 60, 700, b, '#ffd27a')
    hud.text('Terinspirasi karya para pembuat aslinya', 0.5, 0.624, 38, 500, c, quiet)
    hud.text('@mirudake.ai    @zaldintech', 0.5, 0.654, 50, 700, c)
    hud.text('@wahabrozyda    @danialfrzi', 0.5, 0.684, 50, 700, c)
    hud.text('Data peta © OpenStreetMap contributors', 0.5, 0.744, 32, 500, c, quiet)
    hud.text('Tinggi, warna, kendaraan, dan orang adalah perkiraan', 0.5, 0.763, 32, 500, c, quiet)
    hud.shade('#000000', smooth(4.55, 4.98, t))
  }
}

const thousands = (n: number) => n.toLocaleString('id-ID')
