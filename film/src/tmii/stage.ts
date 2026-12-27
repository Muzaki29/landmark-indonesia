import * as THREE from 'three'
import { sway, track, type Key } from '../engine/camera'
import type { Shot } from '../engine/pipeline'
import { AFTERNOON, type Day } from './firmament'
import { DAYLIGHT, type Exposure } from './exposure'
import { pairs, toneFor, within } from './land'
import { L } from './light'
import type { Picture } from './picture'
import { VIEWS, type Place, type View } from './shots'
import { FILM_DAY, hours, sunOver } from './sun'
import { shotAt } from './timeline'
import type { World } from './world'

type P3 = [number, number, number]
/** Where the camera is at one instant of a film frame, and the clock of everything that moves. */
interface Moment { pos: THREE.Vector3; look: THREE.Vector3; fov: number; time: number }

const aim = (p: Place): { pos: P3; look: P3 } => {
  const a = THREE.MathUtils.degToRad(p.yaw), e = THREE.MathUtils.degToRad(p.pitch), pos: P3 = [p.x, p.up, -p.north]
  return { pos, look: [pos[0] + Math.cos(a) * Math.cos(e) * 100, pos[1] + Math.sin(e) * 100, pos[2] - Math.sin(a) * Math.cos(e) * 100] }
}

/** The camera of a shot at any second after its start. */
const along = (view: View) => track(view.path.map((p): Key => ({ t: p.t, fov: p.fov, ...aim(p) })), view.path.length > 8 ? 0 : undefined)

/** Directions of the sky that a camera sees along its path, a little wider than needed; nothing when it looks at the top of the sky. */
function skyWindow(places: Place[], aspect: number): [number, number, number, number] | null {
  const seen: P3[] = []
  for (const p of places) {
    const { pos, look } = aim(p), f = new THREE.Vector3(...look).sub(new THREE.Vector3(...pos)).normalize(), s = new THREE.Vector3(-f.z, 0, f.x).normalize(), u = new THREE.Vector3().crossVectors(s, f), h = Math.tan(THREE.MathUtils.degToRad(p.fov / 2 + 1.2))
    for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) seen.push(f.clone().addScaledVector(s, a * h * aspect).addScaledVector(u, b * h).normalize().toArray())
  }
  const high = Math.max(...seen.map((v) => Math.asin(v[1]))), from = aim(places[0]), mid = Math.atan2(from.look[0] - from.pos[0], from.pos[2] - from.look[2])
  if (high < 0.02 || high > 1.3) return null
  const turn = seen.filter((v) => v[1] > -0.05).map((v) => { const a = Math.atan2(v[0], -v[2]) - mid; return Math.atan2(Math.sin(a), Math.cos(a)) }), lo = Math.min(...turn), hi = Math.max(...turn)
  return hi - lo > 2.6 ? null : [mid + (lo + hi) / 2, (hi - lo) * 1.05 + 0.02, 0, high + 0.02]
}

export class Stage {
  private camera = new THREE.PerspectiveCamera(40, 1, 0.2, 20000)
  constructor(readonly picture: Picture, readonly world: World) {}

  /** Light for a clock time on the film's day, with changes per scene. */
  private light(clock: string, change: Partial<Day>, exposure: Partial<Exposure> = {}, ev = 0, mirror = 0) {
    const sun = sunOver(FILM_DAY, hours(clock))
    this.picture.setDay({ ...AFTERNOON, sunAz: sun.az, sunEl: sun.el, ...change })
    toneFor(change.sunEl ?? sun.el)
    const auto = this.picture.sky.meter()
    this.picture.exposure = { ...DAYLIGHT, ...auto, stops: auto.stops + ev, ...exposure }
    L.uMirrorLevel.value = mirror
  }

