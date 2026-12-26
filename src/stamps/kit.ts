import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, LatheGeometry, Matrix3, Matrix4, Quaternion, ShapeUtils, SphereGeometry, Vector2, Vector3 } from 'three'

/** A place in the park in metres: east and north of the map origin. */
export type Point = readonly [east: number, north: number]

/** A repeatable random number source, so everything looks the same on every visit. */
export function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** The map file keeps lengths as whole decimetres in one flat list. */
export function toPoints(flat: readonly number[]): Point[] {
  const points: Point[] = []
  for (let index = 0; index < flat.length; index += 2) points.push([flat[index] / 10, flat[index + 1] / 10])
  return points
}

export function middle(ring: readonly Point[]): Point {
  const [east, north] = ring.reduce(([x, y], point) => [x + point[0], y + point[1]], [0, 0])
  return [east / ring.length, north / ring.length]
}

export function grow(ring: readonly Point[], factor: number, about = middle(ring)): Point[] {
  return ring.map(([x, y]) => [about[0] + (x - about[0]) * factor, about[1] + (y - about[1]) * factor])
}

export function shift(points: readonly Point[], east: number, north: number): Point[] {
  return points.map(([x, y]) => [x + east, y + north])
}

export function regular(at: Point, radius: number, corners: number, turn = 0): Point[] {
  return Array.from({ length: corners }, (_, index) => {
    const angle = turn + index / corners * Math.PI * 2
    return [at[0] + Math.cos(angle) * radius, at[1] + Math.sin(angle) * radius] as const
  })
}

export function isInside([x, y]: Point, ring: readonly Point[]) {
  let hit = false
  ring.forEach(([x1, y1], index) => {
    const [x2, y2] = ring[(index + 1) % ring.length]
    if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) hit = !hit
  })
  return hit
}

/** The smallest rectangle around a ring: centre, long side, short side and the direction of the long side. */
export function boundingRectangle(ring: readonly Point[]) {
  let best = { at: middle(ring), long: 0, short: 0, turn: 0, area: Infinity }
  ring.forEach(([x1, y1], index) => {
    const [x2, y2] = ring[(index + 1) % ring.length]
    const angle = Math.atan2(y2 - y1, x2 - x1)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const along = ring.map(([x, y]) => x * cos + y * sin)
    const across = ring.map(([x, y]) => y * cos - x * sin)
    const [a, b, c, d] = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)]
    if ((b - a) * (d - c) >= best.area) return
    const u = (a + b) / 2
    const v = (c + d) / 2
    const wide = b - a >= d - c
    best = { at: [u * cos - v * sin, u * sin + v * cos], long: Math.max(b - a, d - c), short: Math.min(b - a, d - c), turn: wide ? angle : angle + Math.PI / 2, area: (b - a) * (d - c) }
  })
  return best
}

export function ringArea(ring: readonly Point[]) {
  return Math.abs(ring.reduce((sum, [x1, y1], index) => {
    const [x2, y2] = ring[(index + 1) % ring.length]
    return sum + x1 * y2 - x2 * y1
  }, 0)) / 2
}

interface Placing { turn?: number; tilt?: number; scale?: readonly [number, number, number] }

/**
 * Collects coloured triangles and hands them over as one geometry, so that a whole park is one draw call.
 * Everything is given in metres east, up and north. North is −z in the scene.
 */
export class Model {
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly tint = new Color()

  private corner(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    this.positions.push(x, y, z)
    this.normals.push(nx, ny, nz)
    this.colors.push(this.tint.r, this.tint.g, this.tint.b)
  }

  /** Corners as [east, up, north], counter-clockwise when seen from outside. */
  face(corners: readonly (readonly [number, number, number])[], color: string) {
    this.tint.set(color)
    const [a, b, c] = corners.map(([x, y, north]) => new Vector3(x, y, -north))
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    for (let index = 1; index < corners.length - 1; index += 1) {
      for (const [x, y, north] of [corners[0], corners[index], corners[index + 1]]) this.corner(x, y, -north, normal.x, normal.y, normal.z)
    }
  }

  flat(ring: readonly Point[], y: number, color: string, holes: readonly (readonly Point[])[] = []) {
    this.tint.set(color)
    const contour = ring.map(([x, north]) => new Vector2(x, north))
    const cuts = holes.map((hole) => hole.map(([x, north]) => new Vector2(x, north)))
    const all = [...contour, ...cuts.flat()]
    for (const triangle of ShapeUtils.triangulateShape(contour, cuts)) {
      const [a, b, c] = triangle.map((index) => all[index])
      const order = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0 ? [a, b, c] : [a, c, b]
      for (const point of order) this.corner(point.x, y, -point.y, 0, 1, 0)
    }
  }

  /** Upright faces along a line; the outside is on the right-hand side of its direction. */
  skirt(line: readonly Point[], bottom: number, top: number, color: string, closed = true) {
    line.forEach(([x1, y1], index) => {
      if (!closed && index === line.length - 1) return
      const [x2, y2] = line[(index + 1) % line.length]
      this.face([[x1, bottom, y1], [x2, bottom, y2], [x2, top, y2], [x1, top, y1]], color)
    })
  }

