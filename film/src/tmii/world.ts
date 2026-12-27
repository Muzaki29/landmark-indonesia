import * as THREE from 'three'
import { clamp, lerp, random } from '../engine/shared'
import { CASTLE, buildCastle } from './castle'
import { ROAD, onCourt } from './court'
import { Folk, type Visitor } from './folk'
import { Forest, type Extra } from './forest'
import { Land, buildGround, buildIslands, buildRoads, buildShore, buildWater, isleTop, offset, pairs, resample, within } from './land'
import { CableCar, buildGarden, buildTerraces, buildTheatre, buildTower, dressShore } from './lakeside'
import { LAMPS, LampField } from './lamps'
import { L } from './light'
import { GATE, baliGround, buildBali } from './bali'
import { SQUARE, buildBatak } from './batak'
import { YARD, buildMinang } from './minang'
import type { Picture } from './picture'
import { buildShow, lampsOfTheTown, watchers } from './show'
import { buildSnail, snailGround } from './snail'
import { Surfaces } from './surfaces'
import { buildTurf, type Blade } from './turf'
import { TUGU, buildTugu, tuguGround } from './tugu'
import { buildCity, buildHouses, buildSkyline } from './town'

/** Outlines that have a model of their own. */
const MODELLED = new Set([496878076, 496878077, 197150658, 127212984, 127212976, 197150654, 197726841, 1315499106, 1504736758, 1504736759, 197726843, 1504736753, 498463007, 508852219, 508852220, 1315793218, 1315793219])

export interface World { land: Land; tower: THREE.Group; forest: Forest; cable: CableCar; folk: Folk; lamps: LampField; surfaces: Surfaces; update: (time: number) => void; count: Record<string, number> }

/** Red channel of the ground picture: how paved a spot is, 0..1. */
function paving(image: CanvasImageSource & { width: number; height: number }, box: number[]) {
  const c = document.createElement('canvas'), w = 1120, h = 600
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) throw new Error('2D canvas is not available')
  g.drawImage(image, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h).data
  return (x: number, y: number) => {
    const i = Math.floor(clamp((x - box[0]) / (box[2] - box[0]), 0, 0.9999) * w), j = Math.floor(clamp((box[3] - y) / (box[3] - box[1]), 0, 0.9999) * h)
    return d[(i + j * w) * 4] / 255
  }
}

/** Smooth random hills between 0 and 1, for patches of plants. */
function patches(seed: number, size: number) {
  const rnd = random(seed), grid = Float32Array.from({ length: 4096 }, rnd), at = (i: number, j: number) => grid[((i % 64) + 64) % 64 + (((j % 64) + 64) % 64) * 64], ease = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number) => { const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), a = ease(u - i), b = ease(v - j); return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b) }
}

