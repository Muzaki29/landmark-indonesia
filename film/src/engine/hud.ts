import { clamp, smooth } from './shared'

const FACE = 'Bahnschrift, "Arial Narrow", sans-serif'

/** Text layer drawn over each finished picture. Sizes are for a frame 1080 wide. */
export class Hud {
  private k: number

  constructor(private g: CanvasRenderingContext2D, readonly width: number, readonly height: number) {
    this.k = Math.min(width, height * 1.2) / 1080
  }

  private font(size: number, weight = 700, stretch: CanvasFontStretch = 'semi-condensed') {
    this.g.font = `${weight} ${size * this.k}px ${FACE}`
    this.g.fontStretch = stretch
  }

  private shadow(on: boolean, blur = 18, alpha = 0.55) {
    this.g.shadowColor = on ? `rgba(0,0,0,${alpha})` : 'transparent'
    this.g.shadowBlur = on ? blur * this.k : 0
    this.g.shadowOffsetY = on ? 2 * this.k : 0
  }

  /** 0 → 1 → 0 between two times. */
  static fade(t: number, from: number, to: number, soft = 0.4) {
    return clamp(Math.min(smooth(from, from + soft, t), 1 - smooth(to - soft, to, t)))
  }

  /** Big title whose letters rise out of a line. */
  title(text: string, sub: string, t: number, from: number, to: number, y: number, size = 236) {
    const a = Hud.fade(t, from, to, 0.5)
    if (a <= 0) return
    const { g, k } = this
    g.save()
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    this.font(size, 700, 'condensed')
    const fit = Math.min(1, (this.width - 120 * k) / g.measureText(text).width)
    this.font(size * fit, 700, 'condensed')
    const total = g.measureText(text).width, top = y * this.height, h = size * fit * k
    let x = (this.width - total) / 2
    this.shadow(true, 40, 0.4)
    g.beginPath()
    g.rect(0, top - h * 1.1, this.width, h * 1.28)
    g.clip()
    ;[...text].forEach((c, i) => {
      const rise = 1 - smooth(from + i * 0.045, from + 0.75 + i * 0.045, t), out = smooth(to - 0.6, to, t)
      g.globalAlpha = 1 - out
      g.fillStyle = '#ffffff'
      g.fillText(c, x, top + rise * h * 1.1 - out * h * 0.15)
      x += g.measureText(c).width
    })
    g.restore()
    if (!sub) return
    g.save()
    g.globalAlpha = a * smooth(from + 0.6, from + 1.1, t)
    this.font(40, 500, 'normal')
    g.textAlign = 'center'
    g.fillStyle = '#ffffff'
    this.shadow(true)
    g.fillText(sub, this.width / 2, top + 78 * k)
    g.restore()
  }

  /** Place name on a green road sign, the kind that hangs over every main road here. */
  sign(name: string, detail: string, clock: string, t: number, from: number, to: number) {
    const a = Hud.fade(t, from, to, 0.35)
    if (a <= 0) return
    const { g, k } = this, slide = 1 - smooth(from, from + 0.55, t)
    g.save()
    this.font(66, 700)
    const w1 = g.measureText(name).width
    this.font(36, 500)
    const w2 = g.measureText(detail).width, w = Math.max(w1, w2) + 76 * k, h = 172 * k, x = 64 * k, y = 232 * k - slide * 34 * k
    g.globalAlpha = a
    this.shadow(true, 26, 0.4)
    g.fillStyle = '#08613b'
    g.beginPath(); g.roundRect(x, y, w, h, 16 * k); g.fill()
    this.shadow(false)
    g.strokeStyle = '#f4f7f3'
    g.lineWidth = 4 * k
    g.beginPath(); g.roundRect(x + 8 * k, y + 8 * k, w - 16 * k, h - 16 * k, 10 * k); g.stroke()
    g.fillStyle = '#ffffff'
    g.textBaseline = 'alphabetic'
    this.font(66, 700)
    g.fillText(name, x + 38 * k, y + 84 * k)
    this.font(36, 500)
    g.fillStyle = 'rgba(255,255,255,.88)'
    g.fillText(detail, x + 38 * k, y + 136 * k)
    if (clock) {
      this.font(44, 600)
      this.shadow(true)
      g.fillStyle = '#ffffff'
      g.fillText(clock, x + 4 * k, y + h + 56 * k)
    }
    g.restore()
  }

