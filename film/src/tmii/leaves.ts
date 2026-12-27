import * as THREE from 'three'
import { lerp, random } from '../engine/shared'

/** Cells of the leaf picture: column and row on a sheet of 4 by 3. */
export const CELL = { twig: [0, 0], blade: [1, 0], feather: [2, 0], frond: [3, 0], clump: [0, 1], lace: [1, 1], shrub: [2, 1], tuft: [3, 1], clover: [0, 2] } as const
export type CellName = keyof typeof CELL

export interface LeafSheet { map: THREE.Texture; normal: THREE.Texture; mean: THREE.Color }

const S = 512, ROWS = 3, W = S * 4, H = S * ROWS

/**
 * Draws branches leaf by leaf, once in colour and once as the direction each
 * leaf half faces. Leaves at the back are drawn first and darker.
 */
export function drawLeaves(): LeafSheet {
  const canvas = () => {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d', { willReadFrequently: true })
    if (!g) throw new Error('2D canvas is not available')
    return g
  }
  const colour = canvas(), facing = canvas(), rnd = random(404), span = (a: number, b: number) => a + (b - a) * rnd()
  const green = (light: number, warm: number) => `rgb(${[lerp(62, 122, warm), lerp(92, 128, warm), lerp(34, 40, warm)].map((v) => Math.round(Math.min(255, v * light))).join()})`

  /** One leaf from its stalk at x, y. Angle 0 points up; `blunt` moves the widest part towards the tip. */
  const leaf = (x: number, y: number, angle: number, length: number, half: number, light: number, warm = rnd() * 0.5, blunt = 0.42, tilt = 0.55) => {
    const tx = span(-tilt, tilt), ty = span(-tilt, tilt), cos = Math.cos(angle), sin = Math.sin(angle)
    for (const g of [colour, facing]) {
      g.save()
      g.translate(x, y)
      g.rotate(angle)
      for (const side of [-1, 1]) {
        g.beginPath()
        g.moveTo(-side * 0.4, 0)
        g.bezierCurveTo(side * half * 1.25, -length * blunt * 0.62, side * half * 1.05, -length * (blunt + 0.34), 0, -length)
        g.lineTo(-side * 0.4, -length * 0.5)
        g.closePath()
        if (g === facing) {
          const a = side * 0.34 + tx, b = ty, nx = a * cos - b * sin, ny = a * sin + b * cos, l = Math.hypot(nx, ny, 1)
          g.fillStyle = `rgb(${[nx / l, ny / l, 1 / l].map((v) => Math.round((v * 0.5 + 0.5) * 255)).join()})`
        } else g.fillStyle = green(light * (side > 0 ? 1.08 : 0.92), warm)
        g.fill()
      }
      if (g === colour && length > 30) {
        g.strokeStyle = green(light * 1.35, Math.min(1, warm + 0.25))
        g.lineWidth = Math.max(0.8, half * 0.07)
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -length * 0.93); g.stroke()
        if (length > 90) {
          g.globalAlpha = 0.4
          g.lineWidth *= 0.6
          for (let i = 1; i < 8; i++) for (const side of [-1, 1]) { const v = -length * i / 9; g.beginPath(); g.moveTo(0, v); g.quadraticCurveTo(side * half * 0.5, v - length * 0.05, side * half * 0.85, v - length * 0.12); g.stroke() }
        }
      }
      g.restore()
    }
  }
  const stem = (pts: [number, number][], width: number, light = 0.8) => {
    for (const g of [colour, facing]) {
      g.strokeStyle = g === facing ? 'rgb(128,128,255)' : `rgb(${[96, 78, 50].map((v) => Math.round(v * light)).join()})`
      g.lineWidth = width
      g.lineCap = 'round'
      g.beginPath()
      pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y))
      g.stroke()
    }
  }
  /** A stalk with small leaves in pairs. */
  const feather = (x: number, y: number, angle: number, length: number, gap: number, leafLength: number, light: number, warm: number) => {
    const dx = Math.sin(angle), dy = -Math.cos(angle), n = Math.floor(length / gap)
    stem([[x, y], [x + dx * length, y + dy * length]], 1.3, light)
    for (let i = 1; i <= n; i++) for (const side of [-1, 1]) {
      const k = i / n, l = leafLength * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, k * 0.86 + 0.14)))
      leaf(x + dx * gap * i, y + dy * gap * i, angle + side * span(0.95, 1.25), l, l * 0.23, light * span(0.86, 1.12), warm, 0.45, 0.3)
    }
  }
  const cell = (name: CellName, draw: () => void) => {
    const [c, r] = CELL[name]
    for (const g of [colour, facing]) { g.save(); g.beginPath(); g.rect(c * S + 2, r * S + 2, S - 4, S - 4); g.clip(); g.translate(c * S, r * S) }
    draw()
    for (const g of [colour, facing]) g.restore()
  }

  cell('twig', () => {
    // Side shoots leave the stem left and right, each with a dozen leaves.
    const at = (t: number): [number, number] => [256 + Math.sin(t * 2.2) * 26, 508 - t * 370]
    const shoot = (x: number, y: number, angle: number, length: number, light: number) => {
      const n = 10
      stem([[x, y], [x + Math.sin(angle) * length, y - Math.cos(angle) * length]], 2, light)
      for (let i = 0; i <= n; i++) { const t = i / n, side = i % 2 ? 1 : -1; leaf(x + Math.sin(angle) * length * t, y - Math.cos(angle) * length * t, angle + side * lerp(1.15, 0.2, t) + span(-0.25, 0.25), span(66, 96), span(15, 21), light * span(0.84, 1.14)) }
    }
    for (const back of [true, false]) {
      if (!back) stem(Array.from({ length: 9 }, (_, i) => at(i / 8)), 4)
      for (let i = 0; i < 9; i++) { const t = back ? rnd() * 0.9 : (i + 0.4) / 9, [x, y] = at(t), side = i % 2 ? 1 : -1; shoot(x, y, side * lerp(1.3, 0.35, t) + span(-0.2, 0.2), span(120, 180) * lerp(1, 0.7, t), back ? span(0.52, 0.7) : span(0.84, 1.1)) }
    }
  })
  cell('blade', () => {
    // One leaflet of a palm that fills the cell: two halves folded along a pale rib, dry at the tip. Its outline comes from the model.
    for (let x = 0; x < S; x += 4) {
      const side = x < S / 2 ? -1 : 1, light = (side > 0 ? 1.12 : 0.88) * span(0.88, 1.1)
      const g = colour.createLinearGradient(0, S, 0, 0)
      g.addColorStop(0, green(light, 0.3)); g.addColorStop(0.75, green(light * 1.05, 0.45)); g.addColorStop(1, green(light * 1.15, 1))
      colour.fillStyle = g
      facing.fillStyle = `rgb(${128 + side * 52},128,232)`
      for (const c of [colour, facing]) c.fillRect(x, 0, 4, S)
    }
    stem([[256, 512], [256, 0]], 26, 1.9)
  })
  cell('feather', () => {
    for (const back of [true, false]) for (let i = 0; i < 8; i++) for (const side of [-1, 1]) {
      const t = i / 7, y = 498 - t * 360
      feather(256, y, side * lerp(1.3, 0.62, t) + span(-0.12, 0.12), lerp(215, 165, t) * span(0.9, 1.04), 10.5, 20, back ? span(0.5, 0.65) : span(0.85, 1.12), span(0.1, 0.5))
    }
    stem([[256, 508], [256, 120]], 4)
  })
  cell('frond', () => {
    // Lies on its side: stalk along the middle, leaflets lean towards the tip on the right.
    for (let i = 0; i < 78; i++) for (const side of [-1, 1]) {
      const t = i / 77, reach = 235 * Math.min(1, t * 5 + 0.25) * (1 - 0.72 * t ** 3), a = Math.PI / 2 + side * lerp(1.18, 0.5, t) * -1
      leaf(6 + t * 470, 256, side < 0 ? Math.PI / 2 - (Math.PI / 2 - (a - Math.PI / 2)) : a, reach * span(0.93, 1.04), 3.1, span(0.72, 1.15), span(0, 0.45), 0.3, 0.3)
    }
    stem([[0, 256], [500, 256]], 6, 1.3)
  })
  /** A mass of leaves with ragged edges, for trees too far away to show single twigs. Foliage in tiers is light above and dark below. */
  const mass = (n: number, each: (x: number, y: number, light: number) => void, tiers = 0) => {
    const bumps = Array.from({ length: 11 }, () => span(0.7, 1.05))
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, b = a / (Math.PI * 2) * 11, k = lerp(bumps[Math.floor(b) % 11], bumps[(Math.floor(b) + 1) % 11], b % 1), r = Math.sqrt(rnd()) * 236 * k, x = Math.cos(a) * r, y = Math.sin(a) * r
      const step = tiers ? ((y + Math.sin(x * 0.021 + 1) * 26 + 512) % tiers) / tiers : 0.35
      each(256 + x, 262 + y, lerp(0.5, 1.1, (i / n) ** 0.8) * lerp(1.14, 0.62, step))
    }
  }
  cell('clump', () => mass(900, (x, y, light) => leaf(x, y, Math.atan2(x - 256, 256 - y) + span(-1, 1), span(26, 40), span(7, 10), light, rnd() * 0.5, 0.45, 0.6), 118))
  cell('lace', () => mass(260, (x, y, light) => feather(x, y, Math.atan2(x - 256, 256 - y) * 0.5 + (x > 256 ? 0.9 : -0.9) + span(-0.6, 0.6), span(44, 70), 5.4, 9, light, span(0.1, 0.6)), 96))
  cell('shrub', () => mass(560, (x, y, light) => leaf(x, y, Math.atan2(x - 256, 256 - y) + span(-1.1, 1.1), span(28, 42), span(8, 11), light, rnd() * 0.6)))
  cell('tuft', () => {
    for (let i = 0; i < 74; i++) {
      const x = 256 + span(-150, 150), h = span(170, 470) * (1 - Math.abs(x - 256) / 330), bend = span(-90, 90) + (x - 256) * 0.35, light = span(0.6, 1.25) * lerp(0.75, 1, i / 74), dry = rnd() < 0.3
      for (const g of [colour, facing]) {
        const w = span(2.6, 5)
        g.beginPath(); g.moveTo(x - w, 510); g.quadraticCurveTo(x + bend * 0.2 - w * 0.6, 510 - h * 0.55, x + bend, 510 - h); g.quadraticCurveTo(x + bend * 0.2 + w * 0.6, 510 - h * 0.55, x + w, 510); g.closePath()
        g.fillStyle = g === facing ? `rgb(${Math.round(128 + span(-50, 50))},128,235)` : dry ? `rgb(${[150, 128, 74].map((v) => Math.round(v * light)).join()})` : green(light * 1.1, 0.35)
        g.fill()
      }
    }
  })

  // Pinto peanut, a creeping ground cover: every leaf has two pairs of small oval leaflets, here and there a yellow flower. The cell is 9 cm wide.
  cell('clover', () => {
    for (let i = 0; i < 20; i++) {
      const x = span(110, 402), y = span(110, 402), a = rnd() * Math.PI * 2, light = lerp(0.36, 1.2, (i / 20) ** 0.7) * span(0.88, 1.12), warm = rnd() < 0.12 ? span(0.8, 1) : span(0.05, 0.5), size = span(92, 124)
      stem([[x - Math.sin(a) * size * 0.9, y + Math.cos(a) * size * 0.9], [x, y]], 4, light)
      for (const [back, open] of [[0.34, 0.95], [0, 0.42]]) for (const side of [-1, 1]) leaf(x - Math.sin(a) * back * size, y + Math.cos(a) * back * size, a + side * open + span(-0.12, 0.12), size * span(0.9, 1.1), size * 0.27, light * span(0.94, 1.06), warm, 0.6, 0.5)
      if (i === 17) for (const g of [colour, facing]) { g.fillStyle = g === facing ? 'rgb(128,128,255)' : 'rgb(232,178,22)'; g.beginPath(); g.ellipse(x + 30, y - 26, 27, 19, a, 0, 7); g.fill() }
    }
  })

  const a = colour.getImageData(0, 0, W, H).data, b = facing.getImageData(0, 0, W, H).data, sum = [0, 0, 0], one = new THREE.Color()
  let count = 0
  for (let i = 0; i < a.length; i += 4 * 7) if (a[i + 3] > 200) { one.setRGB(a[i] / 255, a[i + 1] / 255, a[i + 2] / 255, THREE.SRGBColorSpace); sum[0] += one.r; sum[1] += one.g; sum[2] += one.b; count++ }
  const mean = new THREE.Color(sum[0] / count, sum[1] / count, sum[2] / count), fill = mean.clone().convertLinearToSRGB()
  // Empty pixels take the average leaf colour, so smaller copies of the picture get no dark rims.
  for (let i = 0; i < a.length; i += 4) if (a[i + 3] < 8) { a[i] = fill.r * 255; a[i + 1] = fill.g * 255; a[i + 2] = fill.b * 255; a[i + 3] = 0; b[i] = b[i + 1] = 128; b[i + 2] = 255 }
  const make = (d: Uint8ClampedArray, srgb: boolean) => {
    const t = new THREE.DataTexture(new Uint8Array(d), W, H)
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  return { map: make(a, true), normal: make(b, false), mean }
}

/** Corners of a cell in picture coordinates; the drawing's bottom edge comes first. */
export function cellUv(name: CellName) {
  const [c, r] = CELL[name], e = 3 / W
  return { u0: c / 4 + e, u1: (c + 1) / 4 - e, low: (r + 1) / ROWS - e * 4 / ROWS, high: r / ROWS + e * 4 / ROWS }
}
