import { describe, expect, it, vi } from 'vitest'
import { inkAfter, PRESS } from './game'
import { AIM_LIMIT, SLIP_LIMIT, StampControl } from './stampControl'

describe('the stamp', () => {
  it('only presses after it has been picked up, and leaves one print per press', () => {
    const stamp = new StampControl()
    expect(stamp.press()).toBe(false)
    stamp.pickUp()
    expect(stamp.press(1000)).toBe(true)
    expect(stamp.press(1100)).toBe(false)
    const print = stamp.release(1800)
    expect(print).toMatchObject({ x: 0, y: 0, press: 800, slip: [0, 0] })
    expect(inkAfter(print!.press)).toBe('crisp')
    expect(stamp.release(1900)).toBeNull()
  })

  it('stays near its field and only slides a little while it is down', () => {
    const stamp = new StampControl()
    stamp.pickUp()
    stamp.moveTo(900, -20)
    expect([stamp.x, stamp.y]).toEqual([AIM_LIMIT, -20])
    stamp.moveTo(30, -20)
    stamp.press(0)
    stamp.moveTo(-400, -10)
    expect(stamp.release(99_999)).toMatchObject({ x: 30, y: -20, press: PRESS.full, slip: [-SLIP_LIMIT, 10] })
  })

  it('asks for a new frame whenever it moves', () => {
    const [stamp, wake] = [new StampControl(), vi.fn()]
    stamp.onChange(wake)
    stamp.moveTo(5, 5)
    expect(wake).not.toHaveBeenCalled()
    stamp.pickUp()
    stamp.moveTo(5, 5)
    expect(wake).toHaveBeenCalledTimes(2)
  })
})
