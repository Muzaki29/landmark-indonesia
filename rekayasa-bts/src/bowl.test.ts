import { describe, expect, it } from 'vitest'
import { BOWL, LEVEL, ROUND, ROWS_OF, STAGE, ground, inside, onBowl, outline, places, rowAt, seatOf, toStage } from './bowl'
import { CATS, SECTIONS, whole, type Ticket } from './seats'

const zones = Array.from({ length: 12 }, (_, i) => i + 1), all: Ticket[] = CATS.flatMap((c): Ticket[] => (c.sections ? SECTIONS.map((section) => ({ cat: c.id, section })) : zones.map((zone) => ({ cat: c.id, zone }))))
/** Degrees from the middle of the west side, going south, as zones are numbered. */
const turned = (s: { x: number; z: number }) => {
  const [e] = onBowl(0.7, 0, 0), [, , n] = onBowl(0.7, Math.PI / 2, 0)
  return (180 - Math.atan2((s.z - BOWL.z) / (n - BOWL.z), (s.x - BOWL.x) / (e - BOWL.x)) * 180 / Math.PI + 360) % 360
}

describe('the seat a view is taken from', () => {
  it('lies in the section or zone on the ticket', () => {
    for (const t of all) {
      const s = seatOf(t)
      if (t.section) expect(inside(s.x, s.z, outline(t.cat as 'vip', t.section))).toBe(true)
      else expect(Math.floor(turned(s) / 30) + 1).toBe(t.zone)
    }
  })

  it('has eyes at the height of someone standing on that row', () => {
    for (const t of all) {
      const s = seatOf(t)
      expect(s.y - s.floor).toBeCloseTo(1.58)
      if (t.section) { expect(s.floor).toBe(LEVEL.pitch); continue }
      const [stand, first, last] = ROWS_OF[t.cat as 'cat1']
      expect(s.stand).toBe(stand)
      expect(s.floor).toBeGreaterThanOrEqual(rowAt(stand, first).y); expect(s.floor).toBeLessThanOrEqual(rowAt(stand, last).y)
    }
  })

  it('moves away from the stage with every category, on each side of the stadium', () => {
    for (const [zone, section] of [[1, 'A'], [4, 'D'], [7, 'C'], [10, 'B']] as const) {
      const far = CATS.map((c) => toStage(seatOf(c.sections ? { cat: c.id, section } : { cat: c.id, zone })))
      for (let i = 1; i < far.length; i++) expect(far[i]).toBeGreaterThan(far[i - 1])
    }
  })

  it('fills in a section or zone when the ticket has none', () => {
    expect(whole()).toEqual({ cat: 'cat1', zone: 1 })
    expect(whole({ cat: 'vip' })).toEqual({ cat: 'vip', section: 'A' })
    expect(whole({ cat: 'cat3', zone: 9 })).toEqual({ cat: 'cat3', zone: 9 })
  })
})

describe('the crowd', () => {
  const seats = places(), at = (i: number) => ({ x: seats[i * 4], y: seats[i * 4 + 1], z: seats[i * 4 + 2], face: seats[i * 4 + 3] }), count = seats.length / 4

  it('fills about as many places as the stadium has', () => {
    expect(count).toBeGreaterThan(65000); expect(count).toBeLessThan(80000)
    expect(seats.every(Number.isFinite)).toBe(true)
  })

  it('keeps the stage free and looks at it', () => {
    const stage = ground(STAGE)
    for (let i = 0; i < count; i += 7) {
      const s = at(i), away = Math.hypot(s.x - BOWL.x, s.z - BOWL.z)
      expect(away).toBeGreaterThan(ROUND)
      if (s.y < 1) expect(inside(s.x, s.z, stage)).toBe(false)
      // Within a quarter turn of the middle of the stage.
      expect((Math.sin(s.face) * (BOWL.x - s.x) + Math.cos(s.face) * (BOWL.z - s.z)) / away).toBeGreaterThan(0)
    }
  })

  it('has someone beside every seat a view is taken from', () => {
    for (const t of all) {
      const s = seatOf(t)
      let near = Infinity
      for (let i = 0; i < count; i++) if (Math.abs(seats[i * 4 + 1] - s.floor) < 0.3) { const d = Math.hypot(seats[i * 4] - s.x, seats[i * 4 + 2] - s.z); if (d > 0.3) near = Math.min(near, d) }
      expect(near).toBeLessThan(0.8)
    }
  })
})
