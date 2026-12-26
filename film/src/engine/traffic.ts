import * as THREE from 'three'
import { readPoints, soften } from './roads'
import { random } from './shared'

export type Kind = 'mpv' | 'car' | 'angkot' | 'bus' | 'busway' | 'truck' | 'moto'

export const SIZE: Record<Kind, { length: number; pace: number; pull: number; gap: number }> = {
  mpv: { length: 4.3, pace: 1, pull: 1.5, gap: 1.5 },
  car: { length: 3.8, pace: 1.05, pull: 1.7, gap: 1.4 },
  angkot: { length: 3.9, pace: 0.85, pull: 1.4, gap: 1.2 },
  bus: { length: 11.5, pace: 0.85, pull: 0.9, gap: 2 },
  busway: { length: 12, pace: 1, pull: 0.9, gap: 3 },
  truck: { length: 6.4, pace: 0.8, pull: 0.9, gap: 2 },
  moto: { length: 1.95, pace: 1.12, pull: 2.3, gap: 0.7 },
}

interface Link {
  from: number
  to: number
  cls: number
  pts: THREE.Vector3[]
  run: number[]
  length: number
  /** metres left of the drawn line for each lane, leftmost first */
  lanes: number[]
  laneWidth: number
  limit: number
  twin: Link | null
  rows: Vehicle[][]
}

export interface Vehicle {
  kind: Kind
  tint: number
  link: Link
  next: Link | null
  row: number
  nextRow: number
  s: number
  v: number
  lateral: number
  yaw: number
  braking: boolean
  /** goes up each time the vehicle re-enters from the edge of the map */
  life: number
}

interface Junction { inbound: Link[]; owner: Link | null; since: number; clear: number; served: Map<Link, number> }

const LIMIT = [22, 11.5, 9.5, 7.5, 6, 5, 5, 11]

export interface TrafficOptions { count: number; radius: number; seed: number; mix: Partial<Record<Kind, number>>; pace?: number }

/**
 * Vehicles following each other on the mapped roads. They keep left, queue, take
 * turns at junctions and leave through real exits. The whole run is computed
 * once and stored, so any moment of the film can be drawn again exactly.
 */
export class Traffic {
  readonly vehicles: Vehicle[] = []
  readonly links: Link[]
  private outs = new Map<number, Link[]>()
  private junctions = new Map<number, Junction>()
  private sources: Link[] = []
  private busSources: Link[] = []
  private rnd: () => number
  private time = 0
  private frames: Float32Array[] = []
  private rate = 30

  constructor(rows: number[][], private options: TrafficOptions) {
    this.rnd = random(options.seed)
    this.links = rows.flatMap((r) => this.read(r)).filter((l) => l.length > 2 && l.pts.some((p) => Math.hypot(p.x, p.z) < options.radius))
    const ins = new Map<number, Link[]>()
    for (const l of this.links) {
      this.outs.set(l.from, [...(this.outs.get(l.from) ?? []), l])
      ins.set(l.to, [...(ins.get(l.to) ?? []), l])
    }
    for (const [node, inbound] of ins) {
      const rivals = inbound.filter((l) => l.cls !== 0)
      if (rivals.length > 1) this.junctions.set(node, { inbound: rivals, owner: null, since: 0, clear: 0, served: new Map() })
    }
    for (const l of this.links) if (!(ins.get(l.from) ?? []).some((i) => i !== l.twin)) (l.cls === 7 ? this.busSources : this.sources).push(l)
    if (!this.sources.length) this.sources = this.links.filter((l) => l.cls !== 7)
    this.populate()
  }

