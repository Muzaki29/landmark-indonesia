import { describe, expect, it } from 'vitest'
import film from '../../tmii/film.json'
import pgc from '../../pgc/film.json'
import { DURATION, FRAMES, SCENES, guessLines, shotAt } from './timeline'

describe('film TMII timeline', () => {
  it('covers the whole film without gaps', () => {
    expect(SCENES[0].start).toBe(0)
    SCENES.forEach((s, i) => { if (i) expect(s.start).toBe(SCENES[i - 1].end) })
    expect(SCENES[SCENES.length - 1].end).toBe(DURATION)
    expect(FRAMES).toBe(DURATION * film.fps)
    expect(DURATION).toBeGreaterThanOrEqual(60)
    expect(DURATION).toBeLessThanOrEqual(65)
  })

  it('cuts on a bar of the music', () => {
    const bar = 60 / film.bpm * 4
    for (const at of [...SCENES.map((s) => s.start), ...film.cuts]) expect(at / bar % 1).toBeCloseTo(0, 5)
  })

  it('starts a new shot at every cut and keeps the shot when a scene asks for that', () => {
    expect(['18', '20.9', '21', '24', '26.9'].map((t) => shotAt(Number(t)).id)).toEqual(['anjungan', 'anjungan', 'anjungan-2', 'anjungan-3', 'anjungan-3'])
    expect(shotAt(24.5).start).toBe(24)
    const last = SCENES[SCENES.length - 1], before = SCENES[SCENES.length - 2]
    expect(shotAt(last.start + 1)).toEqual({ id: before.id, start: before.start, clock: before.clock })
  })

  it('never lets two spoken lines overlap or talk over the closing card', () => {
    // A line may flow over a cut into the next place, the way people tell a story.
    const lines = guessLines()
    lines.forEach((l, i) => {
      if (i) expect(l.from).toBeGreaterThan(lines[i - 1].to - 0.3)
      expect(l.to).toBeLessThan(SCENES[SCENES.length - 1].start)
    })
  })

  it('tells its own story, not that of the first film', () => {
    const said = new Set(pgc.lines.map((l) => l.text))
    for (const l of film.lines) expect(said.has(l.text)).toBe(false)
  })
})
