import { BoxGeometry, CapsuleGeometry, CylinderGeometry } from 'three'
import type { MuseumId } from './museums'
import { boundingRectangle, grow, middle, Model, regular, shift, type Point } from './kit'

type Build = (model: Model, rings: Point[][]) => void

const WHITE = '#efece3'
const PLASTER = '#e6dcc9'
const STONE = '#a9a496'
const DARK = '#35332f'
const TILE = '#8f553f'
const BROWN = '#664232'
const GLASS = '#5d8b9c'
const STEEL = '#838d92'
const GOLD = '#d9a63c'
const BRICK = '#a35f48'
const BLUE = '#2c6aa6'
const RED = '#c23a2c'
const LEAF = '#5d7063'

function between(from: Point, to: Point, share: number): Point {
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]
}

function heading(from: Point, to: Point) {
  return Math.atan2(to[1] - from[1], to[0] - from[0])
}

function reach(from: Point, to: Point) {
  return Math.hypot(to[0] - from[0], to[1] - from[1])
}

function rectangle([east, north]: Point, wide: number, deep: number, cut = 0): Point[] {
  const [w, d] = [wide / 2, deep / 2]
  const corners: Point[] = cut
    ? [[-w + cut, -d], [w - cut, -d], [w, -d + cut], [w, d - cut], [w - cut, d], [-w + cut, d], [-w, d - cut], [-w, -d + cut]]
    : [[-w, -d], [w, -d], [w, d], [-w, d]]
  return shift(corners, east, north)
}

/** A round body whose edges stay sharp: every step of the profile is its own surface. */
function turned(model: Model, at: Point, profile: readonly (readonly [radius: number, y: number, color?: string])[], color: string, sides = 56) {
  profile.slice(0, -1).forEach((step, index) => {
    const next = profile[index + 1]
    model.round(at, [[step[0], step[1]], [next[0], next[1]]], next[2] ?? color, sides)
  })
}

function dome(model: Model, at: Point, radius: number, bottom: number, height: number, color: string) {
  model.round(at, Array.from({ length: 9 }, (_, index) => {
    const angle = index / 8 * Math.PI / 2
    return [Math.max(0.01, Math.cos(angle) * radius), bottom + Math.sin(angle) * height] as const
  }), color, 36)
}

/** Alternating tiles on the outside of a wall. */
function tiles(model: Model, from: Point, to: Point, bottom: number, top: number, columns: number, rows: number, color: string) {
  const length = reach(from, to)
  const out: Point = [(to[1] - from[1]) / length * 0.35, -(to[0] - from[0]) / length * 0.35]
  const high = (top - bottom) / rows
  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      if ((column + row) % 2) continue
      const a = shift([between(from, to, (column + 0.06) / columns)], ...out)[0]
      const b = shift([between(from, to, (column + 0.94) / columns)], ...out)[0]
      const y = bottom + row * high
      model.face([[a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + high * 0.92, b[1]], [a[0], y + high * 0.92, a[1]]], color)
    }
  }
}

function battlement(model: Model, from: Point, to: Point, thick: number, height: number, color: string) {
  const turn = heading(from, to)
  const length = reach(from, to)
  model.box(between(from, to, 0.5), [length, height, thick], 0, color, turn)
  const count = Math.round(length / 5.2)
  for (let index = 0; index < count; index += 1) model.box(between(from, to, (index + 0.5) / count), [2.7, 2.2, thick], height, color, turn)
}

function kris(model: Model, at: Point, bottom: number, height: number) {
  for (let step = 0; step < 9; step += 1) {
    const share = step / 9
    model.box([at[0] + Math.sin(step * 1.45) * 0.95 * (1 - share * 0.5), at[1]], [2.7 * (1 - share * 0.72), height / 9 + 0.3, 1.1], bottom + share * height, '#474c50')
  }
  model.box(at, [5, 1.5, 2.4], bottom - 0.6, GOLD)
}

/** The two halves of a split gate, straight on the side of the passage. */
function splitGate(model: Model, at: Point, gap: number, height: number, color: string) {
  for (const side of [-1, 1]) {
    for (let step = 0; step < 6; step += 1) {
      const wide = 7.5 * (1 - step / 6.6)
      model.box([at[0] + side * (gap / 2 + wide / 2), at[1]], [wide, height / 6, 4.6 - step * 0.45], step * height / 6, step % 2 ? '#c4b79f' : color)
    }
  }
}

