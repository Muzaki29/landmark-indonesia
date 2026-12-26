import { describe, expect, it } from 'vitest'
import { distanceToRing, formatDistance, inkAfter, judgeTap, newProgress, nextMuseum, parseProgress, siteOf, skipMuseum, stampCount, type Progress } from './game'
import { MUSEUM_IDS, MUSEUMS, type MuseumId } from './museums'

const mark = { x: 4, y: -6, turn: 3, press: 700, slip: [0, 0] as const, at: '2026-12-26T08:00:00.000Z' }

describe('finding museums on the model', () => {
  it('recognises every museum where it stands on the map', () => {
    for (const id of MUSEUM_IDS) expect(judgeTap(siteOf(id).at, id), id).toEqual({ kind: 'found' })
  })

  it('names the museum that was tapped instead', () => {
    expect(judgeTap(siteOf('pusaka').at, 'keprajuritan')).toMatchObject({ kind: 'museum', id: 'pusaka' })
  })

  it('names a known place and says how far the museum still is', () => {
    const tap = judgeTap([-458, -227], 'hakka')
    expect(tap).toMatchObject({ kind: 'place', name: 'Keong Emas' })
    expect(tap.kind !== 'found' && tap.metres).toBeGreaterThan(1300)
  })

  it('allows a wider miss when the player is zoomed out', () => {
    const [x, y] = siteOf('damkar').at
    expect(judgeTap([x, y - 30], 'damkar', 10).kind).not.toBe('found')
    expect(judgeTap([x, y - 30], 'damkar', 40).kind).toBe('found')
  })

  it('measures to the nearest wall, not to a corner', () => {
    const square = [[0, 0], [10, 0], [10, 10], [0, 10]] as const
    expect(distanceToRing([5, 5], square)).toBe(0)
    expect(distanceToRing([5, -3], square)).toBeCloseTo(3)
  })

  it('writes distances the way people say them', () => {
    expect(formatDistance(343, 'id')).toBe('350 m')
    expect(formatDistance(43, 'id')).toBe('40 m')
    expect(formatDistance(1240, 'id')).toBe('1,2 km')
    expect(formatDistance(1240, 'en')).toBe('1.2 km')
  })
})

describe('collecting stamps', () => {
  it('asks skipped museums again at the end and stops after the twelfth', () => {
    let progress: Progress = newProgress()
    const first = nextMuseum(progress)!
    progress = skipMuseum(progress, first)
    const asked: MuseumId[] = []
    for (let id = nextMuseum(progress); id; id = nextMuseum(progress)) {
      asked.push(id)
      progress = { ...progress, stamps: { ...progress.stamps, [id]: mark } }
    }
    expect(asked).toHaveLength(12)
    expect(asked.at(-1)).toBe(first)
    expect(stampCount(progress)).toBe(12)
  })

  it('judges the ink by how long the stamp is held', () => {
    expect([120, 700, 1800].map(inkAfter)).toEqual(['pale', 'crisp', 'blot'])
  })
})

describe('saved passport', () => {
  it('comes back as it was saved', () => {
    const progress: Progress = { ...skipMuseum(newProgress(), 'penerangan'), name: 'Sari', stamps: { hakka: mark }, notes: { hakka: 'Bundar sekali!' } }
    expect(parseProgress(JSON.stringify(progress))).toEqual(progress)
  })

  it('starts afresh from nothing and drops damaged parts', () => {
    expect(parseProgress(null)).toEqual(newProgress())
    expect(parseProgress('{oops')).toEqual(newProgress())
    const damaged = parseProgress(JSON.stringify({ name: 7, queue: ['hakka', 'monas', 'hakka'], stamps: { hakka: { ...mark, x: 'left' }, batik: mark }, notes: { batik: 'x'.repeat(200), monas: 'no' } }))
    expect(damaged.name).toBe('')
    expect(damaged.queue[0]).toBe('hakka')
    expect([...damaged.queue].sort()).toEqual([...MUSEUM_IDS].sort())
    expect(Object.keys(damaged.stamps)).toEqual(['batik'])
    expect(damaged.notes.batik).toHaveLength(60)
  })
})

describe('museum texts', () => {
  it('never gives the name away in the clue and always links a source', () => {
    for (const { id, name, clue, fact, source } of Object.values(MUSEUMS)) {
      for (const locale of ['id', 'en'] as const) {
        const words = name[locale].toLowerCase().split(/[^a-z’]+/).filter((word) => word.length > 3 && !['museum', 'indonesia', 'indonesian', 'baru', 'energi', 'energy'].includes(word))
        for (const word of words) expect(clue[locale].toLowerCase(), `${id} ${locale}`).not.toContain(word)
        expect(fact[locale].length, `${id} ${locale}`).toBeGreaterThan(40)
      }
      expect(source.url).toMatch(/^https:\/\//)
    }
  })
})
