import * as THREE from 'three'
import { LampMap, buildCity, buildGround, buildOutskirts, buildRoofClutter, type CityData } from '../engine/city'
import type { Pipeline } from '../engine/pipeline'
import { ROAD, buildRoads, pavedArea, type RoadParts } from '../engine/roads'
import { Trees, buildLamps, buildWires, lampSpots } from '../engine/scatter'
import { buildMall, type Mall } from './building'
import { buildBridge, buildFurniture, buildStation } from './street'

export interface World {
  data: CityData
  roads: RoadParts
  mall: Mall
  trees: Trees
  lamps: LampMap
  /** things that came after the mall was built */
  later: THREE.Object3D[]
}

const inside = (x: number, z: number, ring: [number, number][]) => {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j]
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit
  }
  return hit
}

/** Load the mapped city and put every piece of it into the pipeline's scene. */
export async function buildWorld(pipe: Pipeline, base: string): Promise<World> {
  const [data, ground] = await Promise.all([
    fetch(`${base}/city.json`).then((r) => { if (!r.ok) throw new Error(`city.json: ${r.status}`); return r.json() as Promise<CityData> }),
    new THREE.TextureLoader().loadAsync(`${base}/ground.png`),
  ])
  const near = (r: number) => (x: number, z: number) => Math.hypot(x, z) < r
  const mall = buildMall(data)
  const plot = mall.outline.map(([x, z]) => new THREE.Vector2(x, z))
  const wider = (by: number) => plot.map((p) => { const l = p.length(); return [p.x * (l + by) / l, p.y * (l + by) / l] as [number, number] })
  const grown = wider(7)

  const land = buildGround(data, ground), roads = buildRoads(data, near(620))
  // No tall trees on the narrow median of Jalan Raya Bogor or against the footbridge, as in the photos.
  const median = (x: number, z: number) => z > 150 && z < 450 && Math.abs(x - THREE.MathUtils.mapLinear(z, 171, 403, 18, 35.5)) < 8
  const bridge = (x: number, z: number) => Math.hypot(x - 74, z - 44) < 25
  const trees = new Trees(data, (x, z) => inside(x, z, grown) || median(x, z) || bridge(x, z))
  const wall = { a: new THREE.Vector3(43.49, 0, 37.36), b: new THREE.Vector3(77.69, 0, -5) }
  // Paving reaches under the roads, which are drawn above it.
  const forecourt = pavedArea(wider(17)), island = pavedArea([[8, 165], [31, 165], [34, 302], [44, 430], [30, 430], [18, 302]], ROAD.Sidewalk), later = [buildBridge(wall), buildStation(data.modelled['way/1225734000'])]
  pipe.scene.add(land, forecourt, island, roads.surface, roads.structures, buildCity(data), buildOutskirts(data), buildRoofClutter(data, near(900)),
    trees.group, buildLamps(data, near(800)), buildWires(data, near(420)), mall.group, ...later, buildFurniture())
  pipe.notMirrored.push(land, forecourt, island, roads.surface)

  const spots = lampSpots(data)
  // Light spilling from the mall onto the pavement around it.
  for (const [x, z] of mall.outline) {
    const l = Math.hypot(x, z)
    spots.push({ x: x * (l + 6) / l, z: z * (l + 6) / l, r: 26, c: new THREE.Color(1, 0.8, 0.55).multiplyScalar(3.4) })
  }
  spots.push({ x: -30, z: 86, r: 34, c: new THREE.Color(0.5, 1, 0.65).multiplyScalar(2.6) }, { x: 42, z: 62, r: 30, c: new THREE.Color(1, 0.55, 0.4).multiplyScalar(3.6) })
  const lamps = new LampMap(pipe.renderer, 2400, spots)
  return { data, roads, mall, trees, lamps, later }
}
