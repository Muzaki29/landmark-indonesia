import type { Locale } from '../i18n'
import { blankCanvas, drawImprint, INKS, rim, SANS, SERIF, stampSheet, STAMP_SIZE, type Pen } from './artwork'
import { COPY } from './copy'
import { stampCount, type Progress } from './game'
import { seeded, toPoints, type Point } from './kit'
import { MUSEUM_IDS, MUSEUMS, type MuseumId } from './museums'
import data from './park.json'

/** One page of the passport in pixels, and the size of a stamp on it. */
export const PAGE = { width: 1024, height: 1434, stamp: 432 }
/** Inside cover, owner, six pages of museums, closing seal, inside back cover. */
export const SIDES = 10

const INK = '#1d3c40'
const SOFT = 'rgb(29 60 64 / 0.62)'
const HAIR = 'rgb(29 60 64 / 0.28)'
const GOLD = '#d3a653'

/** The page of a museum, and whether it uses the upper (0) or lower (1) half. */
export function placeOf(id: MuseumId) {
  const index = MUSEUM_IDS.indexOf(id)
  return { side: 2 + Math.floor(index / 2), slot: index % 2 as 0 | 1 }
}

/** Everything on a page keeps away from the fold, which is on the right of even sides. */
const gutter = (side: number) => side % 2 ? 30 : -30
const FIELD = { x: 292, y: 432, next: 672 }

/** Middle of the place for the stamp of a museum, on its own page. */
export function fieldOf(id: MuseumId) {
  const { side, slot } = placeOf(id)
  return { x: FIELD.x + gutter(side), y: FIELD.y + slot * FIELD.next }
}

const boundsOf = (points: readonly Point[]) => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { x: (west + east) / 2, y: (south + north) / 2, wide: east - west, high: north - south }
}

/** Fills outlines from the map, fitted into a box around a point. */
function plan(pen: Pen, rings: readonly Point[][], x: number, y: number, wide: number, high = wide) {
  const box = boundsOf(rings.flat())
  const scale = Math.min(wide / box.wide, high / box.high)
  pen.beginPath()
  for (const ring of rings) {
    ring.forEach(([px, py], index) => pen[index ? 'lineTo' : 'moveTo'](x + (px - box.x) * scale, y - (py - box.y) * scale))
    pen.closePath()
  }
  pen.fill('evenodd')
}

const ISLANDS = data.islands.map(toPoints)
const PLANS = Object.fromEntries(MUSEUM_IDS.map((id) => [id, data.museums[id].map(toPoints)])) as Record<MuseumId, Point[][]>

/** The little archipelago of the TMII lake inside a ring of the twelve real building outlines. */
function emblem(pen: Pen, x: number, y: number, size: number) {
  plan(pen, ISLANDS, x, y, size * 0.5)
  MUSEUM_IDS.forEach((id, index) => {
    const angle = index / 12 * Math.PI * 2 - Math.PI / 2
    plan(pen, PLANS[id], x + Math.cos(angle) * size * 0.385, y + Math.sin(angle) * size * 0.385, size * 0.105)
  })
  pen.lineWidth = size * 0.007
  for (const radius of [0.3, 0.47]) {
    pen.beginPath()
    pen.arc(x, y, size * radius, 0, Math.PI * 2)
    pen.stroke()
  }
}

function type(pen: Pen, text: string, x: number, y: number, size: number, { font = SANS, weight = 500, color = INK, align = 'left', wide = Infinity, spacing = 0 }: {
  font?: string; weight?: number; color?: string; align?: CanvasTextAlign; wide?: number; spacing?: number
} = {}) {
  pen.fillStyle = color
  pen.textAlign = align
  pen.textBaseline = 'alphabetic'
  pen.letterSpacing = `${spacing}px`
  pen.font = `${weight} ${size}px ${font}`
  const over = pen.measureText(text).width / wide
  if (over > 1) pen.font = `${weight} ${Math.floor(size / over)}px ${font}`
  pen.fillText(text, x, y)
  pen.letterSpacing = '0px'
}

function lines(pen: Pen, text: string, wide: number) {
  const found: string[] = []
  let row = ''
  for (const word of text.split(/\s+/)) {
    const longer = row ? `${row} ${word}` : word
    if (row && pen.measureText(longer).width > wide) { found.push(row); row = word } else row = longer
  }
  return row ? [...found, row] : found
}

function paragraph(pen: Pen, text: string, x: number, y: number, wide: number, size: number, options: Parameters<typeof type>[5] = {}, leading = 1.45) {
  pen.font = `${options.weight ?? 500} ${size}px ${options.font ?? SANS}`
  const rows = lines(pen, text, wide)
  rows.forEach((row, index) => type(pen, row, x, y + index * size * leading, size, { ...options, wide }))
  return y + rows.length * size * leading
}

