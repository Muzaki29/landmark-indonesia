import { inkAfter, PRESS, type StampMark } from './game'
import { MUSEUMS, type InkColor, type MuseumId } from './museums'
import { seeded } from './kit'

/** Every stamp is drawn on this square, with the origin in the middle. */
export const STAMP_SIZE = 512
export const INKS: Record<InkColor, string> = { blue: '#274b9a', red: '#b3362d', green: '#2c6949', violet: '#673a85' }
export const SANS = 'Manrope, system-ui, sans-serif'
export const SERIF = '"Cormorant Garamond", Georgia, serif'

export type Pen = CanvasRenderingContext2D
type Spot = readonly [x: number, y: number]
const TAU = Math.PI * 2

export function blankCanvas(width: number, height = width) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/* Small drawing kit: everything is one colour of ink, and `cut` takes ink away again. */

function circle(pen: Pen, radius: number, width: number, x = 0, y = 0) {
  pen.lineWidth = width
  pen.beginPath()
  pen.arc(x, y, radius, 0, TAU)
  pen.stroke()
}

function disc(pen: Pen, radius: number, x = 0, y = 0) {
  pen.beginPath()
  pen.arc(x, y, radius, 0, TAU)
  pen.fill()
}

function trace(pen: Pen, spots: readonly Spot[], closed = true) {
  pen.beginPath()
  spots.forEach(([x, y]) => pen.lineTo(x, y))
  if (closed) pen.closePath()
}

function shape(pen: Pen, spots: readonly Spot[]) {
  trace(pen, spots)
  pen.fill()
}

function outline(pen: Pen, width: number, spots: readonly Spot[]) {
  pen.lineWidth = width
  trace(pen, spots)
  pen.stroke()
}

function line(pen: Pen, width: number, ...spots: readonly Spot[]) {
  pen.lineWidth = width
  trace(pen, spots, false)
  pen.stroke()
}

function curve(pen: Pen, width: number, from: Spot, bend: Spot, to: Spot) {
  pen.lineWidth = width
  pen.beginPath()
  pen.moveTo(...from)
  pen.quadraticCurveTo(...bend, ...to)
  pen.stroke()
}

function oval(pen: Pen, x: number, y: number, rx: number, ry: number, turn = 0, width = 0, from = 0, to = TAU) {
  pen.beginPath()
  pen.ellipse(x, y, rx, ry, turn, from, to)
  if (!width) return pen.fill()
  pen.lineWidth = width
  pen.stroke()
}

function cut(pen: Pen, draw: () => void) {
  pen.save()
  pen.globalCompositeOperation = 'destination-out'
  draw()
  pen.restore()
}

const scaled = (spots: readonly Spot[], factor: number): Spot[] => spots.map(([x, y]) => [x * factor, y * factor])
const mirrored = (spots: readonly Spot[]): Spot[] => [...spots, ...[...spots].reverse().map(([x, y]) => [-x, y] as const)]
const corners = (count: number, radius: number, turn = -Math.PI / 2): Spot[] => Array.from({ length: count }, (_, index) => {
  const angle = turn + index / count * TAU
  return [Math.cos(angle) * radius, Math.sin(angle) * radius]
})
const star = (points: number, outer: number, inner: number, turn = -Math.PI / 2): Spot[] => corners(points * 2, 1, turn)
  .map(([x, y], index) => index % 2 ? [x * inner, y * inner] : [x * outer, y * outer])

function words(pen: Pen, text: string, y: number, size: number, spacing = 0.09) {
  pen.font = `600 ${size}px ${SANS}`
  pen.textBaseline = 'middle'
  pen.textAlign = 'left'
  const widths = [...text].map((letter) => pen.measureText(letter).width + size * spacing)
  let x = (size * spacing - widths.reduce((sum, width) => sum + width, 0)) / 2
  ;[...text].forEach((letter, index) => {
    pen.fillText(letter, x, y)
    x += widths[index]
  })
}