  private read(r: number[]): Link[] {
    const [from, to, cls, lanes, oneway, w] = r, width = w / 10, pts = soften(readPoints(r, 8, 3), 5)
    const make = (p: THREE.Vector3[], a: number, b: number, count: number, span: number, centre: number): Link => {
      const run = [0]
      for (let i = 1; i < p.length; i++) run.push(run[i - 1] + p[i].distanceTo(p[i - 1]))
      const lw = span / count
      return {
        from: a, to: b, cls, pts: p, run, length: run[run.length - 1], laneWidth: lw, limit: LIMIT[cls] ?? 7, twin: null,
        lanes: Array.from({ length: count }, (_, i) => centre + ((count - 1) / 2 - i) * lw), rows: Array.from({ length: count * 2 }, () => []),
      }
    }
    if (oneway) return [make(pts, from, to, Math.max(1, lanes), width, 0)]
    const half = Math.max(1, Math.round(lanes / 2)), a = make(pts, from, to, half, width / 2, width / 4), b = make([...pts].reverse(), to, from, half, width / 2, width / 4)
    a.twin = b
    b.twin = a
    return [a, b]
  }

  private pickKind(): Kind {
    const mix = Object.entries(this.options.mix) as [Kind, number][]
    let x = this.rnd() * mix.reduce((s, [, w]) => s + w, 0)
    for (const [k, w] of mix) if ((x -= w) < 0) return k
    return 'mpv'
  }

  private populate() {
    const open = this.links.filter((l) => l.cls !== 7 && l.length > 12), total = open.reduce((s, l) => s + l.length * l.lanes.length, 0)
    const lanes = this.links.filter((l) => l.cls === 7 && l.length > 30)
    for (let i = 0; i < this.options.count; i++) {
      const kind = this.pickKind()
      let link: Link
      if (kind === 'busway') {
        if (!lanes.length) continue
        link = lanes[Math.floor(this.rnd() * lanes.length)]
      } else {
        let x = this.rnd() * total
        link = open.find((l) => (x -= l.length * l.lanes.length) < 0) ?? open[0]
      }
      const row = this.rowFor(kind, link, Math.floor(this.rnd() * link.lanes.length)), s = this.rnd() * link.length
      if (link.rows[row].some((o) => Math.abs(o.s - s) < (SIZE[o.kind].length + SIZE[kind].length) / 2 + 1.5)) continue
      const v: Vehicle = { kind, tint: this.rnd(), link, next: null, row, nextRow: 0, s, v: link.limit * 0.6, lateral: 0, yaw: 0, braking: false, life: 0 }
      v.lateral = this.offset(v)
      v.yaw = this.heading(link, s)
      link.rows[row].push(v)
      this.vehicles.push(v)
      this.choose(v)
    }
    for (const l of this.links) for (const r of l.rows) r.sort((a, b) => b.s - a.s)
  }

  /** Rows come in pairs: even rows hold cars in a lane, odd rows hold motorbikes beside it. */
  private rowFor = (kind: Kind, link: Link, lane: number) => Math.min(lane, link.lanes.length - 1) * 2 + (kind === 'moto' ? 1 : 0)

  private offset(v: Vehicle, link = v.link, row = v.row) {
    const lane = row >> 1, w = link.laneWidth
    if (!(row & 1)) return link.lanes[lane]
    // Motorbikes ride along the left edge of their lane, between the cars.
    return link.lanes[lane] + w / 2 - (lane === 0 ? 0.65 : 0.1) + (v.tint - 0.5) * 0.35
  }

  private heading(l: Link, s: number) {
    const a = this.point(l, s - 1), b = this.point(l, s + 1)
    return Math.atan2(b.x - a.x, b.z - a.z)
  }