/** Pale security paper with fine waves and the archipelago as a watermark. */
function paper(side: number) {
  const canvas = blankCanvas(PAGE.width, PAGE.height)
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#dfe9e8'
  pen.fillRect(0, 0, PAGE.width, PAGE.height)
  pen.lineWidth = 1.6
  for (let row = 0; row < 46; row += 1) {
    pen.strokeStyle = row % 2 ? 'rgb(47 116 128 / 0.13)' : 'rgb(148 108 60 / 0.1)'
    pen.beginPath()
    for (let x = 0; x <= PAGE.width; x += 16) {
      pen.lineTo(x, row * 32 + Math.sin(x / 118 + row * 0.42) * 22 + Math.sin(x / 47 - row * 0.3) * 7)
    }
    pen.stroke()
  }
  pen.fillStyle = 'rgb(47 116 128 / 0.09)'
  plan(pen, ISLANDS, PAGE.width / 2, PAGE.height / 2, 980)
  // The paper darkens towards the spine, which is on the right of even sides.
  const fold = pen.createLinearGradient(side % 2 ? 0 : PAGE.width, 0, side % 2 ? 150 : PAGE.width - 150, 0)
  fold.addColorStop(0, 'rgb(20 40 44 / 0.3)')
  fold.addColorStop(0.3, 'rgb(20 40 44 / 0.08)')
  fold.addColorStop(1, 'rgb(20 40 44 / 0)')
  pen.fillStyle = fold
  pen.fillRect(0, 0, PAGE.width, PAGE.height)
  return { canvas, pen }
}

function museumBlock(pen: Pen, id: MuseumId, slot: 0 | 1, progress: Progress, locale: Locale) {
  const copy = COPY[locale]
  const museum = MUSEUMS[id]
  const top = 66 + slot * FIELD.next
  const field = { x: FIELD.x, y: FIELD.y + slot * FIELD.next }
  const mark = progress.stamps[id]
  const note = progress.notes[id]

  type(pen, museum.name[locale], 72, top + 56, 62, { font: SERIF, weight: 600, wide: 790 })
  pen.fillStyle = INKS[museum.ink]
  pen.globalAlpha = 0.55
  plan(pen, PLANS[id], 918, top + 32, 72)
  pen.globalAlpha = 1
  pen.strokeStyle = HAIR
  pen.lineWidth = 2
  pen.beginPath()
  pen.moveTo(72, top + 92)
  pen.lineTo(952, top + 92)
  pen.stroke()

  pen.setLineDash([4, 13])
  pen.lineCap = 'round'
  pen.lineWidth = 4
  pen.beginPath()
  pen.roundRect(field.x - 224, field.y - 224, 448, 448, 26)
  pen.stroke()
  pen.setLineDash([])
  if (!mark) type(pen, copy.field, field.x, field.y + 9, 27, { color: SOFT, align: 'center' })

  // A speech bubble for notes, with its tail towards the stamp.
  const [left, right, high, low] = [568, 952, top + 148, top + 474]
  pen.beginPath()
  pen.roundRect(left, high, right - left, low - high, 34)
  pen.moveTo(left + 46, low)
  pen.quadraticCurveTo(left + 34, low + 44, left - 14, low + 62)
  pen.quadraticCurveTo(left + 62, low + 60, left + 104, low)
  pen.fillStyle = 'rgb(255 255 255 / 0.62)'
  pen.fill()
  pen.beginPath()
  pen.roundRect(left, high, right - left, low - high, 34)
  pen.strokeStyle = HAIR
  pen.lineWidth = 2
  pen.stroke()
  type(pen, copy.note, left + 34, high + 52, 26, { color: SOFT, weight: 600 })
  if (note) paragraph(pen, note, left + 34, high + 106, right - left - 64, 41, { font: SERIF, weight: 600, color: '#24407a' }, 1.12)
  else {
    pen.setLineDash([3, 10])
    pen.lineWidth = 3
    for (const y of [124, 184, 244]) {
      pen.beginPath()
      pen.moveTo(left + 34, high + y)
      pen.lineTo(right - 34, high + y)
      pen.stroke()
    }
    pen.setLineDash([])
  }
  if (mark) {
    type(pen, copy.stampedOn(formatDate(mark.at, locale)), right, low + 78, 25, { color: SOFT, align: 'right' })
    pen.save()
    pen.translate(field.x, field.y)
    drawImprint(pen, id, mark, PAGE.stamp)
    pen.restore()
  }
}

export const formatDate = (at: string, locale: Locale) => new Date(at).toLocaleDateString(locale === 'en' ? 'en-GB' : locale, { day: 'numeric', month: 'long', year: 'numeric' })

