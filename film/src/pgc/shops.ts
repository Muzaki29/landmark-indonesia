import * as THREE from 'three'
import { paint } from '../engine/kit'
import { random } from '../engine/shared'

/** Shop windows painted once and reused along the ground floor: 4 across, 2 down. */
export const SHOPS = { clothes: 0, phones: 1, shoes: 2, snacks: 3, batik: 4, hijab: 5, shutter: 6, entrance: 7 } as const
const W = 512, H = 384

type G = CanvasRenderingContext2D
const hsl = (h: number, s: number, l: number) => `hsl(${h} ${s}% ${l}%)`

function room(g: G, wall: string, floor: string) {
  const v = g.createLinearGradient(0, 0, 0, H)
  v.addColorStop(0, wall)
  v.addColorStop(1, floor)
  g.fillStyle = v
  g.fillRect(0, 0, W, H)
  // Ceiling with rows of tube lights, seen in perspective
  g.fillStyle = 'rgba(255,250,236,.30)'
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W * 0.8, 52); g.lineTo(W * 0.2, 52); g.fill()
  for (let i = 0; i < 4; i++) {
    const x0 = W * (0.12 + i * 0.25), x1 = W * (0.27 + i * 0.153)
    g.strokeStyle = '#fffdf2'
    g.lineWidth = 9
    g.beginPath(); g.moveTo(x0, 6); g.lineTo(x1, 44); g.stroke()
  }
  g.fillStyle = 'rgba(0,0,0,.35)'
  g.fillRect(0, H - 34, W, 34)
}

function shirt(g: G, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color
  g.beginPath()
  g.moveTo(x - w * 0.18, y); g.lineTo(x + w * 0.18, y); g.lineTo(x + w * 0.5, y + h * 0.16); g.lineTo(x + w * 0.42, y + h * 0.4)
  g.lineTo(x + w * 0.31, y + h * 0.34); g.lineTo(x + w * 0.33, y + h); g.lineTo(x - w * 0.33, y + h); g.lineTo(x - w * 0.31, y + h * 0.34); g.lineTo(x - w * 0.42, y + h * 0.4); g.lineTo(x - w * 0.5, y + h * 0.16)
  g.fill()
  g.fillStyle = 'rgba(0,0,0,.16)'
  g.fillRect(x + w * 0.08, y + 4, w * 0.24, h - 4)
}

function dummy(g: G, x: number, y: number, s: number, dress: string, veil: string | null) {
  g.fillStyle = '#d9c7ae'
  g.beginPath(); g.ellipse(x, y, 11 * s, 14 * s, 0, 0, 7); g.fill()
  if (veil) {
    g.fillStyle = veil
    g.beginPath(); g.ellipse(x, y - 1, 16 * s, 19 * s, 0, 0, 7); g.fill()
    g.beginPath(); g.moveTo(x - 15 * s, y); g.lineTo(x + 15 * s, y); g.lineTo(x + 31 * s, y + 52 * s); g.lineTo(x - 31 * s, y + 52 * s); g.fill()
    g.fillStyle = '#d9c7ae'
    g.beginPath(); g.ellipse(x, y + 1, 9 * s, 12 * s, 0, 0, 7); g.fill()
  }
  g.fillStyle = dress
  g.beginPath()
  g.moveTo(x - 24 * s, y + (veil ? 46 : 18) * s); g.lineTo(x + 24 * s, y + (veil ? 46 : 18) * s); g.lineTo(x + 20 * s, y + 90 * s); g.lineTo(x + 40 * s, y + 215 * s); g.lineTo(x - 40 * s, y + 215 * s); g.lineTo(x - 20 * s, y + 90 * s)
  g.fill()
  g.fillStyle = 'rgba(255,255,255,.12)'
  g.fillRect(x - 6 * s, y + 60 * s, 7 * s, 150 * s)
}