  prism(ring: readonly Point[], bottom: number, top: number, side: string, roof = side) {
    this.skirt(ring, bottom, top, side)
    this.flat(ring, top, roof)
  }

  /** Joins rings with the same number of corners, from the ground up. */
  loft(rings: readonly (readonly Point[])[], heights: readonly number[], color: string, roof = color) {
    rings.slice(0, -1).forEach((ring, level) => {
      const above = rings[level + 1]
      ring.forEach(([x1, y1], index) => {
        const next = (index + 1) % ring.length
        this.face([[x1, heights[level], y1], [ring[next][0], heights[level], ring[next][1]], [above[next][0], heights[level + 1], above[next][1]], [above[index][0], heights[level + 1], above[index][1]]], color)
      })
    })
    this.flat(rings[rings.length - 1], heights[heights.length - 1], roof)
  }

  solid(geometry: BufferGeometry, color: string, at: Point, y: number, { turn = 0, tilt = 0, scale = [1, 1, 1] }: Placing = {}) {
    this.tint.set(color)
    const matrix = new Matrix4().compose(new Vector3(at[0], y, -at[1]), new Quaternion().setFromEuler(new Euler(0, turn, tilt)), new Vector3(...scale))
    const turned = new Matrix3().getNormalMatrix(matrix)
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const index = geometry.getIndex()
    const point = new Vector3()
    const facing = new Vector3()
    for (let step = 0; step < (index ? index.count : position.count); step += 1) {
      const vertex = index ? index.getX(step) : step
      point.fromBufferAttribute(position, vertex).applyMatrix4(matrix)
      facing.fromBufferAttribute(normal, vertex).applyMatrix3(turned).normalize()
      this.corner(point.x, point.y, point.z, facing.x, facing.y, facing.z)
    }
    geometry.dispose()
  }

  box(at: Point, size: readonly [east: number, up: number, north: number], bottom: number, color: string, turn = 0) {
    this.solid(new BoxGeometry(size[0], size[1], size[2]), color, at, bottom + size[1] / 2, { turn })
  }

  tube(at: Point, below: number, above: number, bottom: number, top: number, color: string, sides = 28) {
    this.solid(new CylinderGeometry(above, below, top - bottom, sides), color, at, (bottom + top) / 2)
  }

  ball(at: Point, radius: number, y: number, color: string, scale: readonly [number, number, number] = [1, 1, 1]) {
    this.solid(new SphereGeometry(radius, 18, 12), color, at, y, { scale })
  }

  /** Turns a profile of [radius, height] around the upright axis. */
  round(at: Point, profile: readonly (readonly [number, number])[], color: string, sides = 48) {
    this.solid(new LatheGeometry(profile.map(([radius, y]) => new Vector2(radius, y)), sides), color, at, 0)
  }

  /** A roof with four slopes. `ridge` is the length of the top edge as a share of the long side. */
  roof(at: Point, long: number, short: number, turn: number, bottom: number, top: number, color: string, ridge = Math.max(0, (long - short * 0.9) / long), flare = 0) {
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    const place = (u: number, v: number, y: number): [number, number, number] => [at[0] + u * cos - v * sin, y, at[1] + u * sin + v * cos]
    const half = long * ridge / 2
    const [a, b, c, d] = [place(-long / 2, -short / 2, bottom), place(long / 2, -short / 2, bottom), place(long / 2, short / 2, bottom), place(-long / 2, short / 2, bottom)]
    const [left, right] = [place(-half - flare, 0, top + flare * 0.7), place(half + flare, 0, top + flare * 0.7)]
    this.face([a, b, right, left], color)
    this.face([c, d, left, right], color)
    this.face([b, c, right], color)
    this.face([d, a, left], color)
    this.face([d, c, b, a], color)
  }

  /** A band of constant width along a line, lying flat. */
  ribbon(line: readonly Point[], width: number, y: number, color: string) {
    const edges = sideLines(line, width / 2)
    for (let index = 0; index < line.length - 1; index += 1) {
      const [left, right] = edges
      this.face([[right[index][0], y, right[index][1]], [right[index + 1][0], y, right[index + 1][1]], [left[index + 1][0], y, left[index + 1][1]], [left[index][0], y, left[index][1]]], color)
    }
  }

  /** A long body along a line, such as a track on pillars. */
  beam(line: readonly Point[], width: number, bottom: number, top: number, color: string) {
    const [left, right] = sideLines(line, width / 2)
    this.ribbon(line, width, top, color)
    this.skirt(right, bottom, top, color, false)
    this.skirt([...left].reverse(), bottom, top, color, false)
  }

  build() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    return geometry
  }
}

function sideLines(line: readonly Point[], reach: number): [Point[], Point[]] {
  const left: Point[] = []
  const right: Point[] = []
  line.forEach(([x, y], index) => {
    const before = line[Math.max(0, index - 1)]
    const after = line[Math.min(line.length - 1, index + 1)]
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1
    const across: Point = [-(after[1] - before[1]) / length * reach, (after[0] - before[0]) / length * reach]
    left.push([x + across[0], y + across[1]])
    right.push([x - across[0], y - across[1]])
  })
  return [left, right]
}
