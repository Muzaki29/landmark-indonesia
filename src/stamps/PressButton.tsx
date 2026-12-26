import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { PRESS } from './game'
import type { StampControl } from './stampControl'

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** Hold to press the stamp. The bar shows how much ink reaches the paper; the marked part is a good print. */
export function PressButton({ control, pressing, label, releaseLabel, onPress, onRelease }: {
  control: StampControl
  pressing: boolean
  label: string
  releaseLabel: string
  onPress: () => void
  onRelease: () => void
}) {
  const [ripe, setRipe] = useState(false)
  /** Whether this button holds the stamp down; a mouse can also press it on the page itself. */
  const held = useRef(false)

  useEffect(() => {
    if (!pressing) return
    const timers = [
      window.setTimeout(() => { setRipe(true); navigator.vibrate?.(12) }, PRESS.crisp),
      window.setTimeout(() => setRipe(false), PRESS.blot),
    ]
    return () => { timers.forEach(window.clearTimeout); setRipe(false) }
  }, [pressing])

  function press() {
    held.current = true
    onPress()
  }

  function release() {
    if (!held.current) return
    held.current = false
    onRelease()
  }

  function onKeyDown(event: KeyboardEvent) {
    const arrow = ARROWS[event.key]
    if (arrow) {
      event.preventDefault()
      control.moveTo(control.x + arrow[0] * 12, control.y + arrow[1] * 12)
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      if (!event.repeat) press()
    }
  }

  return (
    <button
      type="button"
      className="stamp-press"
      data-pressing={pressing}
      data-ripe={ripe}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        press()
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); release() } }}
      onBlur={release}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        // Assistive technology activates a button without holding it (`detail` is 0): give that a good print.
        if (event.detail) return
        press()
        window.setTimeout(release, (PRESS.crisp + PRESS.blot) / 2)
      }}
    >
      <span className="stamp-press-bar" aria-hidden="true"><i /></span>
      <span>{ripe ? releaseLabel : label}</span>
    </button>
  )
}
