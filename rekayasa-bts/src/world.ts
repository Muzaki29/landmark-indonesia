import * as THREE from 'three'
import { LampMap, buildGround, type CityData } from '../../film/src/engine/city'
import { lightPoints } from '../../film/src/engine/scatter'
import { U } from '../../film/src/engine/shared'
import { buildAreas } from './areas'
import { buildBlocks, buildHouses, type Houses } from './city'
import { loadPack, type Pack } from './data'
import { buildRoads, readMajor, readMinor, type Road } from './roads'
import { BOWL } from './bowl'
import { buildArena, buildMadya, buildStadium, type Stadium } from './stadium'
import { buildTrees } from './trees'
import type { Viewer } from './viewer'

const warm = new THREE.Color(1, 0.72, 0.42), cool = new THREE.Color(1, 0.88, 0.7)

/** Street lamps: light on the ground, and a point of light for each lamp. */
function lamps(viewer: Viewer, pack: Pack) {
  const pos = pack.shorts('lampPos'), info = pack.bytes('lampInfo'), unit = pack.info.unit, spots: { x: number; z: number; r: number; c: THREE.Color }[] = [], dots: number[] = [], tints: number[] = []
  for (let i = 0; i < pos.length / 2; i++) {
    const x = pos[i * 2] * unit, z = pos[i * 2 + 1] * unit, y = info[i * 4] / 10, dx = (info[i * 4 + 1] - 128) / 100, dz = (info[i * 4 + 2] - 128) / 100, cls = info[i * 4 + 3], big = cls <= 2, arm = big ? 2.2 : 0.8, tone = big ? cool : warm
    dots.push(x + dx * arm, y + (big ? 9 : 5.4), z + dz * arm)
    tints.push(tone.r, tone.g, tone.b)
    if (y < 3) spots.push({ x: x + dx * arm, z: z + dz * arm, r: big ? 24 : cls === 3 ? 18 : 13, c: tone.clone().multiplyScalar(big ? 1.25 : cls === 3 ? 1.5 : 1.25) })
  }
  // The show spills over the forecourt.
  for (let a = 0; a < 36; a++) {
    const t = a / 36 * Math.PI * 2
    spots.push({ x: BOWL.x + Math.cos(t) * 152, z: BOWL.z + Math.sin(t) * 178, r: 60, c: new THREE.Color(0.6, 0.28, 1).multiplyScalar(0.8) })
  }
  const map = new LampMap(viewer.renderer, 3300, spots)
  map.update(100, 0, 1000)
  return lightPoints(dots, tints, U.uLamp, 26)
}

/** Beyond the mapped streets the plain gets a grain of roofs, trees and lights, so the horizon is not an empty floor. */
function farGround(m: THREE.Material) {
  const before = m.onBeforeCompile
  m.customProgramCacheKey = () => 'tanah-jauh'
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer)
    const mark = 'diffuseColor.rgb = c * (.82 + .3 * n3);'
    if (!shader.fragmentShader.includes(mark)) throw new Error('buildGround changed: the far city no longer fits')
    shader.fragmentShader = shader.fragmentShader.replace(mark, `
      vec2 mid = vWp.xz - vec2(2147., -1282.); float beyond = smoothstep(5250., 5600., max(abs(mid.x), abs(mid.y)));
      vec2 lot = vWp.xz / vec2(17., 13.); float px = max(fwidth(lot.x), fwidth(lot.y)), see = 1. - smoothstep(.5, 3., px); float h = hash1(floor(lot));
      vec3 roof = h < .5 ? vec3(.30,.16,.10) : h < .72 ? vec3(.33,.31,.29) : h < .86 ? vec3(.20,.13,.09) : vec3(.07,.12,.035);
      c = mix(c, mix(vec3(.235,.185,.135), roof, see) * (.75 + .5 * n), beyond * .85);
      ${mark}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec2 q = vWp.xz / 34.; vec2 mid = vWp.xz - vec2(2147., -1282.); float beyond = smoothstep(5250., 5600., max(abs(mid.x), abs(mid.y)));
        float d = length(fract(q) - .5), px = fwidth(q.x) + fwidth(q.y); float dot_ = mix(.055, smoothstep(.16, .02, d), 1. - smoothstep(.2, 1.2, px));
        totalEmissiveRadiance += vec3(1., .72, .42) * dot_ * step(.35, hash1(floor(q))) * beyond * uLamp * .32; }`)
  }
}