function hipHouse(model: Model, ring: Point[], walls: number, top: number, wall: string, roof: string, overhang = 2.4) {
  const { at, long, short, turn } = boundingRectangle(ring)
  model.prism(grow(ring, 0.9), 0, walls, wall)
  model.roof(at, long + overhang, short + overhang, turn, walls, top, roof)
}

function truck(model: Model, at: Point, turn: number) {
  const forward: Point = [Math.cos(turn), Math.sin(turn)]
  const along = (distance: number): Point => [at[0] + forward[0] * distance, at[1] + forward[1] * distance]
  model.box(at, [9.5, 1.1, 3.4], 1.1, DARK, turn)
  model.box(along(-1.4), [6.4, 2.6, 3.3], 2.1, RED, turn)
  model.box(along(3.2), [2.6, 3.4, 3.2], 2.1, RED, turn)
  model.box(along(3.4), [2.3, 1.1, 3.3], 4, '#dfe7e8', turn)
  model.box(along(5), [1.8, 1.6, 2.6], 2.1, RED, turn)
  model.box(along(-1.6), [7, 0.4, 0.5], 5.1, '#e9e4d6', turn)
  model.box(along(-1.6), [7, 0.4, 0.5], 5.9, '#e9e4d6', turn)
}

/** What the player has to recognise. Outlines come from the map; heights are drawn larger so the shapes read from above. */
export const MUSEUM_MODELS: Record<MuseumId, Build> = {
  penerangan(model, [star]) {
    const at = middle(star)
    model.prism(star, 0, 11, WHITE, '#d5d9d6')
    model.prism(grow(star, 0.7), 11, 15, WHITE, '#bfc8c8')
    star.filter((tip) => reach(at, tip) > 24).forEach((tip) => {
      model.box(between(at, tip, 0.6), [reach(at, tip) * 0.7, 18, 1.7], 0, WHITE, heading(at, tip))
    })
    turned(model, at, [[11, 15], [11, 25], [12.6, 25, WHITE], [12.6, 27.2, WHITE], [0.01, 27.2, '#d5d9d6']], GLASS)
    model.tube(at, 1, 0.25, 27, 56, STEEL, 8)
    const flame: Point = [at[0], at[1] - 45]
    model.tube(flame, 5, 5, 0, 1.2, STONE)
    model.tube(flame, 1.6, 0.9, 1.2, 9, DARK, 12)
    model.ball(flame, 2.2, 10.8, GOLD, [0.8, 1.6, 0.8])
  },

  pusaka(model, [outline]) {
    const corners = outline.filter((corner) => reach(middle(outline), corner) > 15)
    const at = middle(corners)
    model.loft([corners, grow(corners, 0.9), grow(corners, 0.42)], [0, 8, 18], '#c6cac9', '#aeb4b4')
    corners.forEach((corner, index) => {
      const side = between(corner, corners[(index + 1) % corners.length], 0.5)
      const out = heading(at, side)
      const front = between(at, side, 0.98)
      model.roof(front, 13, 15, out, 0, 10.6, '#d3d6d4', 1)
      model.roof(front, 13.9, 13.6, out, 0, 9.7, RED, 1)
      model.roof(front, 14.6, 10.6, out, 0, 7.7, DARK, 1)
    })
    kris(model, at, 18, 26)
    kris(model, between(at, corners[1], 0.42), 16, 15)
    kris(model, between(at, corners[4], 0.42), 16, 15)
  },

  batik(model, [fold]) {
    model.prism(grow(fold, 0.86), 0, 9, '#4b4745')
    model.prism(fold, 9, 21, '#79584a', '#8d7061')
    model.prism(grow(fold, 0.6), 21, 22, '#8d7061', LEAF)
    const edges = fold.map((corner, index) => [corner, fold[(index + 1) % fold.length]] as const)
    edges.filter(([from, to]) => reach(from, to) > 20).forEach(([from, to]) => tiles(model, from, to, 10.6, 19.6, Math.round(reach(from, to) / 3), 4, '#e07f3b'))
  },

  keprajuritan(model, [fort, hall]) {
    const corners = [...fort.filter((corner) => reach(middle(fort), corner) > 48)]
    const at = middle(fort)
    model.prism(grow(fort, 0.98), 0, 1, STONE, '#b0634a')
    fort.forEach((corner, index) => battlement(model, corner, fort[(index + 1) % fort.length], 5, 13, STONE))
    const gate: Point = between(fort[2], fort[3], 0.5)
    for (const tower of [...corners, gate]) {
      model.prism(regular(tower, 11, 5, heading(at, tower)), 0, 18, '#b5b0a2', '#8d887b')
      regular(tower, 9.4, 10).forEach((merlon) => model.box(merlon, [2.6, 2.4, 2.6], 18, '#b5b0a2', heading(tower, merlon)))
    }
    model.box([gate[0], gate[1] + 9], [7, 9, 6], 0, DARK)
    model.prism(hall, 0, 15, '#c3bdae', '#8d887b')
    model.prism(grow(hall, 0.7), 15, 18, '#c3bdae', '#a09a8c')
  },

  transportasi(model, [blocks, octagon]) {
    const at = middle(blocks)
    for (const [east, north, wide, deep] of [[42.5, 18.5, 35, 35], [-18, 19.5, 34, 31], [-48, -13, 34, 34], [12.5, -14.5, 35, 31]]) {
      const block: Point = [at[0] + east, at[1] + north]
      model.prism(rectangle(block, wide, deep, 5), 0, 7, '#a9bcc2')
      model.loft([rectangle(block, wide + 3, deep + 3, 6), rectangle(block, wide + 3, deep + 3, 6), rectangle(block, wide * 0.6, deep * 0.6, 4)], [7, 9, 13.5], WHITE)
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const foot: Point = [block[0] + u * wide * 0.36, block[1] + v * deep * 0.36]
        model.tube(foot, 0.9, 0.9, 8, 27, BLUE, 8)
        model.box(between(block, foot, 0.5), [wide * 0.36, 1, 1], 22, BLUE, u ? 0 : Math.PI / 2)
      }
    }
    model.prism(octagon, 0, 8, '#a9bcc2')
    model.loft([grow(octagon, 1.08), grow(octagon, 1.08), grow(octagon, 0.4)], [8, 9.6, 16], WHITE)

    const plane: Point = [at[0] + 88, at[1] - 18]
    model.solid(new CapsuleGeometry(2.6, 34, 6, 14), WHITE, plane, 6, { tilt: Math.PI / 2 })
    model.box(plane, [35, 0.7, 5.3], 5.5, BLUE)
    model.box([plane[0] - 2, plane[1]], [7, 0.7, 34], 4.4, '#c9cfd1')
    model.box([plane[0] - 17, plane[1]], [5, 9, 0.8], 7, BLUE)
    model.box([plane[0] - 18, plane[1]], [4, 0.7, 12], 15.4, BLUE)

    const engine: Point = [at[0] - 30, at[1] - 56]
    model.box(engine, [44, 0.6, 5.4], 0.4, '#8b8477')
    model.solid(new CylinderGeometry(2.3, 2.3, 15, 16), '#26332d', [engine[0] + 4, engine[1]], 4.6, { tilt: Math.PI / 2 })
    model.box([engine[0] + 3, engine[1]], [19, 1.4, 4], 1.4, RED)
    model.box([engine[0] - 6, engine[1]], [5, 6.4, 4.8], 2.6, '#26332d')
    model.tube([engine[0] + 9.6, engine[1]], 0.8, 1.2, 6.4, 10, DARK, 10)
    model.box([engine[0] - 14, engine[1]], [9, 5, 4.6], 1.6, '#26332d')
  },

  prangko(model, [west, east, hall]) {
    for (const wing of [west, east]) hipHouse(model, wing, 7, 16, PLASTER, LEAF, 4)
    const at = middle(hall)
    const heart: Point = [at[0], at[1] - 17]
    const porch: Point = [at[0], at[1] + 17]
    model.prism(hall, 0, 1.4, STONE)
    model.prism(rectangle(heart, 40, 40), 1.4, 8, PLASTER)
    model.loft([rectangle(heart, 58, 58), rectangle(heart, 34, 34)], [8, 15], LEAF)
    model.loft([rectangle(heart, 31, 31), rectangle(heart, 31, 31), rectangle(heart, 7, 7)], [15, 16, 29], LEAF)
    model.roof(porch, 24, 22, Math.PI / 2, 7, 14, LEAF, 0.4)
    for (const post of rectangle(porch, 16, 15)) model.tube(post, 0.8, 0.8, 1.4, 7, WHITE, 8)
    const globe: Point = [at[0], at[1] + 38]
    model.tube(globe, 5.4, 3.6, 0, 4, '#9b6a52', 8)
    model.ball(globe, 6, 9.6, '#2f77b4')
    model.ball([globe[0] + 1.6, globe[1] - 1.4], 5.3, 9.9, '#6f9a56', [0.9, 0.8, 0.85])
    model.box([globe[0], globe[1]], [2, 1.4, 5], 16, WHITE)
    model.box([globe[0], globe[1]], [9, 0.6, 2.2], 16.8, WHITE, 0.2)
    splitGate(model, [at[0], at[1] + 51], 8, 17, BRICK)
  },

  iptek(model) {
    const at: Point = [864.6, 19.7]
    turned(model, at, [[57, 0], [57, 3], [57.2, 3], [57.2, 7, GLASS], [57, 7], [57, 9.5], [61, 9.5], [61, 11.5], [43, 17, '#c9d2d4'], [43, 22], [43.2, 22], [30, 26.5, '#c9d2d4'], [13, 31, '#c9d2d4'], [10, 40], [12, 40.5], [8, 43, '#c9d2d4'], [6.4, 49], [7.6, 49.4], [2.4, 53, '#c9d2d4'], [0.3, 72, STEEL]], WHITE, 72)
    for (const [angle, color] of [[0, '#d9a63c'], [0.26, RED], [-0.26, BLUE], [2.2, RED], [-2.2, RED]] as const) {
      const [door] = regular(at, 60, 1, angle)
      model.box(door, [13, 8, 13], 0, color, angle)
      model.box(door, [15, 1.4, 16], 8, WHITE, angle)
    }
    for (let index = 0; index < 36; index += 1) {
      const angle = index / 36 * Math.PI * 2
      const [rib] = regular(at, 52, 1, angle)
      model.solid(new BoxGeometry(18.6, 0.7, 0.8), '#aeb9bc', rib, 14.7, { turn: angle, tilt: -0.297 })
    }
  },

  hakka(model) {
    const at: Point = [986.2, -334.7]
    const earth = '#d8ae58'
    const tile = '#6b655d'
    turned(model, at, [[24, 0], [24, 3, '#a39a88'], [24, 14], [27, 13.4, tile], [19.6, 19.8, tile], [19.6, 19.9, tile], [13.4, 13.8, tile], [14.4, 14.2, tile], [14.4, 0.6], [0.01, 0.6, '#c8bda6']], earth)
    turned(model, at, [[6.4, 0.6], [6.4, 6], [8.6, 5.6, tile], [0.01, 10.6, tile]], WHITE, 32)
    for (let index = 0; index < 26; index += 1) {
      const angle = index / 26 * Math.PI * 2
      const [window] = regular(at, 24, 1, angle)
      for (const y of [5.4, 9.6]) model.box(window, [0.7, 2, 1.7], y, DARK, angle)
    }
    model.box([at[0] - 24, at[1]], [2.6, 7, 6], 0, STONE)
    model.box([at[0] - 24.6, at[1]], [2.6, 5, 3.4], 0, DARK)
  },

  listrik(model, [outline]) {
    const core: Point = [1099, -111]
    const south: Point = [1122, -151]
    model.prism(outline, 0, 8, WHITE, '#b9bfbf')
    model.skirt(grow(outline, 1.004), 3, 4.6, BLUE)
    turned(model, core, [[21.6, 0], [21.6, 5, BLUE], [21.6, 9], [21.6, 11, GOLD], [21.6, 14], [19, 14]], WHITE)
    dome(model, core, 19, 14, 19, RED)
    turned(model, south, [[15.4, 0], [15.4, 5, BLUE], [15.4, 8], [15.4, 9.4, GOLD], [13, 9.4]], WHITE)
    dome(model, south, 13, 9.4, 13, RED)
    for (const [at, radius, bottom] of [[core, 19, 14], [south, 13, 9.4]] as const) {
      for (let index = 0; index < 8; index += 1) {
        const angle = index / 8 * Math.PI * 2
        for (let step = 0; step < 6; step += 1) {
          const lift = (step + 0.5) / 6 * Math.PI / 2
          const [rib] = regular(at, Math.cos(lift) * radius * 1.005, 1, angle)
          model.solid(new BoxGeometry(0.5, radius * 0.27, 0.5), '#e9c9b8', rib, bottom + Math.sin(lift) * radius * 1.005, { turn: angle, tilt: lift })
        }
      }
    }
  },

  istiqlal(model, [outline]) {
    const at = middle(outline)
    const sand = '#cdb592'
    model.prism(outline, 0, 11, sand, '#a69a86')
    model.prism(rectangle([at[0] + 3, at[1] - 46], 40, 50, 4), 11, 20, '#d8c3a4', '#b3a58d')
    model.prism(rectangle([at[0] + 3, at[1] - 46], 29, 38, 4), 20, 28, '#d8c3a4', '#b3a58d')
    model.prism(rectangle([at[0] - 2, at[1] - 4], 26, 22, 3), 11, 18, sand, '#b3a58d')
    model.roof([at[0] - 8, at[1] + 24], 26, 16, Math.PI / 2, 11, 18, LEAF)
    model.roof([at[0] + 4, at[1] + 56], 26, 18, 1.2, 11, 18, LEAF)
    const front: Point = [at[0] + 53, at[1] - 52]
    model.box([front[0], front[1] - 8], [4.5, 34, 5.5], 0, '#d8c3a4')
    model.box([front[0], front[1] + 8], [4.5, 30, 5.5], 0, '#d8c3a4')
    model.roof(front, 15, 14, 0, 8, 17, '#2d3f58', 1)
  },

  indonesia(model, [cross]) {
    const at = middle(cross)
    model.prism(grow(cross, 1.12), 0, 3, '#8f8778')
    model.prism(grow(cross, 0.92), 3, 11, BRICK)
    model.roof(at, 68, 48, 0, 11, 18, BROWN, 0.55)
    model.prism(rectangle(at, 38, 22), 16, 22, '#c98d4f')
    model.roof(at, 48, 31, 0, 22, 29, BROWN, 0.5)
    model.prism(rectangle(at, 22, 12), 27, 33, '#c98d4f')
    model.roof(at, 31, 20, 0, 33, 42, BROWN, 0.35)
    model.tube(at, 0.9, 0.2, 41, 47, GOLD, 8)
    for (const [east, north] of [[-36, -26], [36, -26], [-36, 26], [36, 26]]) {
      const tower: Point = [at[0] + east, at[1] + north]
      model.box(tower, [7, 13, 7], 0, BRICK)
      model.roof(tower, 11, 11, 0, 13, 20, BROWN, 0)
    }
    splitGate(model, [at[0], at[1] - 38], 7, 16, BRICK)
  },

  damkar(model, [house]) {
    const { at, long, short, turn } = boundingRectangle(house)
    model.box(at, [long, 12, short], 0, '#3b7fc0', turn)
    model.box(at, [long + 0.6, 1.6, short + 0.6], 5.4, RED, turn)
    model.box(at, [long + 1.4, 1.2, short + 1.4], 12, RED, turn)
    model.box(at, [long - 1, 0.6, short - 1], 13.2, '#d9d4c8', turn)
    for (let index = 0; index < 5; index += 1) {
      const bay = -long / 2 + (index + 0.5) * long / 5
      model.box([at[0] + bay, at[1] - short / 2 - 0.2], [4.6, 3.2, 0.5], 1, '#dfe7e8')
      model.box([at[0] + bay, at[1] - short / 2 - 0.2], [4.6, 2.4, 0.5], 8, '#dfe7e8')
    }
    truck(model, [at[0] - 9, at[1] - 16], -0.5)
    truck(model, [at[0] + 7, at[1] - 16], -0.5)
    model.tube([at[0] + long / 2 + 5, at[1]], 2, 1.6, 0, 22, RED, 10)
    model.box([at[0] + long / 2 + 5, at[1]], [6, 3, 6], 22, WHITE)
  },
}