export async function buildWorld(picture: Picture, base: string): Promise<World> {
  const [land, surfaces, cover] = await Promise.all([Land.load(base), Surfaces.load(base), new THREE.TextureLoader().loadAsync(`${base}/land.png`)])
  const { scene } = picture, park = land.park, people: Visitor[] = [], rnd = random(12), extra: Extra[] = []
  // The castle stands lower than the map of heights says. Trees keep their tops, which were read from the photograph.
  const trees = park.trees, before = (x: number, north: number) => land.height(x, north), old = Array.from({ length: trees.length / 4 }, (_, i) => before(trees[i * 4], trees[i * 4 + 1]))
  land.sites.push({ box: CASTLE.box, soft: 14, step: 2, up: () => CASTLE.ground })
  for (let i = 0; i < old.length; i++) trees[i * 4 + 3] += Math.max(0, old[i] - land.height(trees[i * 4], trees[i * 4 + 1]))
  // The road that passes the castle is broader than the rest.
  for (const r of park.roads) if (pairs(r.pts).some(([x, north]) => Math.hypot(x - 520.6, north - 62.6) < 0.5) && r.width > 6) r.width = ROAD.half * 2
  // The snail stands on a terrace; its forecourt lies lower.
  land.sites.push({ box: [-590, -300, -390, -140], soft: 10, step: 1, up: snailGround }, { box: YARD.box, soft: 5, step: 2, up: () => YARD.ground }, { box: SQUARE.box, soft: 5, step: 2, up: () => SQUARE.ground }, { box: GATE.box, soft: 6, step: 1, up: baliGround },
    { box: [TUGU.x - TUGU.lawn - 1, TUGU.north - TUGU.lawn - 1, TUGU.x + TUGU.lawn + 1, TUGU.north + TUGU.lawn + 1], soft: 0.5, step: 1, up: tuguGround })
  // Where photographs show grass, the paving of the map gives way.
  const lawn = document.createElement('canvas'), ink = lawn.getContext('2d'), map = cover.image as HTMLImageElement, [west, , , northEdge] = park.land
  if (!ink) throw new Error('2D canvas is not available')
  lawn.width = map.width
  lawn.height = map.height
  ink.drawImage(map, 0, 0)
  ink.globalCompositeOperation = 'multiply'
  ink.fillStyle = '#0ff'
  for (const s of land.sites) ink.fillRect(s.box[0] - west, northEdge - s.box[3], s.box[2] - s.box[0], s.box[3] - s.box[1])
  const ground = buildGround(land, surfaces, new THREE.CanvasTexture(lawn)), isles = buildIslands(park, surfaces), shore = buildShore(land, surfaces), water = buildWater(land)
  const tower = buildTower(surfaces, land)
  scene.add(tower, ground, isles.group, shore.group, buildRoads(land, surfaces), water, buildTheatre(surfaces, people), buildTerraces(surfaces), buildCastle(surfaces, people, extra), buildSnail(surfaces, people, extra), buildMinang(surfaces, people, extra), buildBatak(surfaces, people, extra), buildBali(surfaces, people, extra), dressShore(land, surfaces, isles.lamps, people), buildHouses(land, surfaces, MODELLED), buildCity(land), buildSkyline(surfaces))
  const show = buildShow()
  watchers(land, people)
  lampsOfTheTown(land)
  scene.add(show)
  const tugu = buildTugu(surfaces, people, extra)
  scene.add(tugu.group)
  picture.notMirrored.push(water, tugu.water)
  const cable = new CableCar(surfaces)
  scene.add(cable.group)

  // Grass that stands on the islands: short bunches everywhere, long green patches here and there, creepers over the rims.
  const blades: Blade[] = [], long = patches(3, 6.5), creep = patches(4, 4.2), size = patches(5, 1.7)
  const blade = (x: number, north: number, y: number, edge = false) => {
    // Only Sumatra grows wild; the lawns of the other islands are mown, apart from their edges.
    const mown = x > 44 || north < 55, lush = long(x, north) > (edge ? 0.66 : mown ? 0.93 : 0.8) && rnd() < 0.85
    blades.push({ x, north, y, tall: lush ? lerp(0.24, 0.46, rnd()) : (lerp(0.05, 0.13, rnd()) + 0.09 * size(x, north)) * (mown ? 0.6 : 1), lush: lush ? 1 : 0 })
  }
  for (const isle of park.islands) {
    const ring = pairs(isle.ring), top = isleTop(isle.area), v = isle.verts
    for (let i = 0; i < isle.faces.length; i += 3) {
      const [a, b, c] = [isle.faces[i] * 3, isle.faces[i + 1] * 3, isle.faces[i + 2] * 3], area = Math.abs((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (v[b + 1] - v[a + 1])) / 2
      for (let n = area * 6 + rnd(); n >= 1; n--) {
        const r = Math.sqrt(rnd()), q = rnd(), mix = (k: number) => v[a + k] * (1 - r) + v[b + k] * r * (1 - q) + v[c + k] * r * q
        blade(mix(0), mix(1), top - 0.04 + mix(2))
      }
    }
    for (const [x, north] of resample(offset(ring, -0.24), 0.16, true)) if (rnd() < 0.8) blade(x + (rnd() - 0.5) * 0.12, north + (rnd() - 0.5) * 0.12, top - 0.02, true)
    for (const [x, north] of resample(offset(ring, -0.22), 0.2, true)) if (creep(x, north) > 0.6 && rnd() < 0.7) extra.push({ type: 9, x: x + (rnd() - 0.5) * 0.5, north: north + (rnd() - 0.5) * 0.5, base: top - 0.03, height: lerp(0.1, 0.25, rnd()) })
  }
  // Yellow-green plants hang from the edge of the walkway, bushes stand behind it.
  const lake = pairs(park.lake)
  for (const [x, north] of resample(offset(lake, -0.42), 0.42, true)) if (creep(x * 0.35, north * 0.35) > 0.34) extra.push({ type: rnd() < 0.72 ? 9 : 8, x, north, base: 0.25 + rnd() * 0.55, height: lerp(0.35, 0.8, rnd()) })
  // Planting beds behind the walkway: low shrubs of several kinds that grow into each other.
  for (const [x, north] of resample(offset(lake, 5.3), 0.75, true)) {
    if (creep(x * 0.21 + 9, north * 0.21) < 0.55 || (x > 424 && north > 4 && north < 162)) continue
    const kind = rnd(), p = x + (rnd() - 0.5) * 1.6, q = north + (rnd() - 0.5) * 1.6
    extra.push({ type: kind < 0.45 ? 7 : kind < 0.8 ? 9 : 8, x: p, north: q, base: Math.max(1.1, land.height(p, q)) - 0.05, height: kind < 0.45 ? lerp(0.4, 1, rnd()) : kind < 0.8 ? lerp(0.35, 0.75, rnd()) : lerp(0.5, 1, rnd()) })
  }
  // Undergrowth below the trees of the south shore: from the lake no ground shows between the trunks.
  for (let d = 13; d < 40; d += 1.7) for (const [x, north] of resample(offset(lake, d), 2, true)) {
    if (x < 110 || x > 420 || north > 45 || rnd() < 0.35 + 0.3 * creep(x * 0.2, north * 0.2)) continue
    const p = x + (rnd() - 0.5) * 1.8, q = north + (rnd() - 0.5) * 1.8, base = land.height(p, q), young = rnd() < 0.14
    if (base > 0.9) extra.push({ type: young ? 6 : 7, x: p, north: q, base: base - 0.1, height: young ? lerp(3, 5, rnd()) : lerp(0.7, 2.3, rnd()) })
  }

  // In front of the viewing tower: rough grass, ornamental tufts and two young coconut palms.
  for (let d = 4.9; d < 26; d += 0.34) for (const [x, north] of resample(offset(lake, d), 0.42, true)) {
    if (x > -62 || north < 48 || north > 122) continue
    const p = x + (rnd() - 0.5) * 0.3, q = north + (rnd() - 0.5) * 0.3
    if (Math.hypot(p + 112, q - 84) > 24.5) blade(p, q, land.height(p, q) - 0.02)
    if (d > 8 && rnd() < 0.01 && long(x, north) > 0.4) extra.push({ type: 8, x: p, north: q, base: land.height(p, q), height: lerp(0.5, 1.1, rnd()) })
  }
  const palms: [number, number, number][] = [[-92.5, 91.5, 8.6], [-91.5, 76.5, 8], [-94, 104, 9.2], [-93, 64, 8.6]]
  for (const [x, north, height] of palms) extra.push({ type: 3, x, north, base: land.height(x, north), height })
  scene.add(buildGarden(land, surfaces, palms.map(([x, north]) => [x, north])))
  // Tall grass fills the bed behind the brick wall.
  for (const [x, north] of resample(offset(lake, 7.1), 0.5, true)) if (x < -58 && north > 48 && north < 120 && creep(x * 0.4, north * 0.4) > 0.42) extra.push({ type: 8, x: x + (rnd() - 0.5) * 0.7, north: north + (rnd() - 0.5) * 0.7, base: land.height(x, north) - 0.05, height: lerp(0.6, 1.25, rnd()) })
  // Trees hide the station that the map shows on the slope east of the lake.
  for (const [type, x, north, height] of [[1, 482, 150, 13], [2, 489, 160, 15], [1, 496, 146, 13.5], [0, 505, 158, 15], [1, 491, 171, 14], [2, 512, 147, 15]]) extra.push({ type, x, north, base: land.height(x, north), height })

  // Trees in front of the castle, placed where the reference photo shows their crowns.
  for (const [type, x, north, height] of [[1, 505, 59, 11.4], [1, 488, 62.5, 11.8], [6, 498, 70, 5.4], [1, 512, 87.5, 12.6], [0, 502, 101, 13], [2, 512, 44, 16.4], [1, 508, 36, 16], [6, 489, 72.6, 4.6], [6, 487, 80.5, 5.2], [6, 492, 63, 4.4]]) extra.push({ type, x, north, base: land.height(x, north), height: height + 7 - land.height(x, north) })

  // Tall trees hide parts of two pylons east of the lake; their tops are measured in metres above the lake.
  for (const [type, x, north, top] of [[1, 452, 150.2, 21.3], [0, 446, 142.7, 23.9], [2, 524, 80.5, 23.6]]) extra.push({ type, x, north, base: land.height(x, north), height: top - land.height(x, north) })
  // A row of young trees and a hedge stand along the upper edge of the south terraces.
  for (let n = 5; n < 45; n += 2.6) extra.push({ type: 6, x: 481.5 + rnd(), north: n + rnd() * 0.8, base: land.height(481.5, n), height: lerp(3, 4.3, rnd()) })
  for (let n = 3; n < 46; n += 0.9) extra.push({ type: 7, x: 485.5 + rnd() * 1.2, north: n, base: land.height(485.5, n), height: lerp(1.7, 2.5, rnd()) })

  // Shrubs between the theatre and the lake.
  for (let n = 47; n < 104; n += 0.8) for (const x of [429.6, 430.6]) if (rnd() < 0.62) extra.push({ type: rnd() < 0.6 ? 7 : 8, x: x + (rnd() - 0.5) * 0.7, north: n + (rnd() - 0.5) * 0.7, base: 1.42, height: lerp(0.5, 1.35, rnd() ** 1.5) })

  const paved = paving(lawn, park.land), inside = (x: number, y: number, b: number[]) => x > b[0] && y > b[1] && x < b[2] && y < b[3]
  // Grass, not shrubs, grows between the trunks and the walkway on the south shore.
  const slope = offset(lake, 13)
  const forest = new Forest(land, surfaces, (x, y, low) => {
    if (low && x > 90 && x < 430 && y < 45 && within(slope, x, y)) return true
    if (inside(x, y, [424, 2, 482, 164]) || Math.hypot(x + 127, y - 85) < 13 || inside(x, y, [-125, 48, -84, 122]) || onCourt(x, y)) return true
    if (inside(x, y, [-590, -285, -483, -165]) || inside(x, y, [-556, -170, -484, -146]) || Math.hypot((x + 447) / 1.25, y + 228) < 33) return true
    // Behind the temple gate of Bali one sees sky, so nothing tall stands in that line.
    if (inside(x, y, SQUARE.box) || inside(x, y, GATE.box) || inside(x, y, [240, -75, 257, 4])) return true
    if (Math.hypot(x - TUGU.x, y - TUGU.north) < 82) return true
    if (inside(x, y, [YARD.box[0], YARD.box[1], YARD.box[2], 276])) return true
    return low && paved(x, y) > 0.25
  }, extra)
  scene.add(forest.group, buildTurf(blades, forest.sheet))
  const lamps = new LampField(picture.renderer, LAMPS)
  scene.add(lamps.heads)
  const folk = new Folk(people)
  scene.add(folk.mesh)
  return {
    land, tower, forest, cable, folk, lamps, surfaces,
    // The fountain show starts after dark.
    update(time) { L.uTime.value = time; show.visible = L.uLamps.value > 0.5; cable.update(time); folk.update(time) },
    count: { pohon: park.trees.length / 4, tanaman: forest.plants.length, rumput: blades.length, orang: people.length, bangunan: park.houses.length, kota: park.city.length / 6, foto: surfaces.photos },
  }
}
