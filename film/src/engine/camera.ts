import * as THREE from 'three'
import { smooth } from './shared'

type V3 = [number, number, number]

/** Where the camera is and what it looks at. Metres: x east, y up, z south. */
export interface Key { t: number; pos: V3; look: V3; fov?: number }

/** A smooth path through key positions that starts and ends gently. */
export function track(keys: Key[], ease = 0.18) {
  const start = keys[0].t, end = keys[keys.length - 1].t, span = end - start || 1
  const slope = (get: (k: Key) => number, i: number) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(keys.length - 1, i + 1)]
    return (get(b) - get(a)) / (b.t - a.t || 1)
  }
  const value = (get: (k: Key) => number, t: number) => {
    let i = 0
    while (i < keys.length - 2 && keys[i + 1].t < t) i++
    const a = keys[i], b = keys[i + 1] ?? a, h = b.t - a.t || 1, u = Math.min(1, Math.max(0, (t - a.t) / h)), u2 = u * u, u3 = u2 * u
    return get(a) * (2 * u3 - 3 * u2 + 1) + slope(get, i) * h * (u3 - 2 * u2 + u) + get(b) * (-2 * u3 + 3 * u2) + slope(get, Math.min(i + 1, keys.length - 1)) * h * (u3 - u2)
  }
  return (time: number) => {
    // Blend a little ease-in and ease-out into constant speed.
    const u = Math.min(1, Math.max(0, (time - start) / span)), t = start + span * (u * (1 - ease) + smooth(0, 1, u) * ease)
    const v = (pick: (k: Key) => V3) => new THREE.Vector3(value((k) => pick(k)[0], t), value((k) => pick(k)[1], t), value((k) => pick(k)[2], t))
    return { pos: v((k) => k.pos), look: v((k) => k.look), fov: value((k) => k.fov ?? 40, t) }
  }
}

/** Slow drift of a camera held by a person or a drone. */
export function sway(time: number, amount: number) {
  const n = (a: number, b: number) => Math.sin(time * a + b) * 0.6 + Math.sin(time * a * 2.3 + b * 3.1) * 0.3 + Math.sin(time * a * 4.7 + b) * 0.1
  return new THREE.Vector3(n(0.9, 1), n(1.1, 4) * 0.7, n(0.8, 7)).multiplyScalar(amount)
}
