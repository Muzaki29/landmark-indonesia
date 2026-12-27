import { describe, expect, it } from 'vitest'
import { Air } from './atmosphere'

const air = new Air({ haze: 0.3, hazeHeight: 1200, forward: 0.76 })
const at = (deg: number): [number, number, number] => [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180), 0]
const all = (c: number[]) => c.every((v) => Number.isFinite(v) && v >= 0)

describe('sky colours', () => {
  it('dims a high sun as Beer and Lambert say it should', () => {
    // Loss straight up: air (published sea-level values times 8 km) plus haze, ozone left out.
    const rise = Math.sin(70 * Math.PI / 180), sun = air.sunlight(rise, 0)
    const loss = [5.802e-6 * 8000 + 0.3 * 0.78, 13.558e-6 * 8000 + 0.3, 33.1e-6 * 8000 + 0.3 * 1.26]
    sun.forEach((v, k) => expect(Math.abs(v - Math.exp(-loss[k] / rise))).toBeLessThan(0.05))
  })

  it('turns a low sun orange', () => {
    const low = air.sunlight(Math.sin(6 * Math.PI / 180))
    expect(low[2] / low[0]).toBeLessThan(0.25)
  })

  it('makes clean air blue overhead, and haze paler than clean air', () => {
    const clean = new Air({ haze: 0.02, hazeHeight: 1200, forward: 0.76 }), sun = at(50)
    const up = clean.sky([0, 1, 0], sun), dusty = air.sky([0, 1, 0], sun), side = air.sky([0, 0.03, 1], sun)
    expect(all(up) && all(dusty) && all(side)).toBe(true)
    expect(up[2] / up[0]).toBeGreaterThan(2.5)
    expect(dusty[2] / dusty[0]).toBeLessThan(up[2] / up[0])
    expect(side[2] / side[0]).toBeLessThan(dusty[2] / dusty[0])
    expect(side[1]).toBeGreaterThan(dusty[1])
  })

  it('gives skylight a plausible share of the total at 50 degrees', () => {
    const sun = at(50)
    let sky = 0
    const n = 200
    for (let i = 0; i < n; i++) {
      const y = (i + 0.5) / n, q = Math.sqrt(1 - y * y), a = i * 2.399963
      sky += air.sky([q * Math.cos(a), y, q * Math.sin(a)], sun)[1] * y * 2 * Math.PI / n
    }
    const direct = air.sunlight(sun[1])[1] * sun[1]
    // Measured values for a hazy but clear day are between about 15 and 35 percent.
    expect(sky / (sky + direct)).toBeGreaterThan(0.12)
    expect(sky / (sky + direct)).toBeLessThan(0.4)
  })
})
