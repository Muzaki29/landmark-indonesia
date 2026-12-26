import { BASE_LOOK, mixLook, type Look } from '../../film/src/engine/sky'
import { smooth } from '../../film/src/engine/shared'

const look = (o: Partial<Look>): Look => ({ ...BASE_LOOK, ...o })

const TWILIGHT = look({
  sun: [0.45, 0.5, 0.75], sunPower: 0.15, zenith: [0.05, 0.09, 0.22], horizon: [0.3, 0.27, 0.33], glow: [0.75, 0.42, 0.28], sky: 0.52,
  haze: 0.00008, hazeFall: 0.0018, clouds: 0.44, cloudDark: 0.15, stars: 0.06, lamp: 1, windows: 0.75, exposure: 1.42, contrast: 1.12, saturation: 1.12, shadowTint: [0.004, 0.008, 0.028], bloom: 1.05, vignette: 0.2,
})
const LOW_SUN = look({
  sun: [1, 0.6, 0.32], sunPower: 5.2, zenith: [0.15, 0.27, 0.52], horizon: [0.66, 0.56, 0.52], glow: [1.25, 0.74, 0.42], sky: 0.68,
  haze: 0.00007, hazeFall: 0.0018, clouds: 0.46, lamp: 0.35, windows: 0.3, exposure: 1.0, contrast: 1.16, saturation: 1.14, shadowTint: [0.004, 0.006, 0.024], lightTint: [1.02, 1, 0.98], bloom: 0.7, vignette: 0.18,
})
const GOLDEN = look({
  sun: [1, 0.8, 0.56], sunPower: 6, zenith: [0.14, 0.31, 0.62], horizon: [0.68, 0.66, 0.64], glow: [1.15, 0.86, 0.58], sky: 0.8,
  haze: 0.00007, hazeFall: 0.0016, clouds: 0.42, exposure: 0.88, contrast: 1.14, saturation: 1.12, shadowTint: [0.002, 0.005, 0.018], bloom: 0.5, vignette: 0.14,
})
const DAY = look({ sun: [1, 0.95, 0.86], sunPower: 6.1, haze: 0.000068, hazeFall: 0.0016, clouds: 0.44, exposure: 0.82, contrast: 1.13, saturation: 1.12, bloom: 0.35, vignette: 0.12 })
const NIGHT = look({
  sun: [0.42, 0.5, 0.82], sunPower: 0.32, zenith: [0.022, 0.04, 0.115], horizon: [0.115, 0.115, 0.18], glow: [0.16, 0.13, 0.16], sky: 0.52,
  haze: 0.00008, hazeFall: 0.002, clouds: 0.46, cloudDark: 0.45, stars: 0.35, lamp: 1, windows: 1, exposure: 1.62, contrast: 1.13, saturation: 1.16, shadowTint: [0.004, 0.006, 0.026], bloom: 1.15, vignette: 0.22,
})
const LATE = look({ ...NIGHT, windows: 0.45, exposure: 1.55 })

/** Hours run past midnight: 25 is one in the morning. */
const KEYS: [number, Look][] = [[5, TWILIGHT], [5.75, LOW_SUN], [7, GOLDEN], [9, DAY], [15.6, DAY], [17, GOLDEN], [17.85, LOW_SUN], [18.45, TWILIGHT], [19.1, NIGHT], [22, NIGHT], [23.5, LATE], [26, LATE]]

/** Where the sun stands over Senayan late in December: compass bearing and elevation in degrees. */
export function sunAt(hour: number) {
  const rad = Math.PI / 180, lat = -6.2186 * rad, dec = -23.35 * rad, h = (hour + 0.11 - 12) * 15 * rad
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h))
  const az = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat))
  return { az: (az / rad + 180 + 360) % 360, el: el / rad }
}

/** Light of any moment of the event day. */
export function lookAt(hour: number): Look {
  const i = Math.max(1, KEYS.findIndex(([h]) => h >= hour)), [h0, a] = KEYS[i - 1], [h1, b] = KEYS[i], out = mixLook(a, b, Math.min(1, Math.max(0, (hour - h0) / (h1 - h0)))), sun = sunAt(hour)
  if (sun.el > 0) return { ...out, sunAz: sun.az, sunEl: Math.max(sun.el, 2.5), sunPower: Math.max(0.15, out.sunPower * smooth(-1, 4, sun.el)) }
  // After sunset a faint moon keeps the shapes readable.
  return { ...out, sunAz: 62, sunEl: 48, sunPower: 0.32 * smooth(0, -5, sun.el) + 0.04 }
}

/** How much of the show is on: stands full of light sticks from the evening until the end. */
export const showAt = (hour: number) => smooth(17.6, 19, hour) * (1 - smooth(22, 22.6, hour))
/** Something plays on the screens from the sound check on. */
export const screenAt = (hour: number) => smooth(14, 14.6, hour) * (1 - smooth(22.6, 23, hour))
/** Share of the crowd that has found its place; general doors open at 16.30. */
export const fullAt = (hour: number) => smooth(16.3, 18.7, hour) * (1 - smooth(22.4, 23.6, hour))
/** Floodlights under the roof, before the show and while everybody goes home. */
export const houseAt = (hour: number) => smooth(17.3, 18.1, hour) * (1 - smooth(18.8, 19, hour)) + smooth(22.2, 22.7, hour) * (1 - smooth(24.4, 25, hour))