/** Text along a circle, reading left to right over the top or along the bottom. */
export function rim(pen: Pen, text: string, radius: number, size: number, below = false, spacing = 0.13) {
  pen.font = `600 ${size}px ${SANS}`
  pen.textBaseline = 'middle'
  pen.textAlign = 'center'
  const widths = [...text].map((letter) => pen.measureText(letter).width + size * spacing)
  let along = -widths.reduce((sum, width) => sum + width, 0) / 2
  ;[...text].forEach((letter, index) => {
    const angle = (along + widths[index] / 2) / radius
    pen.save()
    pen.rotate(below ? -angle : angle)
    pen.fillText(letter, 0, below ? radius : -radius)
    pen.restore()
    along += widths[index]
  })
}

/* The twelve stamps. They are our own drawings of the buildings, not copies of the stamps in the museums. */

const ART: Record<MuseumId, (pen: Pen) => void> = {
  penerangan(pen) {
    circle(pen, 238, 8)
    circle(pen, 182, 4)
    rim(pen, 'MUSEUM PENERANGAN', 209, 34)
    rim(pen, 'TMII JAKARTA', 210, 25, true)
    for (const x of [-210, 210]) shape(pen, star(5, 13, 5.5).map(([sx, sy]) => [sx + x, sy + 8]))
    pen.save()
    pen.translate(0, 16)
    shape(pen, star(5, 160, 72))
    for (const radius of [46, 68, 90]) {
      oval(pen, 0, -122, radius, radius, 0, 8, -0.62, 0.5)
      oval(pen, 0, -122, radius, radius, 0, 8, Math.PI - 0.5, Math.PI + 0.62)
    }
    cut(pen, () => {
      line(pen, 6, [0, -126], [0, -44])
      pen.fillRect(-32, -30, 64, 78)
      oval(pen, 0, -32, 42, 11)
      oval(pen, 0, 48, 32, 9)
    })
    for (const y of [-6, 16, 38]) curve(pen, 5, [-31, y], [0, y + 11], [31, y])
    pen.restore()
  },

  hakka(pen) {
    circle(pen, 239, 7)
    circle(pen, 186, 7)
    corners(64, 1).forEach(([x, y]) => line(pen, 5, [x * 190, y * 190], [x * 236, y * 236]))
    rim(pen, 'MUSEUM HAKKA', 157, 34)
    rim(pen, 'TMII JAKARTA', 158, 24, true)
    // The round house, seen a little from above.
    pen.beginPath()
    pen.ellipse(0, -16, 112, 44, 0, Math.PI, 0, true)
    pen.lineTo(112, 34)
    pen.ellipse(0, 34, 112, 40, 0, 0, Math.PI)
    pen.closePath()
    pen.fill()
    cut(pen, () => {
      for (let index = -4; index <= 4; index += 1) {
        const x = Math.sin(index * 0.33) * 106
        const y = Math.cos(index * 0.33) * 40
        if (index) pen.fillRect(x - 5, y - 4 - 18, 10, 13)
        if (index) pen.fillRect(x - 5, y + 8, 10, 13)
      }
      pen.beginPath()
      pen.arc(0, 40, 14, Math.PI, 0)
      pen.lineTo(14, 80)
      pen.lineTo(-14, 80)
      pen.fill()
      oval(pen, 0, -16, 124, 50)
    })
    oval(pen, 0, -18, 122, 48, 0, 7)
    oval(pen, 0, -26, 56, 19, 0, 7)
    corners(40, 1).forEach(([x, y]) => line(pen, 3.5, [x * 58, -26 + y * 20], [x * 119, -18 + y * 46]))
  },

  keprajuritan(pen) {
    const crest = mirrored([[24, -236], [24, -212], [72, -212], [72, -236], [120, -236], [120, -212], [168, -212], [168, -236], [214, -236], [214, 30], [196, 104], [150, 164], [80, 212], [0, 242]])
    outline(pen, 9, crest)
    outline(pen, 4, scaled(crest, 0.92).map(([x, y]) => [x, Math.max(y, -196)]))
    words(pen, 'MUSEUM', -166, 31)
    // Two towers, the wall and its gate.
    pen.fillRect(-150, -112, 300, 98)
    for (const x of [-150, 92]) {
      pen.fillRect(x, -130, 58, 116)
      for (const merlon of [0, 21, 42]) pen.fillRect(x + merlon, -142, 16, 14)
    }
    cut(pen, () => {
      for (let x = -84; x < 90; x += 28) pen.fillRect(x, -114, 13, 13)
      for (const x of [-121, 121]) pen.fillRect(x - 5, -104, 10, 26)
      pen.beginPath()
      pen.arc(0, -46, 27, Math.PI, 0)
      pen.lineTo(27, -14)
      pen.lineTo(-27, -14)
      pen.fill()
      for (const y of [-84, -62, -40]) {
        line(pen, 3, [-88, y], [-34, y])
        line(pen, 3, [34, y], [88, y])
      }
    })
    line(pen, 5, [0, -112], [0, -152])
    shape(pen, [[0, -152], [36, -142], [0, -131]])
    pen.fillRect(-190, 4, 380, 56)
    cut(pen, () => words(pen, 'KEPRAJURITAN', 34, 38, 0.06))
    // A Pinisi with two masts.
    shape(pen, [[-88, 146], [96, 140], [66, 174], [-58, 174]])
    line(pen, 5, [-22, 146], [-22, 76])
    line(pen, 5, [32, 144], [32, 84])
    shape(pen, [[-28, 80], [-28, 138], [-78, 138]])
    shape(pen, [[-16, 80], [22, 138], [-16, 138]])
    shape(pen, [[38, 88], [84, 134], [38, 134]])
    for (const [y, half] of [[186, 78], [200, 46]]) curve(pen, 5, [-half, y], [0, y + 12], [half, y])
  },

  listrik(pen) {
    outline(pen, 9, corners(6, 242))
    outline(pen, 4, corners(6, 220))
    oval(pen, 0, -26, 172, 48, 0.42, 6)
    oval(pen, 0, -26, 172, 48, -0.42, 6)
    for (const [x, y] of [[-157, -96], [157, 44], [157, -96]] as const) disc(pen, 13, x, y)
    const dome = (x: number, radius: number, base: number) => {
      cut(pen, () => { disc(pen, radius + 10, x, base); pen.fillRect(x - radius - 10, base, radius * 2 + 20, 30) })
      pen.beginPath()
      pen.arc(x, base, radius, Math.PI, 0)
      pen.fill()
      pen.fillRect(x - radius - 5, base + 7, radius * 2 + 10, 15)
      cut(pen, () => { for (const share of [0.36, 0.74]) oval(pen, x, base, radius * share, radius, 0, 4, Math.PI, TAU) })
    }
    dome(112, 48, 48)
    dome(-14, 98, 48)
    const bolt: Spot[] = [[10, -58], [-46, 10], [-14, 10], [-34, 60], [30, -14], [-4, -14]]
    cut(pen, () => { shape(pen, bolt); outline(pen, 12, bolt) })
    shape(pen, bolt)
    words(pen, 'MUSEUM LISTRIK', 102, 34, 0.05)
    words(pen, 'TMII JAKARTA', 142, 23)
  },

  pusaka(pen) {
    pen.translate(0, 12)
    outline(pen, 9, corners(5, 246))
    outline(pen, 4, corners(5, 220))
    corners(5, 206).forEach(([x, y]) => line(pen, 3, [x * 0.4, y * 0.4 - 6], [x, y]))
    outline(pen, 3, corners(5, 132))
    // A kris with seven waves, point up.
    const edge = (side: number): Spot[] => Array.from({ length: 41 }, (_, index) => {
      const share = index / 40
      return [Math.sin(share * Math.PI * 7) * 9 * (1 - share * 0.45) + side * (22 * (1 - share) ** 0.75 + 1), 56 - share * 246]
    })
    const blade = [...edge(-1), ...edge(1).reverse()]
    cut(pen, () => { shape(pen, blade); outline(pen, 22, blade); pen.fillRect(-84, 38, 168, 100) })
    shape(pen, blade)
    cut(pen, () => line(pen, 3.5, ...Array.from({ length: 34 }, (_, index): Spot => {
      const share = index / 40
      return [Math.sin(share * Math.PI * 7) * 9 * (1 - share * 0.45), 50 - share * 246]
    })))
    shape(pen, [[-66, 46], [-28, 52], [34, 52], [52, 60], [34, 70], [-34, 70], [-58, 62]])
    pen.lineWidth = 21
    pen.lineCap = 'round'
    pen.beginPath()
    pen.moveTo(0, 80)
    pen.bezierCurveTo(-4, 100, 8, 108, 26, 116)
    pen.stroke()
    cut(pen, () => pen.fillRect(-140, 132, 280, 46))
    words(pen, 'MUSEUM PUSAKA', 156, 29, 0.05)
  },

  indonesia(pen) {
    const frame = (inset: number): Spot[] => {
      const [w, h, step] = [212 - inset, 240 - inset, 22]
      return mirrored([[0, -h], [w - step * 2, -h], [w - step * 2, step - h], [w - step, step - h], [w - step, step * 2 - h], [w, step * 2 - h], [w, h - step * 2], [w - step, h - step * 2], [w - step, h - step], [w - step * 2, h - step], [w - step * 2, h], [0, h]])
    }
    outline(pen, 9, frame(0))
    outline(pen, 4, frame(18))
    // The Tree of Life inside a leaf-shaped gunungan.
    pen.lineWidth = 7
    pen.beginPath()
    pen.moveTo(0, -206)
    pen.bezierCurveTo(24, -150, 124, -120, 124, -28)
    pen.quadraticCurveTo(124, 22, 74, 30)
    pen.lineTo(-74, 30)
    pen.quadraticCurveTo(-124, 22, -124, -28)
    pen.bezierCurveTo(-124, -120, -24, -150, 0, -206)
    pen.stroke()
    pen.lineCap = 'round'
    line(pen, 13, [0, 28], [0, -60])
    line(pen, 8, [0, -60], [0, -140])
    for (const side of [-1, 1]) {
      for (const [y, reach, lift] of [[0, 88, 40], [-34, 82, 46], [-68, 60, 46], [-100, 34, 34]]) {
        curve(pen, 6, [0, y], [side * reach * 0.72, y + 4], [side * reach, y - lift])
        disc(pen, 9.5, side * reach, y - lift)
        disc(pen, 7.5, side * reach * 0.62, y - lift * 0.86)
        disc(pen, 6.5, side * (reach + 11), y - lift + 22)
      }
    }
    disc(pen, 11, 0, -154)
    // Stacked Balinese roofs.
    for (const [y, half, high] of [[58, 78, 22], [94, 128, 26]]) {
      pen.beginPath()
      pen.moveTo(-half, y + high)
      pen.quadraticCurveTo(-half * 0.62, y + high * 0.66, -half * 0.5, y)
      pen.lineTo(half * 0.5, y)
      pen.quadraticCurveTo(half * 0.62, y + high * 0.66, half, y + high)
      pen.closePath()
      pen.fill()
    }
    for (const x of [-44, 0, 44]) pen.fillRect(x - 5, 80, 10, 14)
    pen.fillRect(-160, 134, 320, 48)
    cut(pen, () => words(pen, 'MUSEUM INDONESIA', 160, 29, 0.03))
    words(pen, 'TMII JAKARTA', 200, 19)
  },

  iptek(pen) {
    const teeth = Array.from({ length: 26 }, (_, index) => index / 26 * TAU).flatMap((angle): Spot[] => [
      [-0.072, 221], [-0.05, 243], [0.05, 243], [0.072, 221],
    ].map(([turn, radius]) => [Math.cos(angle + turn) * radius, Math.sin(angle + turn) * radius]))
    shape(pen, teeth)
    cut(pen, () => disc(pen, 206))
    circle(pen, 148, 4)
    rim(pen, 'INDONESIA SCIENCE CENTER', 176, 29, false, 0.08)
    rim(pen, 'TMII JAKARTA', 177, 23, true)
    oval(pen, 0, 6, 134, 46, 0.5, 5)
    oval(pen, 0, 6, 134, 46, -0.5, 5)
    disc(pen, 11, 117, 70)
    disc(pen, 11, -117, 70)
    const body: Spot[] = mirrored([[0, -58], [16, -52], [20, -34], [30, -30], [32, -8], [64, 2], [66, 20], [112, 38], [112, 48], [104, 50], [104, 78], [0, 78]])
    cut(pen, () => { shape(pen, body); outline(pen, 16, body) })
    shape(pen, body)
    cut(pen, () => {
      pen.fillRect(-94, 56, 188, 11)
      line(pen, 4, [-64, 21], [64, 21])
      line(pen, 4, [-30, -8], [30, -8])
      line(pen, 4, [-19, -32], [19, -32])
    })
    for (const x of [-60, -30, 0, 30, 60]) pen.fillRect(x - 3, 56, 6, 11)
    line(pen, 6, [0, -56], [0, -84])
    disc(pen, 17, 0, -98)
    for (const side of [-1, 1]) {
      line(pen, 5, [side * 24, -104], [side * 40, -116], [side * 44, -100], [side * 62, -110])
      line(pen, 5, [side * 22, -88], [side * 36, -82], [side * 42, -92])
    }
  },

  batik(pen) {
    const petals = (x: number, y: number, size: number) => {
      for (let index = 0; index < 4; index += 1) {
        const angle = Math.PI / 4 + index * Math.PI / 2
        oval(pen, x + Math.cos(angle) * size * 0.5, y + Math.sin(angle) * size * 0.5, size * 0.47, size * 0.27, angle)
      }
    }
    pen.lineWidth = 9
    pen.strokeRect(-234, -234, 468, 468)
    for (let index = 0; index < 9; index += 1) {
      const along = -204 + index * 51
      for (const [x, y] of [[along, -204], [along, 204], [-204, along], [204, along]]) petals(x, y, 24)
    }
    pen.lineWidth = 4
    pen.strokeRect(-174, -174, 348, 348)
    words(pen, 'MUSEUM BATIK', -137, 36, 0.05)
    words(pen, 'TMII JAKARTA', 144, 24)
    petals(0, 2, 124)
    cut(pen, () => {
      for (let index = 0; index < 4; index += 1) {
        const angle = Math.PI / 4 + index * Math.PI / 2
        const at = (away: number): Spot => [Math.cos(angle) * away, 2 + Math.sin(angle) * away]
        oval(pen, ...at(62), 40, 19, angle, 5)
        for (const away of [44, 62, 80]) disc(pen, 5, ...at(away))
      }
    })
    shape(pen, corners(4, 13).map(([x, y]) => [x, y + 2]))
    for (const [x, y] of [[0, -84], [0, 88], [-86, 2], [86, 2]]) petals(x, y, 24)
  },

  transportasi(pen) {
    circle(pen, 238, 9)
    circle(pen, 181, 4)
    rim(pen, 'MUSEUM TRANSPORTASI', 209, 33, false, 0.1)
    rim(pen, 'TMII JAKARTA', 210, 25, true)
    for (const x of [-210, 210]) { circle(pen, 11, 4, x, 14); disc(pen, 4, x, 14) }
    // A plane above a steam engine.
    pen.save()
    pen.translate(26, -118)
    pen.rotate(-0.16)
    pen.beginPath()
    pen.moveTo(-92, 2)
    pen.quadraticCurveTo(-78, -13, -50, -13)
    pen.lineTo(72, -13)
    pen.lineTo(94, -40)
    pen.lineTo(108, -40)
    pen.lineTo(98, 6)
    pen.quadraticCurveTo(0, 18, -70, 13)
    pen.closePath()
    pen.fill()
    shape(pen, [[-22, 6], [22, 6], [64, 42], [44, 44]])
    shape(pen, [[6, -12], [28, -12], [48, -34], [38, -35]])
    cut(pen, () => { for (let x = -50; x < 66; x += 15) disc(pen, 3.4, x, -4) })
    pen.restore()
    pen.fillRect(-92, -8, 128, 46)
    pen.fillRect(36, -42, 66, 80)
    pen.fillRect(28, -54, 84, 13)
    pen.fillRect(-76, -46, 18, 40)
    pen.fillRect(-82, -54, 30, 11)
    disc(pen, 15, -22, -10)
    pen.fillRect(-110, 34, 222, 13)
    shape(pen, [[-110, 40], [-134, 70], [-104, 70]])
    cut(pen, () => {
      pen.fillRect(50, -28, 38, 28)
      line(pen, 4, [-60, -6], [-60, 36])
      line(pen, 4, [2, -6], [2, 36])
    })
    for (const x of [-66, -6, 66]) {
      cut(pen, () => disc(pen, 33, x, 62))
      circle(pen, 25, 8, x, 62)
      corners(8, 24).forEach(([sx, sy]) => line(pen, 3.5, [x, 62], [x + sx, 62 + sy]))
      disc(pen, 7, x, 62)
    }
    line(pen, 7, [-66, 68], [66, 68])
    line(pen, 7, [-142, 96], [142, 96])
    for (let x = -120; x <= 120; x += 30) pen.fillRect(x - 6, 100, 12, 9)
    for (const [x, y, radius] of [[-90, -66, 8], [-107, -76, 11], [-130, -74, 9]]) circle(pen, radius, 6, x, y)
  },

  damkar(pen) {
    const crest = (grow: number) => {
      pen.beginPath()
      pen.moveTo(0, -240 * grow)
      pen.quadraticCurveTo(-54 * grow, -194 * grow, -120 * grow, -204 * grow)
      pen.lineTo(-176 * grow, -236 * grow)
      pen.quadraticCurveTo(-232 * grow, -120 * grow, -208 * grow, 20 * grow)
      pen.quadraticCurveTo(-176 * grow, 178 * grow, 0, 246 * grow)
      pen.quadraticCurveTo(176 * grow, 178 * grow, 208 * grow, 20 * grow)
      pen.quadraticCurveTo(232 * grow, -120 * grow, 176 * grow, -236 * grow)
      pen.lineTo(120 * grow, -204 * grow)
      pen.quadraticCurveTo(54 * grow, -194 * grow, 0, -240 * grow)
      pen.closePath()
    }
    pen.lineWidth = 9
    crest(1)
    pen.stroke()
    pen.lineWidth = 4
    crest(0.915)
    pen.stroke()
    words(pen, 'MUSEUM', -152, 29)
    words(pen, 'PEMADAM', -108, 48, 0.05)
    words(pen, 'KEBAKARAN', -62, 38, 0.05)
    // The truck, ladder up.
    pen.fillRect(-140, 24, 176, 58)
    shape(pen, [[44, 2], [104, 2], [136, 44], [136, 82], [44, 82]])
    cut(pen, () => {
      shape(pen, [[78, 14], [98, 14], [116, 42], [78, 42]])
      for (const x of [-126, -84, -42]) pen.fillRect(x, 36, 30, 22)
      line(pen, 4, [-140, 68], [136, 68])
    })
    pen.fillRect(58, -10, 26, 13)
    line(pen, 6, [-132, 16], [30, -30])
    line(pen, 6, [-126, 2], [22, -40])
    for (let index = 1; index < 8; index += 1) line(pen, 4, [-130 + index * 19.6, 15 - index * 5.5], [-126 + index * 18.5, 2 - index * 5.25])
    for (const x of [-94, 88]) {
      cut(pen, () => disc(pen, 31, x, 84))
      disc(pen, 24, x, 84)
      cut(pen, () => disc(pen, 9, x, 84))
    }
    pen.beginPath()
    pen.moveTo(4, 112)
    pen.bezierCurveTo(12, 140, 50, 150, 40, 188)
    pen.bezierCurveTo(34, 212, -30, 214, -38, 186)
    pen.bezierCurveTo(-44, 164, -22, 160, -20, 142)
    pen.bezierCurveTo(-8, 150, -6, 158, -6, 166)
    pen.bezierCurveTo(8, 154, 6, 128, 4, 112)
    pen.fill()
    cut(pen, () => oval(pen, 2, 192, 12, 15))
  },

  prangko(pen) {
    const [w, h] = [196, 240]
    pen.fillRect(-w, -h, w * 2, h * 2)
    cut(pen, () => {
      for (let step = 0; step <= 12; step += 1) for (const x of [-w, w]) disc(pen, 12, x, -h + step * 40)
      for (let step = 0; step <= 10; step += 1) for (const y of [-h, h]) disc(pen, 12, -w + step * 39.2, y)
      pen.fillRect(-w + 24, -h + 24, w * 2 - 48, h * 2 - 48)
    })
    pen.lineWidth = 4
    pen.strokeRect(-w + 36, -h + 36, w * 2 - 72, h * 2 - 72)
    // A globe with a dove on top that carries a letter.
    pen.save()
    pen.translate(0, 34)
    circle(pen, 88, 7)
    for (const reach of [30, 64]) oval(pen, 0, 0, reach, 88, 0, 4)
    line(pen, 4, [0, -88], [0, 88])
    for (const y of [-46, 0, 46]) {
      const half = Math.sqrt(88 ** 2 - y ** 2)
      line(pen, 4, [-half, y], [half, y])
    }
    pen.restore()
    const dove = () => {
      pen.beginPath()
      pen.moveTo(-104, -98)
      pen.quadraticCurveTo(-60, -112, -30, -92)
      pen.quadraticCurveTo(-52, -146, -112, -172)
      pen.quadraticCurveTo(-30, -178, 14, -122)
      pen.quadraticCurveTo(22, -168, 66, -188)
      pen.quadraticCurveTo(70, -140, 50, -112)
      pen.quadraticCurveTo(62, -122, 76, -118)
      pen.quadraticCurveTo(84, -114, 98, -106)
      pen.quadraticCurveTo(80, -102, 74, -92)
      pen.quadraticCurveTo(36, -52, -24, -70)
      pen.quadraticCurveTo(-64, -72, -104, -98)
      pen.closePath()
    }
    cut(pen, () => { dove(); pen.fill(); pen.lineWidth = 14; pen.stroke() })
    dove()
    pen.fill()
    cut(pen, () => { disc(pen, 3.6, 74, -110); curve(pen, 4, [-24, -96], [6, -88], [18, -116]) })
    cut(pen, () => pen.fillRect(88, -104, 52, 38))
    pen.lineWidth = 5
    pen.strokeRect(92, -98, 42, 28)
    line(pen, 4, [92, -98], [113, -82], [134, -98])
    cut(pen, () => pen.fillRect(-150, 138, 300, 54))
    words(pen, 'MUSEUM PRANGKO', 152, 31, 0.03)
    words(pen, 'TMII JAKARTA', 184, 21)
  },

  istiqlal(pen) {
    const points = star(8, 243, 186)
    outline(pen, 9, points)
    outline(pen, 4, scaled(points, 0.915))
    circle(pen, 156, 4)
    rim(pen, 'BAYT AL-QUR’AN', 131, 31, false, 0.08)
    rim(pen, 'MUSEUM ISTIQLAL', 132, 27, true, 0.08)
    for (const x of [-131, 131]) shape(pen, corners(4, 8).map(([sx, sy]) => [sx + x, sy]))
    // An open book on its folding stand.
    for (const side of [-1, 1]) {
      pen.beginPath()
      pen.moveTo(0, -20)
      pen.bezierCurveTo(side * 26, -46, side * 62, -44, side * 88, -34)
      pen.lineTo(side * 88, 18)
      pen.bezierCurveTo(side * 62, 8, side * 26, 8, 0, 32)
      pen.closePath()
      pen.fill()
      cut(pen, () => {
        for (const y of [0, 14, 28]) {
          pen.lineWidth = 4
          pen.beginPath()
          pen.moveTo(side * 14, -14 + y)
          pen.bezierCurveTo(side * 34, -30 + y, side * 58, -28 + y, side * 76, -22 + y)
          pen.stroke()
        }
      })
      shape(pen, [[side * 74, 14], [side * 92, 24], [side * -46, 90], [side * -64, 90]])
    }
    cut(pen, () => line(pen, 5, [0, -20], [0, 34]))
    corners(24, 1).filter(([, y]) => y < -0.5).forEach(([x, y], index) => line(pen, 5, [x * 62, y * 62 + 4], [x * (index % 2 ? 78 : 92), y * (index % 2 ? 78 : 92) + 4]))
  },
}

