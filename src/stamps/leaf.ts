import { BufferAttribute, BufferGeometry } from 'three'
import { BOOK } from './views'

const { width: W, height: H } = BOOK
const STEPS = 18

/** How far from the spine a step lies, 0 to 1. Closer steps near the spine, where the sheet bends most. */
const shareAt = (step: number) => (step / STEPS) ** 1.7

/** A sheet with a front and a back that share their corners, so both bend together. */
export function leafGeometries() {
  const position = new BufferAttribute(new Float32Array((STEPS + 1) * 2 * 3), 3)
  const [front, back] = [new BufferGeometry(), new BufferGeometry()]
  const [frontUv, backUv, frontIndex, backIndex]: number[][] = [[], [], [], []]
  for (let step = 0; step <= STEPS; step += 1) {
    const share = shareAt(step)
    frontUv.push(share, 1, share, 0)
    backUv.push(1 - share, 1, 1 - share, 0)
    if (step === STEPS) continue
    const [top, low, nextTop, nextLow] = [step * 2, step * 2 + 1, step * 2 + 2, step * 2 + 3]
    frontIndex.push(top, low, nextLow, top, nextLow, nextTop)
    backIndex.push(top, nextLow, low, top, nextTop, nextLow)
  }
  for (const [geometry, uv, index] of [[front, frontUv, frontIndex], [back, backUv, backIndex]] as const) {
    geometry.setAttribute('position', position)
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array((STEPS + 1) * 2 * 3), 3))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    geometry.setIndex([...index])
  }
  return { front, back }
}

/** Bends a sheet: it rises from the spine at rest, and its middle lags behind while it turns. */
export function bendLeaf({ front, back }: ReturnType<typeof leafGeometries>, angle: number, base: number, open: number) {
  const position = front.getAttribute('position')
  const [up, down] = [front.getAttribute('normal'), back.getAttribute('normal')]
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const spot = (share: number) => {
    const along = share * W
    const off = open * 0.05 * cos * (along / 0.14) * Math.exp(1 - along / 0.14) - 0.36 * sin * Math.sin(Math.PI * share)
    return [along * cos - off * sin, base + along * sin + off * cos] as const
  }
  for (let step = 0; step <= STEPS; step += 1) {
    const share = shareAt(step)
    const [x, y] = spot(share)
    const [ax, ay] = spot(Math.max(0, share - 0.004))
    const [bx, by] = spot(share + 0.004)
    const length = Math.hypot(bx - ax, by - ay) || 1
    for (const [row, z] of [[0, -H / 2], [1, H / 2]] as const) {
      const index = step * 2 + row
      position.setXYZ(index, x, y, z)
      up.setXYZ(index, (ay - by) / length, (bx - ax) / length, 0)
      down.setXYZ(index, (by - ay) / length, (ax - bx) / length, 0)
    }
  }
  position.needsUpdate = up.needsUpdate = down.needsUpdate = true
  front.computeBoundingSphere()
  back.boundingSphere = front.boundingSphere
}