  /** One spoken line; words brighten as they are heard. */
  caption(line: { from: number; to: number; words: { text: string; from: number }[] }, t: number) {
    const a = Hud.fade(t, line.from - 0.12, line.to + 0.45, 0.18)
    if (a <= 0) return
    const { g, k } = this
    g.save()
    this.font(60, 600)
    g.textBaseline = 'alphabetic'
    const gap = g.measureText(' ').width, most = this.width - 190 * k, rows: (typeof line.words)[] = [[]]
    const wide = (r: typeof line.words) => r.reduce((s, w) => s + g.measureText(w.text).width + gap, -gap)
    const total = wide(line.words), n = Math.ceil(total / most)
    // Two rows break after a comma or full stop when one is near the middle, otherwise as evenly as possible.
    if (n > 1) {
      const cost = (i: number) => Math.abs(wide(line.words.slice(0, i)) - total / 2) - (/[.,]$/.test(line.words[i - 1].text) ? total * 0.22 : 0) + (wide(line.words.slice(0, i)) > most || wide(line.words.slice(i)) > most ? 1e5 : 0)
      const cut = line.words.map((_, i) => i).slice(1).reduce((best, i) => cost(i) < cost(best) ? i : best, 1)
      rows.splice(0, 1, line.words.slice(0, cut), line.words.slice(cut))
    } else rows[0] = line.words
    // A soft dark band keeps white words readable over bright streets.
    const band = g.createLinearGradient(0, this.height * 0.66, 0, this.height * 0.83)
    band.addColorStop(0, 'rgba(4,6,10,0)'); band.addColorStop(0.5, 'rgba(4,6,10,.42)'); band.addColorStop(1, 'rgba(4,6,10,0)')
    g.globalAlpha = a
    g.fillStyle = band
    g.fillRect(0, this.height * 0.66, this.width, this.height * 0.17)
    this.shadow(true, 22, 0.75)
    rows.forEach((r, i) => {
      let x = (this.width - wide(r)) / 2
      const y = this.height * 0.735 + i * 74 * k
      for (const w of r) {
        g.globalAlpha = a * (0.42 + 0.58 * smooth(w.from - 0.06, w.from + 0.12, t))
        g.fillStyle = '#ffffff'
        g.fillText(w.text, x, y)
        x += g.measureText(w.text).width + gap
      }
    })
    g.restore()
  }

  /** A number that counts, with a short explanation under it. */
  counter(value: string, label: string, t: number, from: number, to: number, y: number) {
    const a = Hud.fade(t, from, to, 0.3)
    if (a <= 0) return
    const { g, k } = this
    g.save()
    g.globalAlpha = a
    g.textAlign = 'right'
    this.shadow(true, 24, 0.5)
    this.font(150, 700, 'condensed')
    g.fillStyle = '#ffffff'
    g.fillText(value, this.width - 70 * k, this.height * y)
    this.font(38, 500)
    g.fillText(label, this.width - 72 * k, this.height * y + 56 * k)
    g.restore()
  }

  text(words: string, x: number, y: number, size: number, weight: number, alpha: number, color = '#ffffff', stretch: CanvasFontStretch = 'semi-condensed', align: CanvasTextAlign = 'center') {
    if (alpha <= 0) return
    const { g } = this
    g.save()
    g.globalAlpha = alpha
    this.font(size, weight, stretch)
    g.textAlign = align
    g.fillStyle = color
    this.shadow(true, 20, 0.5)
    g.fillText(words, x * this.width, y * this.height)
    g.restore()
  }

  shade(color: string, alpha: number) {
    if (alpha <= 0) return
    this.g.save()
    this.g.globalAlpha = alpha
    this.g.fillStyle = color
    this.g.fillRect(0, 0, this.width, this.height)
    this.g.restore()
  }
}
