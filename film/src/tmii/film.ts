import { Hud } from '../engine/hud'
import { smooth } from '../engine/shared'
import type { Line } from '../pgc/timeline'
import { LEAF } from './forest'
import { LAWN_TONES, WATER } from './land'
import { L } from './light'
import { Picture } from './picture'
import { PHOTO, VIEWS, type Place } from './shots'
import { Stage } from './stage'
import { DURATION, FPS, FRAMES, SCENES, guessLines, shotAt } from './timeline'
import { buildWorld } from './world'

/** Names of the places, shown for a moment after each cut. The map keeps its secret until the second scene. */
const PLACES: Record<string, string> = {
  pulau: 'Danau Taman Mini, Jakarta Timur', menara: 'Menara Pandang Saujana', anjungan: 'Anjungan Sumatera Barat', 'anjungan-2': 'Anjungan Sumatera Utara', 'anjungan-3': 'Anjungan Bali',
  gantung: 'Kereta gantung', istana: 'Istana Anak-Anak Indonesia', keong: 'Teater Keong Emas', tugu: 'Tugu Api Pancasila', danau: 'Air mancur di danau',
}

/** The page side of the TMII film. The tools in tools/film call these functions through `window.film`. */
export async function open(view: HTMLCanvasElement, base: string) {
  const { width, height } = view, picture = new Picture(document.createElement('canvas'), width, height), world = await buildWorld(picture, base)
  const lines: Line[] = await fetch(`${base}/voice.json`).then((r) => r.ok ? r.json() : guessLines()).catch(guessLines)
  // Subtitles stay for a moment after the voice. Where the next line follows at once, the old one makes room for it.
  lines.forEach((l, i) => { if (i + 1 < lines.length) l.to = Math.min(l.to, lines[i + 1].from - 0.5) })
  const g = view.getContext('2d')
  if (!g) throw new Error('2D canvas is not available')
  const stage = new Stage(picture, world), hud = new Hud(g, width, height), show = () => g.drawImage(picture.renderer.domElement, 0, 0)
  /** Closing card: the title above the map of lights, the maker and the source of the map below it. The map itself stays clear. */
  const last = SCENES[SCENES.length - 1], dim = (from: number, to: number, alpha: number) => {
    const band = g.createLinearGradient(0, from * height, 0, to * height), edge = 0.22
    band.addColorStop(0, from ? 'rgba(3,5,10,0)' : `rgba(3,5,10,${alpha})`); band.addColorStop(from ? edge : 0.6, `rgba(3,5,10,${alpha})`); band.addColorStop(1, to < 1 ? 'rgba(3,5,10,0)' : `rgba(3,5,10,${alpha})`)
    g.fillStyle = band
    g.fillRect(0, from * height, width, (to - from) * height)
  }
  const card = (now: number) => {
    const t = now - last.start
    if (t < 0) return
    const a = smooth(0.7, 1.2, t), dark = smooth(0, 0.8, t)
    dim(0, 0.36, 0.72 * dark)
    dim(0.565, 1, 0.72 * dark)
    hud.title('TAMAN MINI', '', now, last.start + 0.25, last.end + 9, 0.225, 236)
    hud.text('Indonesia Indah, Jakarta Timur', 0.5, 0.259, 46, 500, smooth(0.5, 1, t))
    hud.text('Dibuat dengan kode oleh SyahduLab', 0.5, 0.642, 40, 500, a)
    hud.text('syahdulab.biz.id', 0.5, 0.675, 62, 700, a, '#ffd27a')
    hud.text('Data peta © OpenStreetMap contributors', 0.5, 0.735, 31, 500, smooth(1, 1.5, t), 'rgba(255,255,255,.82)')
    hud.shade('#000000', smooth(last.end - last.start - 0.45, last.end - last.start - 0.04, t))
  }
  const place = (now: number) => {
    const shot = shotAt(now), name = PLACES[shot.id], a = Hud.fade(now - shot.start, 0.25, 2.8, 0.35)
    if (!name || a <= 0) return
    // Darker towards the top edge, like a graduated filter: a band behind the words would look like a smear in the sky.
    const shade = g.createLinearGradient(0, 0, 0, 0.27 * height)
    shade.addColorStop(0, `rgba(4,8,14,${0.4 * a})`); shade.addColorStop(0.6, `rgba(4,8,14,${0.2 * a})`); shade.addColorStop(1, 'rgba(4,8,14,0)')
    g.fillStyle = shade
    g.fillRect(0, 0, width, 0.27 * height)
    // The monument stands in the middle, so its name goes beside the flame.
    hud.text(name, shot.id === 'tugu' ? 0.25 : 0.5, 0.158, 56, 600, a)
  }
  const write = (now: number) => { place(now); for (const l of lines) hud.caption(l, now); card(now) }
  const draw = (frame: number, samples = 8, text = true) => {
    const info = stage.draw(frame, FPS, samples)
    show()
    if (text) write(frame / FPS)
    return info
  }
  return {
    draw, picture, world, stage, views: VIEWS, light: L, tune: { ...WATER, ...LAWN_TONES, ...LEAF }, count: world.count, frames: FRAMES, duration: DURATION, fps: FPS, PHOTO,
    photo(place: Place, clock: string, samples: number, ...more: unknown[]) { const info = stage.photo(place, clock, samples, ...more as []); show(); return info },
    cover(frame: number, samples: number, title: string, sub: string) {
      draw(frame, samples, false)
      hud.shade('#04070c', 0.16)
      const wide = width > height
      hud.title(title, sub, 9, 0, 99, wide ? 0.4 : 0.245, wide ? 300 : 250)
    },
    /** Only what is written over the picture, on a clear canvas. New narration then needs no new pictures. */
    letters(frame: number) { g.clearRect(0, 0, width, height); write(frame / FPS) },
    audit: () => stage.audit(DURATION),
  }
}
