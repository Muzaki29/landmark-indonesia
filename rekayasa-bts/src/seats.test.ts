import { describe, expect, it } from 'vitest'
import { CATS, DOORS, PLAZAS, RING, doorsOf, pitchDoor, plazasFor, zoneAngle, zoneOfDoor } from './seats'

const ids = (t: Parameters<typeof plazasFor>[0]) => plazasFor(t).map((p) => p.id)

describe('which plaza a ticket uses', () => {
  it('follows the official list for the pitch', () => {
    expect(ids({ cat: 'vip', section: 'A' })).toEqual(['tenggara'])
    expect(ids({ cat: 'vip', section: 'B' })).toEqual(['barat'])
    expect(ids({ cat: 'vip', section: 'C' })).toEqual(['barat'])
    expect(ids({ cat: 'vip', section: 'D' })).toEqual(['tenggara'])
    expect(ids({ cat: 'floor', section: 'A' })).toEqual(['timur'])
    expect(ids({ cat: 'floor', section: 'B' })).toEqual(['barat', 'utara'])
    expect(ids({ cat: 'floor', section: 'D' })).toEqual(['timur'])
  })

  it('gives every zone a plaza, and the shared zones two', () => {
    for (let zone = 1; zone <= 12; zone++) expect(ids({ cat: 'cat1', zone })).toHaveLength([2, 5, 8, 11].includes(zone) ? 2 : 1)
    expect(ids({ cat: 'cat3', zone: 12 })).toEqual(['barat'])
    expect(ids({ cat: 'tribune', zone: 6 })).toEqual(['timur'])
  })

  it('asks for a section or a zone before answering', () => {
    for (const c of CATS) expect(ids({ cat: c.id })).toEqual([])
  })
})

describe('doors in the stands', () => {
  it('puts each door in one zone, as drawn on the floor maps', () => {
    const lower = Array.from({ length: 12 }, (_, i) => doorsOf(i + 1, 'cat1')), upper = Array.from({ length: 12 }, (_, i) => doorsOf(i + 1, 'cat3'))
    expect(lower.flat()).toEqual(Array.from({ length: 46 }, (_, i) => i + 1))
    expect(upper.flat()).toEqual(Array.from({ length: 48 }, (_, i) => i + 47))
    // The red door lies between zones 3 and 4, beside stand doors 11 and 12; the north end is between 9 and 10.
    expect([11, 12].map(zoneOfDoor)).toEqual([3, 4])
    expect([58, 59, 82, 83].map(zoneOfDoor)).toEqual([3, 4, 9, 10])
  })

  it('sends sections A and D through the red door, B and C through the blue one', () => {
    expect(['A', 'B', 'C', 'D'].map((s) => pitchDoor(s as 'A').id)).toEqual(['Pintu Merah', 'Pintu Biru', 'Pintu Biru', 'Pintu Merah'])
    // Between zones 3 and 4, 8 and 9, and 10 and 11.
    for (const [door, zone] of [['merah', 3], ['biru', 8], ['kuning', 10]] as const) expect(DOORS[door]).toBe((zoneAngle(zone) + zoneAngle(zone + 1)) / 2)
  })
})

describe('gates', () => {
  it('has the gates with a dashed route on the promoter’s map, nearest first', () => {
    expect(Object.fromEntries(PLAZAS.map((p) => [p.id, p.gates]))).toEqual({ barat: '1, 2, 11', tenggara: '5, 6', timur: '7, 9', utara: '10, 9, 11' })
    // The directions button leads to the gate named first.
    for (const p of PLAZAS) expect(p.place).toBe(`gate-${p.gates.split(', ')[0]}`)
  })

  it('opens one stadium gate for each plaza and keeps B, C, F and H shut', () => {
    expect(RING.map((g) => g.id).join('')).toBe('ABCDEFGH')
    expect(RING.filter((g) => !g.plaza).map((g) => g.id)).toEqual(['B', 'C', 'F', 'H'])
    expect(RING.flatMap((g) => g.plaza ?? []).sort()).toEqual(PLAZAS.map((p) => p.id).sort())
  })
})