export interface World { pack: Pack; roads: Road[]; stadium: Stadium; houses: Houses[]; /** all that cannot be seen from inside the stadium */ around: THREE.Group }

const inEllipse = (x: number, z: number, k: number) => ((x - BOWL.x) / (BOWL.ax * k)) ** 2 + ((z - BOWL.z) / (BOWL.az * k)) ** 2 < 1

/** Load the mapped city and put it into the viewer. */
export async function buildWorld(viewer: Viewer, base: string): Promise<World> {
  const [pack, map] = await Promise.all([loadPack(`${base}/kota.bin`), new THREE.TextureLoader().loadAsync(`${base}/tanah.webp`)])
  const [x0, z0, x1, z1] = pack.info.bounds
  U.uDense.value = map
  U.uDenseBox.value.set(x0, z0, x1 - x0, z1 - z0)
  const land = buildGround({ bounds: [x0, -z1, x1, -z0] } as CityData, map)
  farGround(land.material as THREE.Material)
  land.renderOrder = -9
  ;(land.material as THREE.Material).depthWrite = false
  const major = readMajor(pack), blocks = buildBlocks(pack)
  const stadium = buildStadium(), houses = buildHouses(pack), arena = pack.info.modelled['way/29203124'], podium = pack.info.modelled['way/754516403']
  const around = new THREE.Group()
  around.add(buildAreas(pack), buildRoads(pack, major, true), houses.group, blocks.group, buildMadya(), buildArena(arena, podium),
    buildTrees(viewer.renderer, pack, (x, z) => inEllipse(x, z, 1.16) || (x > -426 && x < -254 && z > -276 && z < -38), viewer.tier.name === 'tinggi' ? 1 : 0.6), lamps(viewer, pack),
    lightPoints(blocks.beacons.flatMap((b) => [b.x, b.y, b.z]), blocks.beacons.flatMap(() => [1.6, 0.08, 0.05]), U.uLamp, 40))
  viewer.scene.add(land, stadium.group, around)
  return { pack, roads: major, stadium, houses: [houses], around }
}

/** A point of light every few dozen metres along streets outside the detailed square, which has its own mapped lamps. */
function streetLights(roads: Road[], [x0, z0, x1, z1]: [number, number, number, number]) {
  const pos: number[] = [], tint: number[] = []
  for (const r of roads) {
    const big = r.cls <= 2, step = big ? 38 : r.cls === 3 ? 34 : 52, tone = big ? cool : warm
    let due = step / 2
    for (let i = 1; i < r.x.length; i++) {
      const dx = r.x[i] - r.x[i - 1], dz = r.z[i] - r.z[i - 1], l = Math.hypot(dx, dz)
      for (; due < l; due += step) {
        const x = r.x[i - 1] + dx * due / l, z = r.z[i - 1] + dz * due / l
        if (x < x0 || x > x1 || z < z0 || z > z1) { pos.push(x + dz / l * r.width / 2, big ? 9 : 5.4, z - dx / l * r.width / 2); tint.push(tone.r, tone.g, tone.b) }
      }
      due -= l
    }
  }
  return lightPoints(pos, tint, U.uLamp, 26)
}

/** Streets and simple houses around the detailed square, loaded after the first picture is up. */
export async function buildOutside(viewer: Viewer, base: string, world: World) {
  const pack = await loadPack(`${base}/luar.bin`), major = readMajor(pack), houses = buildHouses(pack)
  world.around.add(buildRoads(pack, major, false), houses.group, streetLights([...major, ...readMinor(pack)], world.pack.info.bounds))
  world.houses.push(houses)
  viewer.refreshShadows()
}