const sheets = new Map<MuseumId, HTMLCanvasElement>()

/** A clean print of one stamp. Fonts must be loaded before the first call. */
export function stampSheet(id: MuseumId) {
  const known = sheets.get(id)
  if (known) return known
  const canvas = blankCanvas(STAMP_SIZE)
  const pen = canvas.getContext('2d')!
  pen.translate(STAMP_SIZE / 2, STAMP_SIZE / 2)
  pen.fillStyle = pen.strokeStyle = INKS[MUSEUMS[id].ink]
  pen.lineJoin = 'round'
  ART[id](pen)
  sheets.set(id, canvas)
  return canvas
}

/** Specks where the rubber did not touch the paper; `cover` is the share of the surface they take. */
function specks(seed: number, cover: number, coarse: number) {
  const random = seeded(seed)
  const canvas = blankCanvas(STAMP_SIZE)
  const pen = canvas.getContext('2d')!
  const pixels = pen.createImageData(STAMP_SIZE, STAMP_SIZE)
  const cells = Math.ceil(STAMP_SIZE / coarse) + 2
  const cloud = Array.from({ length: cells * cells }, random)
  for (let y = 0; y < STAMP_SIZE; y += 1) {
    for (let x = 0; x < STAMP_SIZE; x += 1) {
      const [gx, gy] = [Math.floor(x / coarse), Math.floor(y / coarse)]
      const [fx, fy] = [x / coarse - gx, y / coarse - gy]
      const at = (dx: number, dy: number) => cloud[(gy + dy) * cells + gx + dx]
      const soft = (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
      const value = soft * 0.62 + random() * 0.38
      pixels.data[(y * STAMP_SIZE + x) * 4 + 3] = Math.max(0, Math.min(255, (cover + 0.14 - value) / 0.14 * 200))
    }
  }
  pen.putImageData(pixels, 0, 0)
  return canvas
}

const prints = new Map<MuseumId, { of: string; canvas: HTMLCanvasElement }>()

/** The print as it comes out for this press: too short stays pale, too long runs. */
function printOf(id: MuseumId, { press, slip, x, y }: StampMark, size: number) {
  // A page is drawn again for every letter of a note, so this slow part is kept.
  const of = [press, ...slip, x, y, size].join()
  const known = prints.get(id)
  if (known?.of === of) return known.canvas
  const canvas = blankCanvas(STAMP_SIZE)
  const layer = canvas.getContext('2d')!
  const sheet = stampSheet(id)
  const ink = inkAfter(press)
  const seed = Math.round(Math.abs(x * 31 + y * 17 + press)) + id.length
  const wet = ink === 'blot' ? Math.min(1, (press - PRESS.blot) / (PRESS.full - PRESS.blot)) : 0
  if (wet) {
    layer.filter = `blur(${1 + wet * 1.4}px)`
    for (const [dx, dy] of corners(8, 2 + wet * 3.4)) layer.drawImage(sheet, dx, dy)
    layer.filter = 'none'
  }
  layer.drawImage(sheet, 0, 0)
  const away = Math.hypot(...slip)
  if (away > 3) {
    const steps = Math.min(14, Math.ceil(away / 3))
    layer.globalAlpha = 0.34
    for (let step = 1; step <= steps; step += 1) layer.drawImage(sheet, slip[0] / size * STAMP_SIZE * step / steps, slip[1] / size * STAMP_SIZE * step / steps)
    layer.globalAlpha = 1
  }
  layer.globalCompositeOperation = 'destination-out'
  if (ink === 'pale') {
    const missing = 0.62 - press / PRESS.crisp * 0.24
    layer.drawImage(specks(seed, missing, 74), 0, 0)
  } else layer.drawImage(specks(seed, wet ? 0.1 : 0.21, 46), 0, 0)
  prints.set(id, { of, canvas })
  return canvas
}

/** Draws a print around the origin. */
export function drawImprint(pen: Pen, id: MuseumId, mark: StampMark, size: number) {
  pen.save()
  pen.translate(mark.x, mark.y)
  pen.rotate(mark.turn * Math.PI / 180)
  pen.globalAlpha = inkAfter(mark.press) === 'pale' ? 0.72 : 0.92
  pen.globalCompositeOperation = 'multiply'
  pen.drawImage(printOf(id, mark, size), -size / 2, -size / 2, size, size)
  pen.restore()
}
