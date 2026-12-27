/**
 * Colour of a clear sky, worked out from how air, haze and ozone scatter
 * sunlight. Sunlight before it meets the air counts as 1 in every colour.
 * Method: Hillaire, "A Scalable and Production Ready Sky and Atmosphere
 * Rendering Technique" (2020), with the many-bounce term kept in a small table.
 */

export type RGB = [number, number, number]
type V3 = [number, number, number]

export interface AirMix {
  /** haze: share of green light it removes straight up (0.1 clean, 0.5 a hazy city) */
  haze: number
  /** height in metres over which the haze thins out */
  hazeHeight: number
  /** how strongly haze scatters forward, 0..1 */
  forward: number
}

const GROUND = 6360e3, TOP = 6430e3
const RAYLEIGH: RGB = [5.802e-6, 13.558e-6, 33.1e-6], OZONE: RGB = [0.65e-6, 1.881e-6, 0.085e-6]
/** haze is slightly bluer than white: fine particles bend short waves more */
const HAZE_TINT: RGB = [0.78, 1, 1.26], KEEP = 0.93, ALBEDO = 0.18

const rgb = (f: (i: number) => number): RGB => [f(0), f(1), f(2)]

export class Air {
  private through: Float64Array
  private many: Float64Array
  private readonly nh = 24
  private readonly nm = 64

  constructor(readonly mix: AirMix) {
    this.through = new Float64Array(this.nh * this.nm * 3)
    for (let i = 0; i < this.nh; i++) for (let j = 0; j < this.nm; j++) this.through.set(this.toSpace(this.heightAt(i), this.cosAt(j)), (i * this.nm + j) * 3)
    this.many = new Float64Array(this.nh * this.nm * 3)
    for (let i = 0; i < this.nh; i++) for (let j = 0; j < this.nm; j++) this.many.set(this.bounces(this.heightAt(i), this.cosAt(j)), (i * this.nm + j) * 3)
  }

  private heightAt(i: number) { return (i / (this.nh - 1)) ** 2 * (TOP - GROUND) }
  private cosAt(j: number) { const t = j / (this.nm - 1) * 2 - 1; return Math.sign(t) * t * t }

  private look(table: Float64Array, h: number, c: number): RGB {
    const x = Math.sqrt(Math.min(1, Math.max(0, h / (TOP - GROUND)))) * (this.nh - 1), t = Math.sign(c) * Math.sqrt(Math.abs(c)), y = (Math.min(1, Math.max(-1, t)) * 0.5 + 0.5) * (this.nm - 1)
    const i = Math.min(this.nh - 2, Math.floor(x)), j = Math.min(this.nm - 2, Math.floor(y)), a = x - i, b = y - j
    const at = (p: number, q: number, k: number) => table[(p * this.nm + q) * 3 + k]
    return rgb((k) => (at(i, j, k) * (1 - b) + at(i, j + 1, k) * b) * (1 - a) + (at(i + 1, j, k) * (1 - b) + at(i + 1, j + 1, k) * b) * a)
  }

  /** Scattering by air, scattering by haze and total loss per metre at height h. */
  private stuff(h: number): [RGB, RGB, RGB] {
    const r = Math.exp(-h / 8000), m = this.mix.haze / this.mix.hazeHeight * Math.exp(-h / this.mix.hazeHeight), o = Math.max(0, 1 - Math.abs(h - 25000) / 15000)
    const air = rgb((k) => RAYLEIGH[k] * r), dust = rgb((k) => m * HAZE_TINT[k])
    return [air, rgb((k) => dust[k] * KEEP), rgb((k) => air[k] + dust[k] + OZONE[k] * o)]
  }

  /** Length of a ray until it leaves the air or meets the ground. */
  private reach(h: number, c: number): [number, boolean] {
    const r = GROUND + h, b = r * c, toGround = b * b - r * r + GROUND * GROUND
    if (c < 0 && toGround >= 0) return [-b - Math.sqrt(toGround), true]
    return [-b + Math.sqrt(Math.max(0, b * b - r * r + TOP * TOP)), false]
  }

  private toSpace(h: number, c: number): RGB {
    const [far, ground] = this.reach(h, c)
    if (ground) return [0, 0, 0]
    const od = [0, 0, 0], n = 60, r = GROUND + h
    let last = 0
    for (let i = 0; i < n; i++) {
      const t1 = far * ((i + 1) / n) ** 2, t = (last + t1) / 2, dt = t1 - last
      last = t1
      const e = this.stuff(Math.sqrt(r * r + t * t + 2 * r * t * c) - GROUND)[2]
      for (let k = 0; k < 3; k++) od[k] += e[k] * dt
    }
    return rgb((k) => Math.exp(-od[k]))
  }

