import { PRESS, type StampMark } from './game'

/** How far the stamp may move from the middle of its field, and how far it may slide while it is down, in page pixels. */
export const AIM_LIMIT = 150
export const SLIP_LIMIT = 60

const within = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))

/**
 * The stamp in the hand of the player. It follows every pointer move, so it lives outside React:
 * the scene reads it for each frame and `wake` asks for the next one.
 */
export class StampControl {
  mode: 'rest' | 'aim' | 'down' = 'rest'
  x = 0
  y = 0
  /** Nobody holds a stamp perfectly straight; in degrees. */
  turn = 0
  private start = { at: 0, x: 0, y: 0 }
  private wake: () => void = () => undefined

  onChange(wake: () => void) { this.wake = wake }

  pickUp() {
    this.mode = 'aim'
    this.x = this.y = 0
    this.turn = Math.round(Math.random() * 160 - 80) / 10
    this.wake()
  }

  putDown() {
    this.mode = 'rest'
    this.wake()
  }

  /** Away from the middle of the field. A stamp that is down only slides a little. */
  moveTo(x: number, y: number) {
    if (this.mode === 'rest') return
    const { start } = this
    this.x = within(this.mode === 'down' ? start.x + within(x - start.x, SLIP_LIMIT) : x, AIM_LIMIT)
    this.y = within(this.mode === 'down' ? start.y + within(y - start.y, SLIP_LIMIT) : y, AIM_LIMIT)
    this.wake()
  }

  press(now = performance.now()) {
    if (this.mode !== 'aim') return false
    this.mode = 'down'
    this.start = { at: now, x: this.x, y: this.y }
    this.wake()
    return true
  }

  /** Lifts the stamp and returns what it left on the page. */
  release(now = performance.now()): StampMark | null {
    if (this.mode !== 'down') return null
    const { at, x, y } = this.start
    this.putDown()
    return {
      x: Math.round(x),
      y: Math.round(y),
      turn: this.turn,
      press: Math.min(PRESS.full, Math.round(now - at)),
      slip: [Math.round(this.x - x), Math.round(this.y - y)],
      at: new Date().toISOString(),
    }
  }
}
