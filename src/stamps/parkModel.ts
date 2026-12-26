import { Color, IcosahedronGeometry } from 'three'
import { boundingRectangle, grow, isInside, Model, ringArea, toPoints, type Point } from './kit'
import { LANDMARK_MODELS, MUSEUM_MODELS } from './models'
import { MUSEUM_IDS } from './museums'
import data from './park.json'

const WALLS = ['#eee5d3', '#e3d7c0', '#d9d3c6', '#efe9dd', '#d8c6a8']
const ROOFS = ['#94604a', '#7f5241', '#69503f', '#a0705a', '#746a5e', '#5f6b62', '#8a5c48']
const GREENS = ['#3d6246', '#4d7350', '#64855a', '#456a50', '#75905f']
const CABINS = ['#c23a2c', '#e3b23a', '#2c6aa6', '#efece3', '#4c7a63']

/** Corners moved outward by a few metres; good enough for the edge of the base board. */
function widen(ring: readonly Point[], reach: number): Point[] {
  return ring.map(([x, y], index) => {
    const before = ring[(index + ring.length - 1) % ring.length]
    const after = ring[(index + 1) % ring.length]
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1
    return [x + (after[1] - before[1]) / length * reach, y - (after[0] - before[0]) / length * reach]
  })
}

/** Points at an even distance along a line. */
function spaced(line: readonly Point[], step: number): Point[] {
  const found: Point[] = []
  let left = step / 2
  line.slice(0, -1).forEach(([x1, y1], index) => {
    const [x2, y2] = line[index + 1]
    const length = Math.hypot(x2 - x1, y2 - y1)
    while (left <= length) {
      found.push([x1 + (x2 - x1) * left / length, y1 + (y2 - y1) * left / length])
      left += step
    }
    left -= length
  })
  return found
}

export interface Tree { at: Point; height: number; turn: number; color: Color }

/** The whole park in metres: one solid body, the water, and the places of the trees. */
export function buildPark() {
  const land = new Model()
  const water = new Model()
  const border = toPoints(data.border)
  const lake = toPoints(data.lake)

  land.flat(border, 0, '#5f7c56', [lake])
  land.skirt(border, -26, 0, '#6d5139')
  land.skirt(border, -3, 0.02, '#526d49')
  const board = widen(border, 9)
  land.skirt(board, -44, -26, '#2b1d14')
  land.flat(board, -26, '#8a6a3c', [border])
  land.skirt([...lake].reverse(), -7, 0, '#b9a679')
  water.flat(lake, -2.4, '#ffffff')

  data.islands.map(toPoints).forEach((island) => {
    land.skirt(island, -7, 0.4, '#d5c08e')
    land.flat(island, 0.4, '#d5c08e')
    if (ringArea(island) > 60) land.flat(grow(island, 0.93), 0.9, '#7a9663')
  })
  data.ponds.map(toPoints).forEach((pond) => water.flat(pond, 0.35, '#ffffff'))

  data.paths.forEach((path) => land.ribbon(toPoints(path), 2.6, 0.32, '#d9ccb0'))
  data.roads.forEach(([width, ...road]) => land.ribbon(toPoints(road), width / 10, 0.5, '#a8a499'))

  data.houses.forEach(([height, ...flat], index) => {
    const ring = toPoints(flat)
    const rectangle = boundingRectangle(ring)
    const top = Math.min(15, height / 10) * 1.3
    const wall = WALLS[index % WALLS.length]
    const roof = ROOFS[(index * 7 + Math.round(rectangle.long)) % ROOFS.length]
    const plain = ringArea(ring) / (rectangle.long * rectangle.short) < 0.8 || rectangle.short > 36 || rectangle.long > 70 || rectangle.short < 4
    if (plain) {
      land.prism(ring, 0, top * 0.62, wall, '#b5ada0')
      return
    }
    land.prism(ring, 0, top * 0.5, wall)
    land.roof(rectangle.at, rectangle.long + 2.2, rectangle.short + 2.2, rectangle.turn, top * 0.5, top, roof)
  })

  data.rail.map(toPoints).forEach((rail) => {
    land.beam(rail, 3, 6.4, 7.8, '#ddd8cb')
    spaced(rail, 38).forEach((foot) => land.tube(foot, 0.8, 0.8, 0, 6.4, '#c9c3b4', 6))
  })
  const [rope] = data.cable.map(toPoints)
  land.beam(rope, 0.7, 29.4, 30, '#4a4f50')
  spaced(rope, 150).forEach((foot) => land.tube(foot, 1.6, 0.9, 0, 31, '#d6d2c6', 8))
  spaced(rope, 74).forEach((cabin, index) => {
    land.box(cabin, [0.4, 4, 0.4], 25, '#4a4f50')
    land.box(cabin, [4.4, 4, 3.4], 21, CABINS[index % CABINS.length])
  })

  MUSEUM_IDS.forEach((id) => MUSEUM_MODELS[id](land, data.museums[id].map(toPoints)))
  Object.entries(LANDMARK_MODELS).forEach(([key, build]) => {
    build(land, ((data.landmarks as Record<string, number[][]>)[key] ?? []).map(toPoints))
  })

  // Trees would hide the shapes the game is about, so the ones close to a landmark model are left out.
  const open: [Point, number][] = [[[-580, 38], 28], [[992, 22], 32], [[864.6, 19.7], 68], [[698, 259], 30], [[870, 257], 37], [[741, -140], 26], [[505, -292], 26], [[384, -330], 24], [[411, 318], 16], [[-748, -166], 14], [[-409, 128], 12]]
  const trees: Tree[] = []
  for (let index = 0; index < data.trees.length; index += 3) {
    const [x, y, height] = data.trees.slice(index, index + 3).map((value) => value / 10)
    if (open.some(([at, reach]) => Math.hypot(at[0] - x, at[1] - y) < reach) || isInside([x, y], lake)) continue
    trees.push({ at: [x, y], height: Math.min(15, height * 0.72), turn: index % 7, color: new Color(GREENS[(index / 3 * 5 + Math.round(x)) % GREENS.length] ?? GREENS[0]) })
  }

  const tree = new Model()
  tree.tube([0, 0], 0.07, 0.05, 0, 0.45, '#6b4a34', 5)
  tree.solid(new IcosahedronGeometry(0.34, 0), '#ffffff', [0, 0], 0.62, { scale: [1, 1.05, 1] })
  tree.solid(new IcosahedronGeometry(0.23, 0), '#e9f0dc', [0.05, 0.03], 0.86, { turn: 0.6 })

  return { land: land.build(), water: water.build(), tree: tree.build(), trees }
}
