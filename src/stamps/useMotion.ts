import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'

/** Longest step for one frame, so a slow device skips ahead instead of running in slow motion. */
export const LONGEST_FRAME = 0.2
export const FIRST_FRAME = 1 / 60

/**
 * Runs `step` for every frame; it returns whether it moved something. Frames are only drawn on demand,
 * so the first one after a pause counts as a short one: its real length is that of the whole pause.
 */
export function useMotion(step: (delta: number) => boolean) {
  const moving = useRef(false)
  useFrame(({ gl, invalidate }, delta) => {
    moving.current = step(moving.current ? Math.min(delta, LONGEST_FRAME) : FIRST_FRAME)
    if (!moving.current) return
    // Shadows are drawn again only when something on the table moves, not when the camera does.
    gl.shadowMap.needsUpdate = true
    invalidate()
  })
}