  /** Pixels that the ground moves in the picture while the shutter is open, at most. */
  private smear(at: (u: number) => Moment) {
    const { width, height } = this.picture
    const [a, b] = [at(0), at(1)].map((c) => {
      const ahead = c.look.clone().sub(c.pos).normalize(), flat = Math.hypot(ahead.x, ahead.z)
      const right = flat < 0.01 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-ahead.z, 0, ahead.x).divideScalar(flat)
      return { pos: c.pos, ahead, right, up: new THREE.Vector3().crossVectors(right, ahead), pixels: height / 2 / Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) }
    })
    const high = Math.max(0.3, a.pos.y - Math.max(L.uMirrorLevel.value, this.world.land.height(a.pos.x, -a.pos.z)))
    let most = 0
    for (const x of [-width / 2, 0, width / 2]) for (const y of [-height / 2, 0, height / 2]) {
      // The point on the ground, or far away, that the first camera sees here, and where the second camera sees it.
      const p = a.ahead.clone().addScaledVector(a.right, x / a.pixels).addScaledVector(a.up, y / a.pixels)
      p.multiplyScalar(p.y < 0 ? Math.min(400, high / -p.y) : 400).add(a.pos).sub(b.pos)
      const k = b.pixels / Math.max(0.5, p.dot(b.ahead))
      most = Math.max(most, Math.hypot(p.dot(b.right) * k - x, p.dot(b.up) * k - y))
    }
    return most
  }

  private take(frame: number, wanted: number, far: number, at: (u: number) => Moment, [aperture, focus] = [0, 0]) {
    // A fast camera needs more sub-frames, or every edge shows up several times instead of blurring.
    const samples = Math.min(wanted * 3, Math.max(wanted, Math.ceil(this.smear(at) / 1.1)))
    let sub = 0
    this.picture.render(samples, frame, (u): Shot => {
      const c = at(u), camera = this.camera
      camera.position.copy(c.pos)
      // Looking straight down there is no sky to put on top, so north goes there.
      if (Math.hypot(c.look.x - c.pos.x, c.look.z - c.pos.z) < 1) camera.up.set(0, 0, -1)
      else camera.up.set(0, 1, 0)
      camera.fov = c.fov
      camera.aspect = this.picture.width / this.picture.height
      camera.lookAt(c.look)
      camera.updateProjectionMatrix()
      this.world.update(c.time)
      this.world.forest.update(camera, sub++, this.picture.height, far)
      return { camera, shadowFar: far, aperture, focus }
    })
    return { samples, triangles: this.picture.renderer.info.render.triangles, calls: this.picture.renderer.info.render.calls }
  }

  draw(frame: number, fps: number, samples: number) {
    const t = frame / fps, shot = shotAt(t), view = VIEWS[shot.id]
    if (!view) throw new Error(`Adegan "${shot.id}" belum dibuat`)
    this.light(view.clock ?? shot.clock, view.day ?? {}, view.exposure, view.ev, view.mirror)
    this.picture.sky.frame(skyWindow(view.path, this.picture.width / this.picture.height))
    this.world.lamps.aim(view.lit ?? [view.path[0].x, view.path[0].north, 500], view.path[0].fov, this.picture.height)
    this.standOn(!!view.onTower)
    this.world.cable.board(view.ride)
    const path = along(view)
    // The shutter stays open for half of each frame.
    return this.take(frame, samples, view.far ?? 700, (u) => {
      const now = t + (u - 0.5) * 0.5 / fps, time = now + (view.shift ?? 0), c = path(now - shot.start), drift = sway(now, view.hand ?? 0)
      if (view.ride !== undefined) {
        const seat = this.world.cable.seat(view.ride, time), look = c.look.clone().sub(c.pos)
        c.pos.applyMatrix4(seat)
        c.look.copy(c.pos).add(look)
      }
      return { pos: c.pos.add(drift), look: c.look.add(drift.multiplyScalar(2)), fov: c.fov, time }
    }, view.lens)
  }

  /** Every tenth of a second: is the lens under the ground or the water, inside a house, among the leaves of a tree, or in a visitor? */
  audit(seconds: number) {
    const { land, forest, folk, cable } = this.world, found: string[] = [], spot = new THREE.Vector3(), matrix = new THREE.Matrix4()
    const houses = land.park.houses.map((h) => ({ name: h.name || String(h.id), top: h.height, ring: pairs(h.ring) }))
    let last = ''
    for (let i = 0; i < seconds * 10; i++) {
      const t = i / 10, shot = shotAt(t), view = VIEWS[shot.id], time = t + (view.shift ?? 0), p = along(view)(t - shot.start).pos
      this.world.update(time)
      if (view.ride !== undefined) p.applyMatrix4(cable.seat(view.ride, time))
      const north = -p.z, floor = Math.max(view.mirror ?? 0, land.height(p.x, north))
      let hit = p.y < floor + 0.35 ? `tanah atau air, ${(p.y - floor).toFixed(2)} m di atasnya` : ''
      if (!hit && !view.onTower) hit = houses.find((h) => p.y < floor + h.top && within(h.ring, p.x, north))?.name ?? ''
      if (!hit && forest.plants.some((q) => q.kind < 6 && Math.hypot(q.x - p.x, q.y + q.middle * 1.4 - p.y, q.z - p.z) < q.middle * 0.5)) hit = 'daun pohon'
      for (let k = 0; !hit && k < folk.mesh.count; k++) {
        folk.mesh.getMatrixAt(k, matrix)
        if (Math.hypot(spot.setFromMatrixPosition(matrix).x - p.x, spot.z - p.z) < 0.6 && p.y > spot.y && p.y < spot.y + 1.9) hit = 'pengunjung'
      }
      if (hit && hit !== last) found.push(`${t.toFixed(1)} dtk ${shot.id}: kamera ${p.toArray().map((v) => v.toFixed(1)).join(', ')} kena ${hit}`)
      last = hit
    }
    return found
  }

  /** With the camera on the viewing tower the building itself stays out of the picture, but its shadow still falls on the garden. */
  private standOn(tower: boolean) {
    this.world.tower.traverse((o) => { if (o instanceof THREE.Mesh) o.material.colorWrite = o.material.depthWrite = !tower })
  }

  /** A single photograph from any place, for tests and stills. */
  photo(place: Place, clock: string, samples: number, change: Partial<Day> = {}, exposure: Partial<Exposure> = {}, time = 40, far = 900, ev = 0, mirror = 0) {
    this.light(clock, change, exposure, ev, mirror)
    this.picture.sky.frame(skyWindow([place], this.picture.width / this.picture.height))
    this.world.lamps.aim([place.x, place.north, 700], place.fov, this.picture.height)
    const a = aim(place)
    this.standOn(Math.hypot(place.x + 127, place.north - 85) < 9 && place.up < 26)
    this.world.cable.board()
    return this.take(0, samples, far, (u) => ({ pos: new THREE.Vector3(...a.pos), look: new THREE.Vector3(...a.look), fov: place.fov, time: time + (u - 0.5) / 60 }))
  }
}
