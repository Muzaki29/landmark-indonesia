import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { seeded } from './kit'

/** Dark teak planks, drawn once on a canvas. */
export function woodTexture() {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d')!
  const random = seeded(12)
  const planks = 4
  const wide = size / planks
  for (let plank = 0; plank < planks; plank += 1) {
    const tone = 17 + random() * 5
    pen.fillStyle = `hsl(${24 + random() * 5} 26% ${tone}%)`
    pen.fillRect(0, plank * wide, size, wide)
    for (let line = 0; line < 130; line += 1) {
      const y = plank * wide + random() * wide
      const sway = random() * 7
      const phase = random() * Math.PI * 2
      pen.strokeStyle = `hsla(${20 + random() * 8} 28% ${random() > 0.35 ? 8 : 34}% / ${0.05 + random() * 0.16})`
      pen.lineWidth = 0.6 + random() * 2.2
      pen.beginPath()
      // Whole waves across the canvas keep the seam invisible when the texture repeats.
      for (let x = 0; x <= size; x += 32) pen.lineTo(x, Math.min((plank + 1) * wide - 2, Math.max(plank * wide + 2, y + Math.sin(x / size * Math.PI * 2 + phase) * sway)))
      pen.stroke()
    }
    pen.fillStyle = 'rgb(10 6 4 / 0.75)'
    pen.fillRect(0, plank * wide, size, 2.5)
    pen.fillStyle = 'rgb(255 220 180 / 0.07)'
    pen.fillRect(0, plank * wide + 3, size, 2)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(5, 5)
  texture.anisotropy = 8
  return texture
}
