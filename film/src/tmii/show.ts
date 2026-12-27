import * as THREE from 'three'
import { random } from '../engine/shared'
import type { Visitor } from './folk'
import { buildJets, type Jet } from './jets'
import { LAMP_TONE, lamp } from './lamps'
import { at, isleTop, offset, pairs, resample, within, type Land } from './land'

/**
 * The evening fountain show between Java and Kalimantan. Its floats and the
 * covers over its lamps are measured in the reference photo of the lake; the
 * shapes of the water follow a photograph of 1 September 2023. Heights, the
 * number of jets and the rhythm are estimates.
 */
const WEST: [number, number] = [90.5, 75.4], EAST: [number, number] = [143, 60.6]
const WAY = Math.atan2(EAST[1] - WEST[1], EAST[0] - WEST[0])
/** Point on the row, `u` from west to east, moved `back` metres to the north. */
const row = (u: number, back = 0): [number, number] => [WEST[0] + (EAST[0] - WEST[0]) * u - Math.sin(WAY) * back, WEST[1] + (EAST[1] - WEST[1]) * u + Math.cos(WAY) * back]
/** Middle of the row, for cameras and visitors that look at it. */
export const SHOW = { x: (WEST[0] + EAST[0]) / 2, north: (WEST[1] + EAST[1]) / 2 }

const GOLD = new THREE.Color(1.72, 0.84, 0.28)

/** Places of the swinging nozzles: one at each end, and five pairs whose streams cross. */
const SWING = [0, 0.091, 0.155, 0.252, 0.332, 0.432, 0.514, 0.609, 0.7, 0.807, 0.895, 1]

export function buildShow() {
  const rnd = random(8), jets: Jet[] = [], blue = new THREE.Color(0.11, 0.04, 1), violet = new THREE.Color(0.24, 0.065, 1), pos = (p: [number, number], y = 0.12) => at(p[0], p[1], y)
  const beat = 1 / 3
  SWING.forEach((u, i) => {
    const p = row(u), pair = i % 2 ? 0 : 0.5
    jets.push({ pos: pos(p), speed: 20.6, way: WAY, swing: 0.27, beat, phase: pair, spread: 0.011, size: 0.036, drops: 26000, mist: 0.16, rough: 0.16, lamp: violet.clone().multiplyScalar(1.5) })
    lamp(p[0], p[1], 0, 0.35, violet, 1.6, 0.6, 0.34)
  })
  // Thin tall jets behind them, and a low curtain of spray along the whole row.
  for (let i = 0; i < 12; i++) jets.push({ pos: pos(row((i + 0.5) / 12 + (rnd() - 0.5) * 0.02, 3.4)), speed: 27.5, spread: 0.007, size: 0.034, drops: 14000, mist: 0.3, rough: 0.5, low: 0.8, pulse: beat / 2, phase: i / 12, lamp: blue.clone().multiplyScalar(1.25) })
  for (let i = 0; i < 22; i++) jets.push({ pos: pos(row((i + 0.5) / 22, 1.7)), speed: 8.6 + rnd() * 2.4, spread: 0.12, size: 0.07, drops: 5000, mist: 0.5, low: 0.7, pulse: beat, phase: (i * 0.29) % 1, lamp: blue.clone().multiplyScalar(0.8) })
  // What the lit water sheds on the islands and the lake around it.
  for (let i = 0; i < 9; i++) { const p = row((i + 0.5) / 9, 1); lamp(p[0], p[1], 0, 6, blue, 55) }
  const spray = buildJets(jets, 0.02, 21)
  spray.set.uFade.value = 12
  spray.set.uAlpha.value = 0.2
  spray.set.uWind.value.set(-0.7, 0, 0.35)
  return spray.mesh
}

