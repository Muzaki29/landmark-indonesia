/** Where the sun stands over the park. Day of the year 1..365, clock in hours WIB. Good to about a quarter degree. */
export function sunOver(day: number, clock: number, lat = -6.3024, lon = 106.8951) {
  const rad = Math.PI / 180, b = 2 * Math.PI * (day - 81) / 365
  const tilt = 23.44 * Math.sin(b) * rad, equation = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
  const hour = (clock + ((lon - 105) * 4 + equation) / 60 - 12) * 15 * rad, p = lat * rad
  const up = Math.asin(Math.sin(p) * Math.sin(tilt) + Math.cos(p) * Math.cos(tilt) * Math.cos(hour))
  const az = Math.atan2(-Math.cos(tilt) * Math.sin(hour), Math.sin(tilt) * Math.cos(p) - Math.cos(tilt) * Math.sin(p) * Math.cos(hour))
  return { az: (az / rad + 360) % 360, el: up / rad }
}

/** "16.45" → 16.75 */
export const hours = (clock: string) => { const [h, m] = clock.split('.').map(Number); return h + m / 60 }

/** 26 July: the day of the photograph that colours and light are matched to. */
export const FILM_DAY = 207