function howToPlay(pen: Pen, locale: Locale) {
  const copy = COPY[locale]
  type(pen, copy.how, 88, 214, 92, { font: SERIF, weight: 600 })
  let y = 390
  copy.steps.forEach((step, index) => {
    pen.fillStyle = INKS.green
    pen.beginPath()
    pen.arc(134, y - 14, 46, 0, Math.PI * 2)
    pen.fill()
    type(pen, String(index + 1), 134, y + 4, 52, { font: SERIF, weight: 600, color: '#eef4f2', align: 'center' })
    y = paragraph(pen, step, 218, y, 700, 45, { font: SERIF, weight: 600 }, 1.24) + 96
  })
}

function owner(pen: Pen, progress: Progress, locale: Locale) {
  const copy = COPY[locale]
  pen.fillStyle = pen.strokeStyle = INKS.green
  emblem(pen, 512, 392, 560)
  type(pen, copy.place, 512, 762, 31, { align: 'center', weight: 600, color: SOFT })
  type(pen, copy.cover.join(' '), 512, 850, 92, { font: SERIF, weight: 600, align: 'center' })
  const first = MUSEUM_IDS.flatMap((id) => progress.stamps[id]?.at ?? []).sort()[0]
  const rows = [[copy.owner, progress.name], [copy.begun, first ? formatDate(first, locale) : ''], [copy.total, copy.collected(stampCount(progress))]]
  rows.forEach(([label, value], index) => {
    const y = 982 + index * 106
    type(pen, label, 112, y, 27, { color: SOFT, weight: 600 })
    type(pen, value, 400, y + 2, 50, { font: SERIF, weight: 600, color: '#24407a', wide: 510 })
    pen.strokeStyle = HAIR
    pen.lineWidth = 2
    pen.beginPath()
    pen.moveTo(400, y + 22)
    pen.lineTo(912, y + 22)
    pen.stroke()
  })
  MUSEUM_IDS.forEach((id, index) => {
    const stamped = Boolean(progress.stamps[id])
    pen.globalAlpha = stamped ? 0.95 : 0.2
    pen.fillStyle = stamped ? INKS[MUSEUMS[id].ink] : INK
    plan(pen, PLANS[id], 112 + 33 + index * 66.8, 1318, 46)
  })
  pen.globalAlpha = 1
}

const seals = new Map<Locale, HTMLCanvasElement>()

/** The closing seal, pressed when all twelve stamps are in. */
function seal(locale: Locale) {
  const known = seals.get(locale)
  if (known) return known
  const canvas = blankCanvas(STAMP_SIZE)
  const pen = canvas.getContext('2d')!
  pen.translate(STAMP_SIZE / 2, STAMP_SIZE / 2)
  pen.fillStyle = pen.strokeStyle = INKS.red
  pen.beginPath()
  Array.from({ length: 48 }, (_, index) => index).forEach((index) => {
    const angle = index / 48 * Math.PI * 2
    const radius = index % 2 ? 250 : 232
    pen.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  })
  pen.closePath()
  pen.fill()
  pen.globalCompositeOperation = 'destination-out'
  pen.beginPath()
  pen.arc(0, 0, 216, 0, Math.PI * 2)
  pen.fill()
  pen.globalCompositeOperation = 'source-over'
  rim(pen, COPY[locale].sealTop, 184, 29)
  rim(pen, COPY[locale].sealBottom, 185, 29, true)
  emblem(pen, 0, 0, 316)
  seals.set(locale, canvas)
  return canvas
}

function closing(pen: Pen, progress: Progress, locale: Locale) {
  const copy = COPY[locale]
  const complete = stampCount(progress) === 12
  if (complete) {
    pen.save()
    pen.translate(512, 600)
    pen.rotate(-0.14)
    pen.globalAlpha = 0.92
    pen.globalCompositeOperation = 'multiply'
    pen.drawImage(seal(locale), -360, -360, 720, 720)
    pen.restore()
    type(pen, copy.complete, 512, 1130, 88, { font: SERIF, weight: 600, align: 'center' })
    if (progress.name) type(pen, progress.name, 512, 1210, 54, { font: SERIF, weight: 600, align: 'center', color: '#24407a' })
    return
  }
  pen.strokeStyle = HAIR
  pen.lineWidth = 4
  pen.setLineDash([4, 13])
  pen.lineCap = 'round'
  pen.beginPath()
  pen.arc(512, 600, 330, 0, Math.PI * 2)
  pen.stroke()
  pen.setLineDash([])
  paragraph(pen, copy.sealWait, 512, 578, 470, 34, { align: 'center', color: SOFT })
}

function about(pen: Pen, locale: Locale) {
  const copy = COPY[locale]
  type(pen, copy.about, 88, 214, 80, { font: SERIF, weight: 600, wide: 850 })
  const y = paragraph(pen, copy.fanMade, 88, 330, 840, 35, {}, 1.55)
  paragraph(pen, copy.mapCredit, 88, y + 40, 840, 35, {}, 1.55)
}

