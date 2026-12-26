import type { Locale } from '../i18n'
import { isInside, seeded, toPoints, type Point } from './kit'
import { MUSEUM_IDS, type MuseumId } from './museums'
import data from './park.json'

export interface StampMark {
  /** Middle of the imprint measured from the middle of its field, in page pixels. */
  x: number
  y: number
  /** Degrees. */
  turn: number
  /** How long the stamp was held down, in milliseconds. */
  press: number
  /** How far the stamp slid while it was down, in page pixels. */
  slip: readonly [number, number]
  at: string
}

export interface Progress {
  name: string
  /** The order in which the clues are asked. Skipped museums move to the end. */
  queue: MuseumId[]
  stamps: Partial<Record<MuseumId, StampMark>>
  notes: Partial<Record<MuseumId, string>>
}

export const NAME_LENGTH = 24
export const NOTE_LENGTH = 60
export const newProgress = (): Progress => ({ name: '', queue: [...MUSEUM_IDS], stamps: {}, notes: {} })

export const stampCount = ({ stamps }: Progress) => MUSEUM_IDS.filter((id) => stamps[id]).length
export const nextMuseum = ({ queue, stamps }: Progress) => queue.find((id) => !stamps[id])

export function skipMuseum(progress: Progress, id: MuseumId): Progress {
  return { ...progress, queue: [...progress.queue.filter((other) => other !== id), id] }
}

/* Pressing the stamp */

export type Ink = 'pale' | 'crisp' | 'blot'
/** Milliseconds at which the ink is good, too much, and as bad as it gets. */
export const PRESS = { crisp: 450, blot: 1250, full: 1900 }
export const inkAfter = (press: number): Ink => press < PRESS.crisp ? 'pale' : press <= PRESS.blot ? 'crisp' : 'blot'

/* Finding a museum on the model */

const SITES = MUSEUM_IDS.map((id) => ({ id, rings: data.museums[id].map(toPoints) }))
const PLACES = (data.places as [string, number, number][]).map(([name, x, y]) => ({ name, at: [x / 10, y / 10] as Point }))

export function distanceToRing([x, y]: Point, ring: readonly Point[]) {
  if (isInside([x, y], ring)) return 0
  return Math.min(...ring.map(([ax, ay], index) => {
    const [bx, by] = ring[(index + 1) % ring.length]
    const [dx, dy] = [bx - ax, by - ay]
    const along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(x - ax - dx * along, y - ay - dy * along)
  }))
}

const distanceTo = (at: Point, rings: readonly Point[][]) => Math.min(...rings.map((ring) => distanceToRing(at, ring)))

export type Tap =
  | { kind: 'found' }
  | { kind: 'museum'; id: MuseumId; metres: number }
  | { kind: 'place'; name: string; metres: number }
  | { kind: 'open'; metres: number }

/** What lies at a point of the park, seen by someone who looks for `target`. `reach` is how far off a tap may be, in metres. */
export function judgeTap(at: Point, target: MuseumId, reach = 12): Tap {
  const near = SITES.map(({ id, rings }) => ({ id, metres: distanceTo(at, rings) })).sort((a, b) => a.metres - b.metres)
  const metres = near.find(({ id }) => id === target)!.metres
  if (near[0].metres <= reach) return near[0].id === target ? { kind: 'found' } : { kind: 'museum', id: near[0].id, metres }
  const place = PLACES.map(({ name, at: [x, y] }) => ({ name, away: Math.hypot(x - at[0], y - at[1]) })).sort((a, b) => a.away - b.away)[0]
  return place.away < 70 ? { kind: 'place', name: place.name, metres } : { kind: 'open', metres }
}

/** Middle and size of a museum in park metres. */
export function siteOf(id: MuseumId): { at: Point; reach: number } {
  const points = data.museums[id].flatMap(toPoints)
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { at: [(west + east) / 2, (south + north) / 2], reach: Math.max(east - west, north - south) }
}

/** Size of the hint circle, in metres. */
export const AREA = 165

/** After this many wrong taps on one clue the hint circle appears by itself. */
export const HELP_AFTER = 3

/** Middle of the hint circle: it holds the museum, but not in its middle. It leans towards the lake, so it stays on the model. */
export function areaAround(id: MuseumId): Point {
  const random = seeded(MUSEUM_IDS.indexOf(id) * 97 + 5)
  const { at: [east, north] } = siteOf(id)
  const [angle, away] = [Math.atan2(-north, -east) + random() * 1.8 - 0.9, (0.4 + random() * 0.3) * AREA]
  return [east + Math.cos(angle) * away, north + Math.sin(angle) * away]
}

export function formatDistance(metres: number, locale: Locale) {
  if (metres >= 975) return `${(Math.round(metres / 100) / 10).toLocaleString(locale)} km`
  return `${Math.max(10, metres < 100 ? Math.round(metres / 10) * 10 : Math.round(metres / 50) * 50)} m`
}

/* Keeping the passport on this device */

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isMuseum = (value: unknown): value is MuseumId => MUSEUM_IDS.includes(value as MuseumId)

/** Reads a saved passport and drops whatever is damaged, so a bad value never stops the game. */
export function parseProgress(text: string | null): Progress {
  const progress = newProgress()
  let saved: unknown
  try { saved = JSON.parse(text ?? '') } catch { return progress }
  if (!isRecord(saved)) return progress
  if (typeof saved.name === 'string') progress.name = saved.name.slice(0, NAME_LENGTH)
  if (Array.isArray(saved.queue)) progress.queue = [...new Set([...saved.queue.filter(isMuseum), ...MUSEUM_IDS])]
  for (const id of MUSEUM_IDS) {
    const mark = isRecord(saved.stamps) ? saved.stamps[id] : undefined
    if (isRecord(mark) && [mark.x, mark.y, mark.turn, mark.press].every(isNumber) && typeof mark.at === 'string' && !Number.isNaN(Date.parse(mark.at))) {
      const slip = Array.isArray(mark.slip) && mark.slip.length === 2 && mark.slip.every(isNumber) ? mark.slip as [number, number] : [0, 0] as const
      progress.stamps[id] = { x: mark.x as number, y: mark.y as number, turn: mark.turn as number, press: mark.press as number, slip, at: mark.at }
    }
    const note = isRecord(saved.notes) ? saved.notes[id] : undefined
    if (typeof note === 'string' && note) progress.notes[id] = note.slice(0, NOTE_LENGTH)
  }
  return progress
}

const KEY = 'heritage-tmii-stamps'

export function loadProgress(): Progress {
  try { return parseProgress(window.localStorage.getItem(KEY)) } catch { return newProgress() }
}

export function saveProgress(progress: Progress) {
  try { window.localStorage.setItem(KEY, JSON.stringify(progress)) } catch { /* A private window may refuse storage; the game still works until it closes. */ }
}