/** People along the edge of the walkway on the south shore who watch the show. */
export function watchers(land: Land, people: Visitor[]) {
  const rnd = random(71), edge = resample(offset(pairs(land.park.lake), 0.85), 0.62, true).filter(([x, n]) => x > 66 && x < 118 && n > 9 && n < 24)
  for (let i = 0; i < edge.length; i++) {
    // Families and friends stand close together, with room between the groups.
    if (Math.sin(i * 0.93) + Math.sin(i * 0.41 + 1) < 0.1 || rnd() < 0.12) continue
    const [x, n] = edge[i], p = at(x + (rnd() - 0.5) * 0.3, n + (rnd() - 0.5) * 0.3, 1.165)
    people.push({ pos: p, turn: Math.atan2(SHOW.x - p.x, -SHOW.north - p.z) + (rnd() - 0.5) * 0.7, pose: 'stand' })
  }
}

/** Lamps that are only seen after dark: along roads and footpaths, at the houses of the town, around the islands. */
export function lampsOfTheTown(land: Land) {
  const rnd = random(19), { park } = land, tones = [LAMP_TONE.sodium, LAMP_TONE.neutral, LAMP_TONE.cold, LAMP_TONE.warm], border = pairs(park.border)
  const beside = (pts: [number, number][], gap: number, side: number, put: (x: number, north: number, i: number) => void) => {
    const p = resample(pts, gap)
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      put(p[i][0] - (b[1] - a[1]) / l * side, p[i][1] + (b[0] - a[0]) / l * side, i)
    }
  }
  for (const r of park.roads) {
    const pts = pairs(r.pts), big = r.kind === 'motorway' || r.kind === 'primary' || r.kind === 'secondary', own = within(border, ...pts[0])
    const tone = own ? LAMP_TONE.neutral : big ? tones[rnd() < 0.45 ? 0 : 1] : tones[Math.floor(rnd() * 4)], turn = rnd() < 0.5 ? 1 : -1
    beside(pts, big ? 34 : own ? 27 : 31, turn * (r.width / 2 + 0.7), (x, north) => {
      if (Math.abs(x) > 2600 || Math.abs(north) > 2600 || (!big && !own && rnd() < 0.25)) return
      lamp(x, north, land.height(x, north), big ? 9 : own ? 5.5 : 4.6, tone, big ? 17 : own ? 7 : 3.2 + rnd() * 3, big ? 0.1 : 0.16, 0.3)
    })
  }
  for (const p of park.paths) beside(pairs(p.pts), 16, 1.6, (x, north) => { if (rnd() < 0.8) lamp(x, north, land.height(x, north), 3, LAMP_TONE.warm, 1.9, 0.3, 0.22) })
  // Garden lamps along the shores of the islands; there are more of them here than photographs show, so that the map can be read from above.
  for (const isle of park.islands) for (const [x, north] of resample(offset(pairs(isle.ring), -0.4), isle.area > 60 ? 6.4 : 3.6, true)) lamp(x, north, isleTop(isle.area), 0.4, GOLD, 0.42, 0.45, 0.13)
  const f = park.city
  for (let i = 0; i < f.length; i += 6) {
    if (rnd() > 0.5) continue
    const [x, north, turn, a, b] = f.slice(i, i + 5), side = rnd() < 0.5 ? 1 : -1, px = x - Math.sin(turn) * side * (b + 0.8) + Math.cos(turn) * (rnd() - 0.5) * a, pn = north + Math.cos(turn) * side * (b + 0.8) + Math.sin(turn) * (rnd() - 0.5) * a
    lamp(px, pn, land.height(px, pn), 2.5, tones[1 + Math.floor(rnd() * 3)], 0.5 + rnd() * 1.5, 0.45, 0.16)
  }
  for (const h of park.houses) {
    const ring = pairs(h.ring), n = Math.max(1, Math.round(ring.length / 4))
    for (let i = 0; i < n; i++) { const [x, north] = ring[Math.floor(rnd() * ring.length)]; lamp(x, north, land.height(x, north), 3, LAMP_TONE.warm, 1.4 + rnd() * 1.6, 0.2, 0.2) }
  }
}
