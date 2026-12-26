import { describe, expect, it } from 'vitest'
import { bendLeaf, leafGeometries } from './leaf'
import { BOOK } from './views'

describe('a sheet of the passport', () => {
  it('shows its picture undistorted, so that a print lies where the stamp touched the paper', () => {
    const leaf = leafGeometries()
    for (const [angle, geometry, mirrored] of [[0, leaf.front, false], [Math.PI, leaf.back, true]] as const) {
      bendLeaf(leaf, angle, 0, 1)
      const [position, picture] = [geometry.getAttribute('position'), geometry.getAttribute('uv')]
      for (let index = 0; index < position.count; index += 1) {
        const across = Math.abs(position.getX(index)) / BOOK.width
        expect(mirrored ? 1 - picture.getX(index) : picture.getX(index)).toBeCloseTo(across, 5)
      }
    }
  })
})
