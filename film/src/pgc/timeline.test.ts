import { describe, expect, it } from 'vitest'
import film from '../../pgc/film.json'
import { DURATION, FRAMES, SCENES, guessLines, sceneAt } from './timeline'

describe('film PGC timeline', () => {
  it('covers the whole film without gaps', () => {
    expect(SCENES[0].start).toBe(0)
    SCENES.forEach((s, i) => { if (i) expect(s.start).toBe(SCENES[i - 1].end) })
    expect(SCENES[SCENES.length - 1].end).toBe(DURATION)
    expect(FRAMES).toBe(DURATION * film.fps)
    expect(sceneAt(DURATION).id).toBe('tutup')
  })

  it('cuts on a bar of the music', () => {
    const bar = 60 / film.bpm * 4
    for (const s of SCENES) expect(s.start / bar % 1).toBeCloseTo(0, 5)
  })

  it('never lets two spoken lines overlap or run past a cut into another place', () => {
    const lines = guessLines()
    lines.forEach((l, i) => {
      if (i) expect(l.from).toBeGreaterThan(lines[i - 1].to - 0.3)
      expect(sceneAt(l.from).id).toBe(sceneAt(l.to).id)
    })
  })
})
