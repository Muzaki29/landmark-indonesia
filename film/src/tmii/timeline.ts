import film from '../../tmii/film.json'
import type { Line } from '../pgc/timeline'

export const FPS = film.fps
export const DURATION = film.duration
export const FRAMES = Math.round(film.duration * film.fps)

export interface Scene { id: string; start: number; end: number; clock: string }
export const SCENES: Scene[] = film.scenes.map((s, i) => ({ id: s.id, clock: s.clock, start: s.start, end: film.scenes[i + 1]?.start ?? film.duration }))

/**
 * What the camera shows at a moment. Hard cuts inside a scene start a shot of
 * their own, called id-2, id-3 and so on; a scene that shares its shot with the
 * one before keeps the camera, the clock and the path of that scene.
 */
export function shotAt(t: number) {
  const raw = film.scenes as { id: string; start: number; clock: string; same_shot?: boolean }[]
  const scene = raw.filter((s) => s.start <= t && !s.same_shot).pop() ?? raw[0], cuts = film.cuts.filter((c) => c > scene.start && c <= t)
  return { id: cuts.length ? `${scene.id}-${cuts.length + 1}` : scene.id, start: cuts.pop() ?? scene.start, clock: scene.clock }
}

/** Times of the spoken words before the recording exists. */
export const guessLines = (): Line[] => film.lines.map((l) => {
  const words = l.text.split(' '), pace = 0.34
  return { from: l.at, to: l.at + words.length * pace + 0.3, words: words.map((text, i) => ({ text, from: l.at + i * pace, to: l.at + (i + 1) * pace })) }
})
