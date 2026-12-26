import { describe, expect, it } from 'vitest'
import { siteOf } from './game'
import { MUSEUM_IDS } from './museums'
import { bookView, BOOK, coverView, fit, isTall, parkView, stampView, toPark, toScene, toScreen, type Vector } from './views'

const SCREENS = [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [844, 390], [768, 1024], [390, 844], [375, 667], [320, 568]].map(([width, height]) => ({ width, height }))

describe('camera views', () => {
  it('converts between the park and the scene in both directions', () => {
    const [x, , z] = toScene(312, -145)
    const [east, north] = toPark(x, z)
    expect(east).toBeCloseTo(312)
    expect(north).toBeCloseTo(-145)
  })

  it.each(SCREENS)('fills the free part of a $width × $height screen', (screen) => {
    const margins = { top: 80, right: 20, bottom: 150, left: 40 }
    const points: Vector[] = [[-3, 0, -2], [3, 0, -2], [3, 0, 2], [-3, 0, 2], [0, 1, 0]]
    const seen = points.map((point) => toScreen(point, fit(points, 50, -30, screen, margins), screen))
    const [xs, ys] = [seen.map(({ x }) => x), seen.map(({ y }) => y)]
    const spare = [Math.min(...xs) - margins.left, screen.width - margins.right - Math.max(...xs), Math.min(...ys) - margins.top, screen.height - margins.bottom - Math.max(...ys)]
    expect(Math.min(...spare)).toBeGreaterThan(-1.5)
    expect(Math.min(...spare)).toBeLessThan(1.5)
  })

  it.each(SCREENS)('shows every museum above the card on a $width × $height screen', (screen) => {
    const view = parkView(screen)
    for (const id of MUSEUM_IDS) {
      const { x, y } = toScreen(toScene(...siteOf(id).at), view, screen)
      expect(x, id).toBeGreaterThan(0)
      expect(x, id).toBeLessThan(screen.width)
      expect(y, id).toBeGreaterThan(40)
      expect(y, id).toBeLessThan(screen.height * 0.72)
    }
  })

  it('still shows the model in a narrow window that is also low', () => {
    for (const screen of [{ width: 400, height: 360 }, { width: 340, height: 300 }]) {
      const { x, y } = toScreen(toScene(...siteOf('keprajuritan').at), parkView(screen), screen)
      expect(x).toBeGreaterThan(screen.width * 0.5)
      expect(x).toBeLessThan(screen.width)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(screen.height)
    }
  })

  it.each(SCREENS)('keeps the passport inside a $width × $height screen', (screen) => {
    const [right, half] = [BOOK.x + BOOK.width, BOOK.height / 2]
    const views = [coverView(screen), bookView(screen, 3), stampView(screen, 3, 0), stampView(screen, 3, 1)]
    const rows = [[-half, half], [-half, half], [-half, 0], [0, half]]
    views.forEach((view, index) => rows[index].forEach((row) => [BOOK.x, right].forEach((x) => {
      const spot = toScreen([x, 0.09, BOOK.z + row], view, screen)
      expect(spot.x).toBeGreaterThan(isTall(screen) ? 5 : Math.min(500, screen.width * 0.36))
      expect(spot.x).toBeLessThan(screen.width - 5)
      expect(spot.y).toBeGreaterThan(20)
      expect(spot.y).toBeLessThan(screen.height - 10)
    })))
  })
})