  /** Share of sunlight that reaches the ground when the sun stands at sine-height c. */
  sunlight(c: number, h = 10): RGB { return this.look(this.through, h, c) }

  /** How much air and haze scatter from the sun into this direction. */
  private spread(dir: V3, sun: V3): [number, number] {
    const cos = dir[0] * sun[0] + dir[1] * sun[1] + dir[2] * sun[2], g = this.mix.forward
    // Two lobes for haze: a wide one, and a narrow glow close to the sun.
    const lobe = (a: number) => 3 / (8 * Math.PI) * (1 - a * a) * (1 + cos * cos) / ((2 + a * a) * Math.max(1e-4, 1 + a * a - 2 * a * cos) ** 1.5)
    return [3 / (16 * Math.PI) * (1 + cos * cos), 0.8 * lobe(g * 0.86) + 0.2 * lobe(Math.min(0.95, g * 1.18))]
  }

  /** Light collected along a ray. `even` counts scattering as equal in all directions. */
  private march(h: number, dir: V3, sun: V3, even: boolean, steps: number): { light: RGB; again: RGB } {
    const [far, ground] = this.reach(h, dir[1]), light = [0, 0, 0], again = [0, 0, 0], keep = [1, 1, 1], r = GROUND + h
    const [pr, pm] = even ? [1 / (4 * Math.PI), 1 / (4 * Math.PI)] : this.spread(dir, sun)
    const reach = Math.min(far, 400e3)
    let last = 0
    for (let i = 0; i < steps; i++) {
      const t1 = reach * ((i + 1) / steps) ** 2.2, t = (last + t1) / 2, dt = t1 - last
      last = t1
      const rr = Math.sqrt(r * r + t * t + 2 * r * t * dir[1]), hh = Math.max(0, rr - GROUND)
      // Direction to the sun as seen at that point: "up" has turned a little along the ray.
      const up: V3 = [dir[0] * t / rr, (r + dir[1] * t) / rr, dir[2] * t / rr], c = up[0] * sun[0] + up[1] * sun[1] + up[2] * sun[2]
      const [air, dust, loss] = this.stuff(hh), sunHere = this.look(this.through, hh, c), manyHere = even ? null : this.look(this.many, hh, c)
      for (let k = 0; k < 3; k++) {
        const step = Math.exp(-loss[k] * dt), part = keep[k] * (loss[k] > 0 ? (1 - step) / loss[k] : dt)
        light[k] += part * ((air[k] * pr + dust[k] * pm) * sunHere[k] + (manyHere ? (air[k] + dust[k]) * manyHere[k] : 0))
        again[k] += part * (air[k] + dust[k])
        keep[k] *= step
      }
    }
    if (ground && far <= 400e3) {
      const s = this.look(this.through, 0, sun[1])
      for (let k = 0; k < 3; k++) light[k] += keep[k] * s[k] * Math.max(0, sun[1]) * ALBEDO / Math.PI
    }
    return { light: light as RGB, again: again as RGB }
  }

  /** Light that has scattered two or more times, equal from all sides. */
  private bounces(h: number, c: number): RGB {
    const sun: V3 = [Math.sqrt(Math.max(0, 1 - c * c)), c, 0], n = 48, sum = [0, 0, 0], loop = [0, 0, 0]
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(1 - y * y), a = i * 2.399963
      const m = this.march(h, [q * Math.cos(a), y, q * Math.sin(a)], sun, true, 14)
      for (let k = 0; k < 3; k++) { sum[k] += m.light[k] / n; loop[k] += m.again[k] / n }
    }
    return rgb((k) => sum[k] / Math.max(0.05, 1 - loop[k]))
  }

  /** Colour of the veil that near air lays over things: what it scatters to the eye for each part of the view it blocks. */
  veil(dir: V3, sun: V3, thick = 1, h = 20): RGB {
    const [air, clean] = this.stuff(h), dust = rgb((k) => clean[k] * thick), [pr, pm] = this.spread(dir, sun), sunHere = this.sunlight(sun[1], h), many = this.look(this.many, h, sun[1])
    return rgb((k) => ((air[k] * pr + dust[k] * pm) * sunHere[k] + (air[k] + dust[k]) * many[k]) / (air[k] + dust[k] / KEEP))
  }

  /** Brightness of the sky in one direction, seen from height h. */
  sky(dir: V3, sun: V3, h = 30): RGB { return this.march(h, dir, sun, false, 36).light }
}