const draw: ((g: G, rnd: () => number) => void)[] = [
  (g, rnd) => {
    room(g, '#8d7a61', '#5a4836')
    for (const y of [70, 196]) {
      g.fillStyle = '#d8d4cb'
      g.fillRect(12, y - 7, W - 24, 5)
      for (let x = 26; x < W - 20; x += 15 + rnd() * 6) shirt(g, x, y, 40, 104, hsl(rnd() * 360, 18 + rnd() * 50, 22 + rnd() * 56))
    }
    dummy(g, 92, 128, 1, hsl(212, 45, 34), null)
    dummy(g, 398, 122, 1.04, hsl(348, 48, 42), null)
  },
  (g, rnd) => {
    room(g, '#c9d2da', '#6f7780')
    for (let r = 0; r < 5; r++) for (let c = 0; c < 21; c++) {
      if (rnd() < 0.06) continue
      const x = 15 + c * 23.2, y = 64 + r * 37
      g.fillStyle = hsl(rnd() * 360, rnd() < 0.4 ? 8 : 58, 28 + rnd() * 48)
      g.beginPath(); g.roundRect(x, y, 16, 30, 4); g.fill()
      g.fillStyle = 'rgba(0,0,0,.4)'
      g.fillRect(x + 2, y + 3, 5, 6)
    }
    g.fillStyle = '#e8edf0'
    g.fillRect(0, 262, W, 122)
    g.fillStyle = '#8fb4c8'
    g.fillRect(10, 272, W - 20, 62)
    for (let i = 0; i < 15; i++) {
      g.fillStyle = '#15181d'
      g.beginPath(); g.roundRect(20 + i * 32, 284, 21, 40, 4); g.fill()
      g.fillStyle = hsl(190 + rnd() * 60, 70, 62)
      g.fillRect(22 + i * 32, 288, 17, 30)
    }
    g.fillStyle = '#d3281f'
    g.fillRect(150, 344, 212, 34)
    g.fillStyle = '#fff'
    g.font = '700 28px Bahnschrift, Arial Narrow, sans-serif'
    g.textAlign = 'center'
    g.fillText('SERVIS HP', 256, 371)
  },
  (g, rnd) => {
    room(g, '#b9a588', '#6e5840')
    for (let r = 0; r < 6; r++) {
      const y = 92 + r * 45
      g.fillStyle = '#efe7d8'
      g.fillRect(10, y, W - 20, 6)
      for (let c = 0; c < 12; c++) {
        const x = 24 + c * 40, k = hsl(rnd() * 360, rnd() < 0.5 ? 6 : 52, 16 + rnd() * 62)
        for (const o of [0, 13]) {
          g.fillStyle = k
          g.beginPath(); g.moveTo(x + o, y); g.lineTo(x + o, y - 17); g.quadraticCurveTo(x + o + 7, y - 15, x + o + 10, y - 9); g.quadraticCurveTo(x + o + 19, y - 8, x + o + 19, y); g.fill()
          g.fillStyle = '#f2f0ea'
          g.fillRect(x + o, y - 2, 19, 2)
        }
      }
    }
  },
  (g, rnd) => {
    room(g, '#d9c08a', '#8a6b3a')
    for (let r = 0; r < 5; r++) {
      const y = 102 + r * 52
      g.fillStyle = '#7a5a30'
      g.fillRect(0, y, W, 7)
      let x = 6
      while (x < W - 20) {
        const w = 15 + rnd() * 20, h = 24 + rnd() * 18, hue = rnd() * 360, n = 1 + Math.floor(rnd() * 3)
        for (let k = 0; k < n && x < W - 20; k++) {
          g.fillStyle = hsl(hue, 70, 46)
          g.fillRect(x, y - h, w - 2, h)
          g.fillStyle = hsl(hue + 40, 80, 78)
          g.fillRect(x + 2, y - h * 0.68, w - 6, h * 0.26)
          x += w
        }
      }
    }
  },
  (g, rnd) => {
    room(g, '#7b5a3a', '#4b3322')
    const cloth = (x: number, y: number, w: number, h: number) => {
      const base = ['#3a2413', '#6b3a17', '#18263f', '#5b1717', '#23402f'][Math.floor(rnd() * 5)], ink = ['#e2b76a', '#f0ddb4', '#c98a3a'][Math.floor(rnd() * 3)]
      g.save()
      g.beginPath(); g.rect(x, y, w, h); g.clip()
      g.fillStyle = base
      g.fillRect(x, y, w, h)
      g.strokeStyle = ink
      g.lineWidth = 2
      const p = 15
      for (let i = 0; i * p < h + p; i++) for (let j = 0; j * p < w + p; j++) {
        g.beginPath(); g.ellipse(x + j * p + (i % 2) * p / 2, y + i * p, 6, 3.6, (j + i) % 2 ? 0.8 : -0.8, 0, 7); g.stroke()
      }
      g.fillStyle = 'rgba(0,0,0,.2)'
      for (let k = 0; k < w; k += 26) g.fillRect(x + k, y, 7, h)
      g.restore()
    }
    for (let i = 0; i < 6; i++) cloth(10 + i * 84, 62, 74, 168)
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) cloth(10 + c * 56, 246 + r * 36, 50, 28)
  },
  (g, rnd) => {
    room(g, '#d6c3bb', '#8c7268')
    g.fillStyle = '#efe6e0'
    g.fillRect(0, 88, W, 5)
    for (let x = 14; x < W; x += 17) { g.fillStyle = hsl([350, 28, 170, 210, 285][Math.floor(rnd() * 5)], 32, 58 + rnd() * 26); g.fillRect(x, 92, 14, 92) }
    for (let i = 0; i < 6; i++) dummy(g, 48 + i * 84, 176, 0.92, hsl([350, 210, 28, 160, 285, 20][i], 28, 34 + rnd() * 26), hsl([350, 205, 32, 165, 280, 12][i], 34, 66 + rnd() * 16))
  },
  (g, rnd) => {
    g.fillStyle = '#7d868c'
    g.fillRect(0, 0, W, H)
    for (let y = 0; y < H; y += 16) {
      g.fillStyle = 'rgba(255,255,255,.20)'
      g.fillRect(0, y, W, 5)
      g.fillStyle = 'rgba(0,0,0,.26)'
      g.fillRect(0, y + 11, W, 5)
    }
    g.fillStyle = 'rgba(70,50,30,.16)'
    for (let i = 0; i < 26; i++) g.fillRect(rnd() * W, rnd() * H, 4 + rnd() * 26, 30 + rnd() * 120)
    g.fillStyle = '#d9b33a'
    g.beginPath(); g.roundRect(188, 190, 136, 46, 4); g.fill()
    g.fillStyle = '#2a2416'
    g.font = '700 27px Bahnschrift, Arial Narrow, sans-serif'
    g.textAlign = 'center'
    g.fillText('DISEWAKAN', 256, 223)
  },
  (g) => {
    room(g, '#e4d6bb', '#8a7a62')
    // Escalators behind the doors
    g.strokeStyle = '#4a4d50'
    g.lineWidth = 34
    g.beginPath(); g.moveTo(130, 330); g.lineTo(300, 120); g.stroke()
    g.strokeStyle = '#c2c8cb'
    g.lineWidth = 6
    for (const o of [-22, 22]) { g.beginPath(); g.moveTo(130 + o, 318); g.lineTo(300 + o, 108); g.stroke() }
    g.fillStyle = '#f7eed9'
    g.fillRect(0, 104, W, 12)
    g.fillStyle = 'rgba(190,220,230,.20)'
    g.fillRect(0, 56, W, H)
    g.strokeStyle = '#d9dde0'
    g.lineWidth = 8
    for (const x of [4, 128, 256, 384, W - 4]) { g.beginPath(); g.moveTo(x, 56); g.lineTo(x, H); g.stroke() }
    g.beginPath(); g.moveTo(0, 60); g.lineTo(W, 60); g.stroke()
    g.lineWidth = 5
    for (const x of [116, 140, 372, 396]) { g.beginPath(); g.moveTo(x, 200); g.lineTo(x, 262); g.stroke() }
  },
]

export function shopAtlas() {
  return paint(W * 4, H * 2, (g) => {
    draw.forEach((f, i) => {
      g.save()
      g.translate((i % 4) * W, Math.floor(i / 4) * H)
      g.beginPath(); g.rect(0, 0, W, H); g.clip()
      f(g, random(100 + i * 7))
      // Darker towards the floor and the corners, as a lit room looks from the street
      const v = g.createRadialGradient(W / 2, H * 0.4, H * 0.3, W / 2, H * 0.45, H * 0.95)
      v.addColorStop(0, 'rgba(0,0,0,0)')
      v.addColorStop(1, 'rgba(12,8,4,.55)')
      g.fillStyle = v
      g.fillRect(0, 0, W, H)
      g.restore()
    })
  })
}

/** The kit stores one colour per panel; the shop number travels in its red channel. */
export const shopCode = (i: number) => new THREE.Color().setRGB((i + 0.5) / 8, 0, 0)
