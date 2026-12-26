import film from '../../pgc/film.json'

export const FPS = film.fps
export const DURATION = film.duration
export const FRAMES = Math.round(film.duration * film.fps)

export interface Scene { id: string; start: number; end: number; clock: string }
export const SCENES: Scene[] = film.scenes.map((s, i) => ({ id: s.id, clock: s.clock, start: s.start, end: film.scenes[i + 1]?.start ?? film.duration }))

export const sceneAt = (t: number) => SCENES.find((s) => t < s.end) ?? SCENES[SCENES.length - 1]

/** Spoken words with their times. Written by tools/film/sound.py; guessed until that has run. */
export interface Word { text: string; from: number; to: number }
export interface Line { from: number; to: number; words: Word[] }

export const guessLines = (): Line[] => film.lines.map((l) => {
  const words = l.text.split(' '), pace = 0.34
  return { from: l.at, to: l.at + words.length * pace + 0.4, words: words.map((text, i) => ({ text, from: l.at + i * pace, to: l.at + (i + 1) * pace })) }
})