/** Well-known places without a stamp. They make the park recognisable and are fair wrong answers. */
export const LANDMARK_MODELS: Record<string, Build> = {
  keong(model, [outline]) {
    const [east, north] = middle(outline)
    model.prism(outline, 0, 5, PLASTER, '#c7b893')
    for (let step = 0; step <= 30; step += 1) {
      const share = step / 30
      const angle = 0.5 - share * Math.PI * 3.1
      const away = 21 * (1 - share)
      const radius = 16.5 * (1 - share) ** 0.85 + 2
      model.ball([east - 3 + Math.cos(angle) * away, north + Math.sin(angle) * away * 0.72], radius, 5 + 23 * share ** 0.9, GOLD)
    }
  },
  istana(model, [outline]) {
    const { at, long, short, turn } = boundingRectangle(outline)
    model.prism(outline, 0, 12, '#e9ddc6', '#b9ab92')
    for (const [u, v, height] of [[0.42, 0.36, 26], [0.42, -0.36, 26], [-0.42, 0.36, 22], [-0.42, -0.36, 22], [0.08, 0, 38], [-0.18, 0.2, 30]]) {
      const tower: Point = [at[0] + Math.cos(turn) * long * u - Math.sin(turn) * short * v, at[1] + Math.sin(turn) * long * u + Math.cos(turn) * short * v]
      model.tube(tower, 4.4, 4, 0, height, WHITE, 14)
      model.tube(tower, 5.4, 0.1, height, height + 15, '#3f74b3', 14)
    }
  },
  sasono(model, [outline]) {
    const { at, long, short, turn } = boundingRectangle(outline)
    model.prism(outline, 0, 2, STONE)
    model.roof(at, long + 4, short + 4, turn, 9, 17, TILE, 0.5)
    model.roof(at, long * 0.55, short * 0.5, turn, 15, 31, TILE, 0.45)
    model.prism(grow(outline, 0.8), 2, 9, PLASTER)
  },
  teater(model, [outline]) {
    const { at, long, short, turn } = boundingRectangle(outline)
    model.prism(outline, 0, 14, '#d6c6a8', '#9c9180')
    for (const share of [-0.28, 0, 0.28]) {
      model.roof([at[0] + Math.cos(turn) * long * share, at[1] + Math.sin(turn) * long * share], short * 0.9, long * 0.24, turn + Math.PI / 2, 14, 26, BROWN, 0.8, 2)
    }
  },
  masjid(model, [outline]) {
    const { at, long, short, turn } = boundingRectangle(outline)
    model.prism(grow(outline, 0.86), 0, 7, WHITE)
    model.roof(at, long + 2, short + 2, turn, 7, 13, '#4c7a63', 0.2)
    model.roof(at, long * 0.55, short * 0.55, turn, 12, 22, '#4c7a63', 0)
    dome(model, at, 2.4, 21, 3, GOLD)
  },
  menara(model, [outline]) {
    const at = middle(outline)
    model.prism(outline, 0, 3, STONE)
    turned(model, at, [[3.4, 3], [2.6, 44], [8, 46], [8, 51, GLASS], [8.8, 51], [8.8, 52.5], [1, 57], [0.2, 70, STEEL]], WHITE, 20)
  },
  tugu(model) {
    const at: Point = [-580, 38]
    turned(model, at, [[24, 0], [24, 1.6], [15, 1.6], [15, 3.4], [5, 3.4], [2.6, 7], [1.7, 40]], WHITE, 28)
    model.ball(at, 3.4, 43, GOLD, [0.9, 1.5, 0.9])
    model.ball([at[0] + 0.5, at[1]], 1.8, 48, GOLD, [0.7, 1.9, 0.7])
  },
  borobudur(model) {
    const at: Point = [-315, -47]
    ;[22, 18, 14].forEach((size, step) => model.prism(rectangle(at, size, size, 2), step * 2.4, step * 2.4 + 2.4, '#8b887d'))
    turned(model, at, [[5.4, 7.2], [5.4, 9.4], [3.4, 9.4], [3.2, 13], [0.6, 14], [0.2, 18]], '#9c988b', 24)
  },
  nonblok(model) {
    const at: Point = [992, 22]
    model.tube(at, 30, 30, 0, 0.9, '#c9bfa9', 48)
    regular(at, 20, 10).forEach((foot) => model.tube(foot, 2, 0.4, 0.9, 13, WHITE, 4))
    turned(model, at, [[9, 0.9], [9, 2.4], [2.4, 2.4], [1, 30]], WHITE, 20)
  },
  burung(model) {
    for (const [at, radius] of [[[698, 259], 27], [[870, 257], 34]] as const) dome(model, at, radius, 0, radius * 0.62, '#a5bfae')
  },
  kapal(model) {
    for (const [at, sail] of [[[269, -194], '#f2ead9'], [[240, -238], '#c9854b']] as const) {
      model.loft([rectangle(at, 14, 3, 1), rectangle(at, 22, 6, 2.4)], [-2, 3], '#6b4630', '#9a7350')
      for (const mast of [-4, 4]) {
        model.tube([at[0] + mast, at[1]], 0.4, 0.3, 3, 19, '#5a4636', 6)
        model.face([[at[0] + mast, 4, at[1]], [at[0] + mast + 7, 4, at[1]], [at[0] + mast, 18, at[1]]], sail)
        model.face([[at[0] + mast, 18, at[1]], [at[0] + mast + 7, 4, at[1]], [at[0] + mast, 4, at[1]]], sail)
      }
    }
  },
}
