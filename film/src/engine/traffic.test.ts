import { describe, expect, it } from 'vitest'
import { SIZE, Traffic } from './traffic'

/** [from, to, class, lanes, oneway, width dm, signal, indoor, x, y, z, ...] in decimetres, y north. */
const road = (from: number, to: number, oneway: number, pts: number[][], lanes = 2) => [from, to, 1, lanes, oneway, 70, 0, 0, ...pts.flatMap(([x, y]) => [x * 10, y * 10, 0])]
const mix = { mpv: 3, moto: 3, bus: 0.4 }

describe('traffic', () => {
  it('drives on the left of a two-way street', () => {
    const t = new Traffic([road(0, 1, 0, [[0, -300], [0, 300]])], { count: 40, radius: 1000, seed: 3, mix }).record(4, 5)
    let seen = 0
    t.sample(2, (_, x, __, ___, yaw) => {
      // z points south, so a northbound vehicle has yaw near π and must be west of the centre line.
      const north = Math.cos(yaw) < 0
      expect(north ? x : -x).toBeLessThan(0)
      seen++
    })
    expect(seen).toBeGreaterThan(20)
  })

  it('keeps vehicles in one row from overlapping, also at a busy junction', () => {
    const t = new Traffic([
      road(0, 1, 1, [[0, -250], [0, 0]]), road(2, 1, 1, [[-250, 0], [0, 0]]), road(1, 3, 1, [[0, 0], [0, 250]]), road(1, 4, 1, [[0, 0], [250, 0]]),
    ], { count: 90, radius: 1000, seed: 5, mix })
    let worst = Infinity
    for (let i = 0; i < 900; i++) {
      t.step(1 / 15)
      if (i < 200) continue
      for (const l of t.links) for (const row of l.rows) for (let k = 1; k < row.length; k++) {
        worst = Math.min(worst, row[k - 1].s - row[k].s - (SIZE[row[k].kind].length + SIZE[row[k - 1].kind].length) / 2)
      }
    }
    expect(worst).toBeGreaterThan(-0.8)
  })

  it('lets only one approach into a junction at a time', () => {
    const t = new Traffic([road(0, 1, 1, [[0, -200], [0, 0]]), road(2, 1, 1, [[-200, 0], [0, 0]]), road(1, 3, 1, [[0, 0], [0, 200]])], { count: 60, radius: 1000, seed: 9, mix })
    let bothMoving = 0
    for (let i = 0; i < 1200; i++) {
      t.step(1 / 15)
      const entering = t.links.filter((l) => l.to === 1 && l.rows.some((r) => r.length && l.length - r[0].s < 1 && r[0].v > 2))
      if (entering.length > 1) bothMoving++
    }
    expect(bothMoving / 1200).toBeLessThan(0.03)
  })

  it('gives the same film every time', () => {
    const run = () => {
      const out: number[] = []
      new Traffic([road(0, 1, 1, [[0, -200], [40, 0], [0, 200]])], { count: 25, radius: 1000, seed: 1, mix }).record(3, 5).sample(1.234, (_, x, __, z) => out.push(x, z))
      return out
    }
    expect(run()).toEqual(run())
  })
})