  private point(l: Link, s: number, out = new THREE.Vector3()) {
    const c = Math.min(l.length, Math.max(0, s))
    let lo = 0, hi = l.run.length - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (l.run[m] <= c) lo = m; else hi = m }
    return out.copy(l.pts[lo]).lerp(l.pts[hi], (c - l.run[lo]) / (l.run[hi] - l.run[lo] || 1))
  }

  private left(l: Link, s: number) {
    const a = this.point(l, s - 1.5), b = this.point(l, s + 1.5), x = b.x - a.x, z = b.z - a.z, n = Math.hypot(x, z) || 1
    return { x: z / n, z: -x / n }
  }

  private choose(v: Vehicle) {
    const l = v.link, bus = v.kind === 'busway', here = this.heading(l, l.length)
    const options = (this.outs.get(l.to) ?? []).filter((o) => o !== l.twin && (bus || o.cls !== 7))
    const keep = bus && options.some((o) => o.cls === 7) ? options.filter((o) => o.cls === 7) : options
    const weight = keep.map((o) => {
      let turn = Math.abs(this.heading(o, 0) - here) % (Math.PI * 2)
      if (turn > Math.PI) turn = Math.PI * 2 - turn
      return Math.exp(-1.6 * turn) * [3, 3, 2, 0.8, 0.3, 0.1, 0.1, 3][o.cls] * o.lanes.length
    })
    let x = this.rnd() * weight.reduce((a, b) => a + b, 0)
    v.next = keep.find((_, i) => (x -= weight[i]) < 0) ?? keep[0] ?? null
    if (!v.next) return
    // Enter the lane that lies straightest ahead.
    const n = v.next, p = this.point(l, l.length), side = this.left(l, l.length), d = this.offset(v)
    const q = this.point(n, 0), ns = this.left(n, 0), across = (p.x + side.x * d - q.x) * ns.x + (p.z + side.z * d - q.z) * ns.z
    let best = 0
    n.lanes.forEach((o, i) => { if (Math.abs(o - across) < Math.abs(n.lanes[best] - across)) best = i })
    v.nextRow = this.rowFor(v.kind, n, best)
  }

  /** One link at a time may enter a junction; it changes when the queue is served or has had its turn. */
  private direct(j: Junction) {
    const near = (l: Link) => Math.min(...l.rows.map((r) => r.length ? l.length - r[0].s : Infinity))
    const waiting = j.inbound.filter((l) => near(l) < 30)
    if (j.owner && waiting.includes(j.owner) && (this.time - j.since < 7 || waiting.length === 1)) { j.served.set(j.owner, this.time); return }
    if (!waiting.length) return
    waiting.sort((a, b) => (j.served.get(a) ?? -1) - (j.served.get(b) ?? -1))
    if (waiting[0] === j.owner) { j.since = this.time; return }
    if (j.owner) j.clear = this.time + 1.1
    j.owner = waiting[0]
    j.since = this.time
    j.served.set(j.owner, this.time)
  }

  step(dt: number) {
    this.time += dt
    for (const j of this.junctions.values()) this.direct(j)
    for (const l of this.links) for (const row of l.rows) {
      for (let i = 0; i < row.length; i++) {
        const v = row[i], size = SIZE[v.kind], ahead = row[i - 1], want = Math.min(l.limit, v.next?.limit ?? 99) * size.pace * (0.85 + 0.3 * v.tint) * (this.options.pace ?? 1)
        let gap = 1e4, dv = 0
        if (ahead) { gap = ahead.s - v.s - (SIZE[ahead.kind].length + size.length) / 2; dv = v.v - ahead.v }
        else if (v.next) {
          const queue = v.next.rows[v.nextRow], last = queue[queue.length - 1]
          if (last) { gap = l.length - v.s + last.s - (SIZE[last.kind].length + size.length) / 2; dv = v.v - last.v }
        }
        const j = this.junctions.get(l.to), stop = l.length - Math.min(3.2, l.length * 0.3) - size.length / 2 - v.s
        if (j && l.cls !== 0 && stop > -0.6 && (j.owner !== l || this.time < j.clear) && stop < gap) { gap = Math.max(stop, 0.01); dv = v.v }
        const near = size.gap + Math.max(0, v.v * 0.85 + v.v * dv / (2 * Math.sqrt(size.pull * 2.4)))
        const a = size.pull * (1 - (v.v / want) ** 4 - (near / Math.max(gap, 0.05)) ** 2)
        const speed = Math.max(0, v.v + Math.max(a, -7) * dt)
        v.braking = a < -0.7 || speed < 0.25
        v.v = speed
        v.s += speed * dt
        const lane = this.offset(v), slide = (0.35 + speed * 0.12) * dt
        v.lateral += Math.min(slide, Math.max(-slide, lane - v.lateral))
      }
    }
    for (const l of this.links) for (const row of l.rows) while (row.length && row[0].s >= l.length) {
      const v = row.shift()
      if (v) this.cross(v)
    }
    for (const v of this.vehicles) {
      const aim = this.aim(v)
      let d = (aim - v.yaw) % (Math.PI * 2)
      if (d > Math.PI) d -= Math.PI * 2
      if (d < -Math.PI) d += Math.PI * 2
      const most = (0.25 + v.v * (v.kind === 'moto' ? 0.45 : 0.24)) * dt
      v.yaw += Math.min(most, Math.max(-most, d))
    }
  }

  private aim(v: Vehicle) {
    const reach = SIZE[v.kind].length * 0.4, a = this.locate(v, -reach), b = this.locate(v, reach)
    return Math.atan2(b.x - a.x, b.z - a.z)
  }

  /** Point on the vehicle's path `ahead` metres from its centre. */
  private locate(v: Vehicle, ahead: number) {
    let l = v.link, s = v.s + ahead, d = v.lateral
    if (s > l.length && v.next) { s -= l.length; l = v.next; d = this.offset(v, l, v.nextRow) }
    const p = this.point(l, s), n = this.left(l, s)
    p.x += n.x * d
    p.z += n.z * d
    return p
  }

  private cross(v: Vehicle) {
    const old = v.link, over = v.s - old.length, next = v.next
    if (next) {
      const p = this.point(old, old.length), n = this.left(old, old.length), q = this.point(next, over), m = this.left(next, over)
      v.lateral = Math.max(-9, Math.min(9, (p.x + n.x * v.lateral - q.x) * m.x + (p.z + n.z * v.lateral - q.z) * m.z))
      v.link = next
      v.row = v.nextRow
      v.s = over
    } else {
      const pool = v.kind === 'busway' && this.busSources.length ? this.busSources : this.sources
      v.link = pool[Math.floor(this.rnd() * pool.length)]
      v.row = this.rowFor(v.kind, v.link, Math.floor(this.rnd() * v.link.lanes.length))
      const row = v.link.rows[v.row], last = row[row.length - 1]
      // Wait behind the queue, out of sight, when the entrance is full.
      v.s = Math.min(0, last ? last.s - SIZE[last.kind].length / 2 - SIZE[v.kind].length / 2 - 2 : 0)
      v.lateral = this.offset(v)
      v.yaw = this.heading(v.link, 0)
      v.life++
    }
    const row = v.link.rows[v.row]
    row.push(v)
    row.sort((a, b) => b.s - a.s)
    this.choose(v)
  }

  /** Let queues form, then store `seconds` of traffic at `rate` positions per second. */
  record(seconds: number, warmup = 45, rate = 30) {
    this.rate = rate
    for (let i = 0; i < warmup * 12; i++) this.step(1 / 12)
    this.frames = []
    for (let f = 0; f <= Math.ceil(seconds * rate) + 1; f++) {
      const out = new Float32Array(this.vehicles.length * 7)
      this.vehicles.forEach((v, i) => {
        const p = this.locate(v, 0)
        out.set([p.x, p.y, p.z, v.yaw, v.braking ? 1 : 0, v.life, v.v], i * 7)
      })
      this.frames.push(out)
      this.step(1 / rate)
    }
    return this
  }

  /** Position between two stored moments; `show` is called with x, y, z, yaw, brake, speed. */
  sample(time: number, show: (i: number, x: number, y: number, z: number, yaw: number, brake: number, speed: number) => void) {
    const t = Math.max(0, Math.min(this.frames.length - 1.001, time * this.rate)), k = Math.floor(t), u = t - k, a = this.frames[k], b = this.frames[k + 1]
    for (let i = 0; i < this.vehicles.length; i++) {
      const o = i * 7, w = a[o + 5] === b[o + 5] ? u : 0
      let turn = b[o + 3] - a[o + 3]
      if (turn > Math.PI) turn -= Math.PI * 2
      if (turn < -Math.PI) turn += Math.PI * 2
      show(i, a[o] + (b[o] - a[o]) * w, a[o + 1] + (b[o + 1] - a[o + 1]) * w, a[o + 2] + (b[o + 2] - a[o + 2]) * w, a[o + 3] + turn * w, a[o + 4], a[o + 6])
    }
  }
}