/** Draws one side of the open passport. */
export function drawSide(side: number, progress: Progress, locale: Locale) {
  const { canvas, pen } = paper(side)
  pen.translate(gutter(side), 0)
  if (side === 0) howToPlay(pen, locale)
  else if (side === 1) owner(pen, progress, locale)
  else if (side === 8) closing(pen, progress, locale)
  else if (side === 9) about(pen, locale)
  else {
    const [upper, lower] = MUSEUM_IDS.slice((side - 2) * 2)
    museumBlock(pen, upper, 0, progress, locale)
    museumBlock(pen, lower, 1, progress, locale)
    type(pen, String(side + 1), side % 2 ? 952 : 72, 1398, 26, { align: side % 2 ? 'right' : 'left', color: SOFT, weight: 600 })
  }
  return canvas
}

/** Dark green cloth with gold foil: the colours, and a mask that tells where the foil is. */
export function drawCover(locale: Locale) {
  const copy = COPY[locale]
  const color = blankCanvas(PAGE.width, PAGE.height)
  const foil = blankCanvas(PAGE.width / 2, PAGE.height / 2)
  const cloth = color.getContext('2d')!
  const mask = foil.getContext('2d')!
  cloth.fillStyle = '#1c4636'
  cloth.fillRect(0, 0, PAGE.width, PAGE.height)
  const random = seeded(31)
  for (let index = 0; index < 5200; index += 1) {
    cloth.fillStyle = random() > 0.5 ? 'rgb(255 255 255 / 0.035)' : 'rgb(0 0 0 / 0.07)'
    if (random() > 0.5) cloth.fillRect(random() * PAGE.width, random() * PAGE.height, 26 + random() * 40, 2)
    else cloth.fillRect(random() * PAGE.width, random() * PAGE.height, 2, 26 + random() * 40)
  }
  mask.fillStyle = '#000'
  mask.fillRect(0, 0, foil.width, foil.height)
  mask.scale(0.5, 0.5)
  for (const [pen, tone] of [[cloth, GOLD], [mask, '#fff']] as const) {
    pen.fillStyle = pen.strokeStyle = tone
    emblem(pen, 512, 640, 640)
    type(pen, copy.cover.join(' '), 512, 206, 104, { font: SERIF, weight: 600, color: tone, align: 'center' })
    type(pen, copy.place, 512, 1120, 40, { weight: 600, color: tone, align: 'center', spacing: 1.5 })
    type(pen, copy.coverFoot, 512, 1318, 48, { font: SERIF, weight: 600, color: tone, align: 'center' })
    pen.lineWidth = 4
    pen.strokeStyle = tone
    pen.beginPath()
    pen.roundRect(46, 46, PAGE.width - 92, PAGE.height - 92, 26)
    pen.stroke()
  }
  return { color, foil }
}

/** One picture of all collected stamps, made to be shared. */
export function drawPicture(progress: Progress, locale: Locale) {
  const copy = COPY[locale]
  const canvas = blankCanvas(1080, 1350)
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#12281f'
  pen.fillRect(0, 0, 1080, 1350)
  pen.save()
  pen.beginPath()
  pen.roundRect(44, 44, 992, 1262, 28)
  pen.clip()
  pen.drawImage(paper(9).canvas, 0, 0, 1080, 1512)
  pen.restore()
  type(pen, copy.cover.join(' '), 92, 146, 78, { font: SERIF, weight: 600 })
  type(pen, copy.place, 94, 192, 26, { weight: 600, color: SOFT })
  type(pen, copy.collected(stampCount(progress)), 988, 192, 26, { weight: 600, color: SOFT, align: 'right' })
  if (progress.name) type(pen, progress.name, 988, 142, 52, { font: SERIF, weight: 600, color: '#24407a', align: 'right', wide: 420 })
  MUSEUM_IDS.forEach((id, index) => {
    const [x, y] = [222 + index % 3 * 318, 352 + Math.floor(index / 3) * 254]
    const mark = progress.stamps[id]
    pen.save()
    pen.translate(x, y)
    if (mark) drawImprint(pen, id, { ...mark, x: 0, y: 0 }, 236)
    else {
      pen.globalAlpha = 0.16
      pen.fillStyle = INK
      plan(pen, PLANS[id], 0, 0, 96)
    }
    pen.restore()
  })
  type(pen, copy.coverFoot, 92, 1268, 34, { font: SERIF, weight: 600 })
  type(pen, window.location.host + window.location.pathname.replace(/\/$/, ''), 988, 1266, 24, { weight: 600, color: SOFT, align: 'right' })
  return canvas
}

/** Label on top of the stamp tool: the same print, without ink effects. */
export const stampLabel = (id: MuseumId) => stampSheet(id)
