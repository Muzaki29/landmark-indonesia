import * as THREE from 'three'

const clamp = THREE.MathUtils.clamp

/** Looking around from one seat: drag to turn, pinch or wheel to zoom, arrow keys as well. */
export class Gaze {
  on = false
  private yaw = 0
  private pitch = 0
  private goal = { yaw: 0, pitch: 0, fov: 60 }
  private wide = 60
  private touches = new Map<number, [number, number]>()
  private spread = 0

  constructor(private camera: THREE.PerspectiveCamera, private canvas: HTMLElement, private still: () => boolean) {
    canvas.addEventListener('pointerdown', (e) => { if (this.on) { this.touches.set(e.pointerId, [e.clientX, e.clientY]); this.spread = 0; canvas.setPointerCapture(e.pointerId) } })
    canvas.addEventListener('pointermove', (e) => this.drag(e))
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(end, (e) => { this.touches.delete(e.pointerId); this.spread = 0 })
    canvas.addEventListener('wheel', (e) => { if (this.on) { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016)) } }, { passive: false })
    canvas.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
      if (!this.on || !step) return
      e.preventDefault()
      this.turn(step[0] * 0.14, step[1] * 0.1)
    })
  }

  /** Radians for one pixel of the page at the present zoom. */
  private get grain() { return THREE.MathUtils.degToRad(this.goal.fov) / innerHeight }
  private turn(yaw: number, pitch: number) { this.goal.yaw += yaw; this.goal.pitch = clamp(this.goal.pitch + pitch, -1.15, 1.25) }
  private zoom(by: number) { this.goal.fov = clamp(this.goal.fov * by, 12, Math.max(this.wide, 78)) }

  private drag(e: PointerEvent) {
    const was = this.touches.get(e.pointerId)
    if (!this.on || !was) return
    this.touches.set(e.pointerId, [e.clientX, e.clientY])
    // The picture follows the finger. With two fingers each one moves it half as far.
    const share = this.grain / this.touches.size
    this.turn((e.clientX - was[0]) * share, (e.clientY - was[1]) * share)
    if (this.touches.size !== 2) return
    const [a, b] = [...this.touches.values()], now = Math.hypot(a[0] - b[0], a[1] - b[1])
    if (this.spread) this.zoom(this.spread / Math.max(20, now))
    this.spread = now
  }

  /** Sit at `eye` and look at `at`. */
  face(eye: THREE.Vector3, at: THREE.Vector3, fov: number) {
    const d = at.clone().sub(eye)
    this.yaw = this.goal.yaw = Math.atan2(-d.x, -d.z)
    this.pitch = this.goal.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
    this.wide = this.goal.fov = fov
    this.camera.position.copy(eye)
    this.apply(fov)
  }

  private apply(fov: number) {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    if (Math.abs(this.camera.fov - fov) > 1e-3) { this.camera.fov = fov; this.camera.updateProjectionMatrix() }
  }

  /** Follow the wish of the visitor smoothly; true while the picture is still turning. */
  update(dt: number) {
    const k = this.still() ? 1 : 1 - Math.exp(-dt * 16), dy = this.goal.yaw - this.yaw, dp = this.goal.pitch - this.pitch, df = this.goal.fov - this.camera.fov
    if (Math.abs(dy) + Math.abs(dp) < 2e-4 && Math.abs(df) < 0.02) return false
    this.yaw += dy * k
    this.pitch += dp * k
    this.apply(this.camera.fov + df * k)
    return true
  }
}
