import { describe, expect, it } from 'vitest'
import { DAYS, DROPOFF, PARKING, ROUTES, SEGMENTS, TRANSIT, statusAt } from './event'

/** Jakarta wall-clock time to a Date. */
const wib = (text: string) => new Date(`${text}+07:00`)

describe('official plan', () => {
  it('has the counts Dishub announced', () => {
    expect(SEGMENTS).toHaveLength(5)
    expect(DROPOFF).toHaveLength(5)
    expect(PARKING).toHaveLength(19)
    expect(TRANSIT).toHaveLength(15)
    expect(ROUTES.map((r) => r.id)).toEqual(['a1', 'a2', 'a3', 'b1', 'b2', 'c1', 'd1'])
  })

  it('adds up to the published parking totals', () => {
    expect(PARKING.reduce((s, p) => s + p.cars, 0)).toBe(13709)
    expect(PARKING.reduce((s, p) => s + p.motorbikes, 0)).toBe(10434)
    expect(PARKING.map((p) => p.no)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1))
  })

  it('warns on every alternative route that uses a managed road', () => {
    for (const r of ROUTES) {
      const uses = ['Asia Afrika', 'Gerbang Pemuda', 'Pintu Satu Senayan'].filter((s) => r.streets.includes(s))
      expect(r.managed ?? []).toEqual(uses)
    }
  })
})

describe('status for a moment in Jakarta', () => {
  it.each([
    ['2026-12-25T22:30:00', 'before', '2026-12-26'],
    ['2026-12-26T04:59:00', 'open', '2026-12-26'],
    ['2026-12-26T05:00:00', 'access', '2026-12-26'],
    ['2026-12-26T18:59:00', 'access', '2026-12-26'],
    ['2026-12-26T19:00:00', 'roads', '2026-12-26'],
    ['2026-12-27T21:29:00', 'roads', '2026-12-27'],
    ['2026-12-27T21:30:00', 'access', '2026-12-27'],
    ['2026-12-27T22:00:00', 'late', '2026-12-27'],
    ['2026-12-28T01:30:00', 'late', '2026-12-27'],
    ['2026-12-28T12:00:00', 'gap', '2026-12-29'],
    ['2026-12-30T01:00:00', 'late', '2026-12-29'],
    ['2026-12-30T09:00:00', 'done', null],
  ])('%s is %s', (time, state, day) => {
    expect(statusAt(wib(time))).toEqual({ state, day })
  })

  it('does not depend on the clock of the visitor', () => {
    expect(statusAt(new Date('2026-12-26T12:30:00Z')).state).toBe('roads')
    expect(DAYS).toHaveLength(3)
  })
})
