import { Hud } from './engine/hud'
import { Pipeline } from './engine/pipeline'
import { Stage } from './pgc/scenes'
import { DURATION, FPS, FRAMES, guessLines, type Line } from './pgc/timeline'
import { buildWorld } from './pgc/world'

const query = new URLSearchParams(location.search), capture = query.has('capture')
const width = Number(query.get('w')) || 540, height = Number(query.get('h')) || 960
const find = <T extends Element>(id: string) => {
  const e = document.querySelector<T>(id)
  if (!e) throw new Error(`${id} is missing`)
  return e
}
const view = find<HTMLCanvasElement>('#view')
view.width = width
view.height = height
document.body.classList.toggle('capture', capture)

async function start() {
  const base = `/data/${query.get('film') ?? 'pgc'}`
  const pipe = new Pipeline(document.createElement('canvas'), width, height), world = await buildWorld(pipe, base)
  const lines: Line[] = await fetch(`${base}/voice.json`).then((r) => r.ok ? r.json() : guessLines()).catch(guessLines)
  const g = view.getContext('2d')
  if (!g) throw new Error('2D canvas is not available')
  const stage = new Stage(pipe, world), hud = new Hud(g, width, height)

  /** Draw film frame `frame`; `text` false leaves the picture clean for a cover. */
  const draw = (frame: number, samples = 4, text = true) => {
    const info = stage.draw(frame, FPS, samples)
    g.drawImage(pipe.renderer.domElement, 0, 0)
    if (text) stage.write(hud, frame / FPS, lines)
    return { ...info, triangles: pipe.renderer.info.render.triangles }
  }
  /** One clean picture with the film's title, for the cover. */
  const cover = (frame: number, samples: number, title: string, sub: string) => {
    draw(frame, samples, false)
    hud.shade('#04070c', 0.16)
    const wide = width > height
    hud.title(title, sub, 9, 0, 99, wide ? 0.4 : 0.245, wide ? 300 : 250)
  }
  if (!capture) player(draw, FRAMES, FPS)
  return { draw, cover, audit: () => stage.audit(DURATION), pipe, world, count: world.data.count, frames: FRAMES }
}

/** Rough live preview: it skips frames to keep time, the rendered film does not. */
function player(draw: (frame: number, samples: number) => void, frames: number, fps: number) {
  const seek = find<HTMLInputElement>('#seek'), play = find<HTMLButtonElement>('#play'), clock = find<HTMLSpanElement>('#clock')
  let at = 0, playing = false, last = 0
  seek.max = String(frames - 1)
  const show = (samples: number) => {
    draw(Math.round(at), samples)
    seek.value = String(Math.round(at))
    clock.textContent = `${(at / fps).toFixed(1).replace('.', ',')} / ${frames / fps} dtk`
  }
  const tick = (now: number) => {
    if (!playing) return
    at = (at + Math.min(0.5, (now - last) / 1000) * fps) % frames
    last = now
    show(1)
    requestAnimationFrame(tick)
  }
  play.onclick = () => {
    playing = !playing
    play.textContent = playing ? 'Jeda' : 'Putar'
    last = performance.now()
    if (playing) requestAnimationFrame(tick); else show(8)
  }
  seek.oninput = () => { at = Number(seek.value); if (!playing) show(3) }
  show(8)
}

declare global { interface Window { film: ReturnType<typeof start> | ReturnType<typeof tmii> } }
/** The realistic films have a picture engine of their own, so each film loads only its own code. */
async function tmii() {
  const film = await (await import('./tmii/film')).open(view, '/data/tmii')
  if (!capture) player(film.draw, film.frames, film.fps)
  return film
}
window.film = query.get('film') === 'tmii' ? tmii() : start()
window.film.catch((e: unknown) => { find('#clock').textContent = `Gagal memuat: ${String(e)}` })
