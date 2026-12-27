import { describe, expect, it } from 'vitest'
import { FILM_DAY, hours, sunOver } from './sun'

const DECEMBER = 360

describe('sun over the park', () => {
  it('stands nearly overhead at noon when the sun passes over Jakarta, and south of it in December', () => {
    // The sun crosses 6.3 degrees south around 5 March and 8 October.
    expect(sunOver(64, 12).el).toBeGreaterThan(86)
    const noon = sunOver(DECEMBER, 11.88)
    expect(noon.el).toBeCloseTo(90 - (23.4 - 6.3), 0)
    expect(Math.abs(noon.az - 180)).toBeLessThan(4)
  })

  it('rises in the east-southeast and sets in the west-southwest in December', () => {
    const up = sunOver(DECEMBER, 5.7), down = sunOver(DECEMBER, 18.05)
    expect(Math.abs(up.el)).toBeLessThan(2)
    expect(up.az).toBeGreaterThan(110)
    expect(up.az).toBeLessThan(116)
    expect(Math.abs(down.el)).toBeLessThan(2)
    expect(down.az).toBeGreaterThan(244)
    expect(down.az).toBeLessThan(250)
  })

  it('stands low in the west-northwest when the reference photo was taken, 26 July at 17.14', () => {
    const photo = sunOver(FILM_DAY, hours('17.14'))
    expect(photo.az).toBeGreaterThan(289)
    expect(photo.az).toBeLessThan(292)
    expect(photo.el).toBeGreaterThan(7.5)
    expect(photo.el).toBeLessThan(9)
  })

  it('reads clocks written the Indonesian way', () => expect(hours('16.45')).toBe(16.75))
})
