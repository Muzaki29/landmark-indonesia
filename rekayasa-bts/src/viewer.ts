import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { U, bakeNoise } from '../../film/src/engine/shared'
import { Sky, type Look } from '../../film/src/engine/sky'
import { ROOM } from './glow'

export interface Tier {
  name: 'ringan' | 'sedang' | 'tinggi'
  /** most pixels drawn per frame, in millions */
  pixels: number
  msaa: number
  shadow: number
  /** pictures averaged once the camera rests */
  refine: number
}

/** Exposure and colour of the picture, shared by the city and everything drawn on top of it. */
export const G = {
  uExposure: { value: 1 }, uContrast: { value: 1 }, uSaturation: { value: 1 },
  uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) },
}
export const GRADE = /* glsl */ `
uniform float uExposure, uContrast, uSaturation; uniform vec3 uLift, uGain;
vec3 filmic(vec3 x){ return ((x*(.22*x+.03)+.002)/(x*(.22*x+.30)+.06)) - .0333; }
vec3 grade(vec3 c){
  c *= uExposure; float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, uSaturation), 0.);
  c = clamp(filmic(c * 2.1) / filmic(vec3(11.2)), 0., 1.); c = pow(c, vec3(1. / 2.2)); c = (c - .5) * uContrast + .5;
  return clamp(c * uGain + uLift * (1. - c), 0., 1.);
}`

/** Middle of the mapped square: the widest shadow map is centred here. */
const HOME = new THREE.Vector3(200, 0, -300)

const halton = (i: number, b: number) => {
  let f = 1, r = 0
  while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) }
  return r
}
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }))
const uniforms = (q: FullScreenQuad) => (q.material as THREE.ShaderMaterial).uniforms

/**
 * Draws the city once while the camera moves and keeps the picture. When the
 * camera rests, more pictures with a slightly different sun, sky light and pixel
 * grid are averaged into it, which gives the soft light of the film. Routes,
 * vehicles and crowd lights are drawn over the kept picture every frame.
 */
export class Viewer {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly overlay = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(36, 1, 5, 42000)
  readonly target = new THREE.Vector3()
  readonly sky: Sky
  /** light for the vehicles, which are drawn outside the city picture */
  readonly carSun = new THREE.DirectionalLight(0xffffff, 1)
  private sun = new THREE.DirectionalLight(0xffffff, 1)
  private soft = new THREE.DirectionalLight(0xffffff, 0)
  private wide: THREE.DirectionalLightShadow
  private fit = new THREE.DirectionalLight().shadow
  private hdr: THREE.WebGLRenderTarget
  private kept: THREE.WebGLRenderTarget
  private chain: THREE.WebGLRenderTarget[] = []
  private blend: FullScreenQuad
  private down: FullScreenQuad
  private up: FullScreenQuad
  private finish: FullScreenQuad
  private look: Look | null = null
  private envKey = ''
  private count = 0
  private scale = 1
  private stale = true
  width = 1
  height = 1
  /** moves the middle of the picture, in shares of its width and height */
  readonly shift = new THREE.Vector2()
  /** share of the full resolution used while moving */
  pace = 1
  /** Set while the camera is inside the stadium: what shadows have to cover there. */
  room: { centre: THREE.Vector3; reach: number; /** radius of the pupil in metres: what stands close by is softer than the stage */ pupil: number } | null = null

  constructor(canvas: HTMLCanvasElement, readonly tier: Tier) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: tier.name !== 'ringan', powerPreference: 'high-performance' })
    r.toneMapping = THREE.NoToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    r.info.autoReset = false
    U.uNoise.value = bakeNoise()
    this.sky = new Sky(r)
    const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }
    this.hdr = new THREE.WebGLRenderTarget(4, 4, { ...half, samples: tier.msaa, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) })
    this.kept = new THREE.WebGLRenderTarget(4, 4, { ...half, depthBuffer: false })
    for (let i = 0; i < 6; i++) this.chain.push(new THREE.WebGLRenderTarget(4, 4, { ...half, depthBuffer: false }))

    this.wide = this.sun.shadow
    for (const [s, size] of [[this.wide, tier.shadow], [this.fit, tier.shadow], [this.soft.shadow, tier.shadow / 2]] as const) {
      s.mapSize.set(size, size)
      s.autoUpdate = false
      s.camera.near = 1
      s.radius = 1.4
      s.bias = -0.0002
    }
    this.sun.castShadow = this.soft.castShadow = true
    this.scene.add(this.sun, this.sun.target, this.soft, this.soft.target, this.sky.dome)
    this.overlay.add(this.carSun, this.carSun.target)

    this.blend = pass('varying vec2 vUv; uniform sampler2D t; uniform float k, s; void main(){ gl_FragColor = vec4(min(max(texture2D(t, vUv * s).rgb, 0.), vec3(40.)), k); }',
      { t: { value: this.hdr.texture }, k: { value: 1 }, s: { value: 1 } }, { transparent: true, blending: THREE.NormalBlending, premultipliedAlpha: false })
    this.down = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; return first > .5 ? c * smoothstep(.75, 2.4, max(c.r, max(c.g, c.b))) / (1. + .04 * max(c.r, max(c.g, c.b))) : c; }
      void main(){ vec3 c = s(vec2(0)) * .25 + (s(vec2(1,1)) + s(vec2(-1,1)) + s(vec2(1,-1)) + s(vec2(-1,-1))) * .125 + (s(vec2(2,0)) + s(vec2(-2,0)) + s(vec2(0,2)) + s(vec2(0,-2))) * .0625; gl_FragColor = vec4(c, 1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } })
    this.up = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = vec3(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) c += texture2D(t, vUv + vec2(x,y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.) / 16.; gl_FragColor = vec4(c * .85, 1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true })
    // The city's depth is handed to the screen as well, so things drawn later still hide behind buildings.
    this.finish = pass(`varying vec2 vUv; uniform sampler2D t, b; uniform highp sampler2D z; uniform float bloom, vignette, s; ${GRADE}
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 d = vUv - .5; vec3 c = texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * bloom;
        c = grade(c * (1. - vignette * smoothstep(.12, .62, dot(d, d)))); c += (h(gl_FragCoord.xy) - .5) / 160.;
        gl_FragColor = vec4(c, 1.); gl_FragDepth = texture2D(z, vUv * s).r; }`,
      { t: { value: this.kept.texture }, b: { value: this.chain[0].texture }, z: { value: this.hdr.depthTexture }, bloom: { value: 0 }, vignette: { value: 0 }, s: { value: 1 }, ...G },
      { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth })
  }

  resize(cssWidth: number, cssHeight: number, dpr: number) {
    const ratio = Math.min(dpr, 2, Math.sqrt(this.tier.pixels * 1e6 / (cssWidth * cssHeight)))
    const w = Math.max(2, Math.round(cssWidth * ratio)), h = Math.max(2, Math.round(cssHeight * ratio))
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(w, h, false)
    this.hdr.setSize(w, h)
    this.kept.setSize(w, h)
    // Glow is soft anyway; modest devices start it from a quarter of the size instead of half.
    const skip = this.tier.name === 'tinggi' ? 0 : 1
    let cw = w >> skip, ch = h >> skip
    for (const t of this.chain) { cw = Math.max(2, cw >> 1); ch = Math.max(2, ch >> 1); t.setSize(cw, ch) }
    this.width = w
    this.height = h
    this.camera.aspect = cssWidth / cssHeight
    this.camera.updateProjectionMatrix()
    this.invalidate()
  }

  setLook(look: Look) {
    this.look = look
    this.sky.apply(look)
    G.uExposure.value = look.exposure
    G.uContrast.value = look.contrast
    G.uSaturation.value = look.saturation
    G.uLift.value.set(...look.shadowTint)
    G.uGain.value.set(...look.lightTint)
    const u = uniforms(this.finish)
    u.bloom.value = look.bloom * 0.22
    u.vignette.value = look.vignette
    const key = [look.sunAz, look.sunEl, look.clouds, look.sky, look.horizon, look.zenith].flat().map((v) => v.toFixed(2)).join()
    if (key !== this.envKey) {
      this.envKey = key
      this.scene.environment = this.overlay.environment = this.sky.environment()
    }
    this.sun.color.setRGB(...look.sun)
    this.sun.intensity = look.sunPower
    this.carSun.color.copy(this.sun.color)
    this.carSun.intensity = look.sunPower
    this.carSun.position.copy(U.uSunDir.value).multiplyScalar(1000)
    this.aim(this.sun, this.wide, U.uSunDir.value, HOME, 3900)
    this.stale = true
    this.invalidate()
  }

  /** Prepare all shaders without freezing the page. They differ per target, so each scene is prepared for its own. */
  async warm() {
    const r = this.renderer
    r.setRenderTarget(this.hdr)
    const city = r.compileAsync(this.scene, this.camera)
    r.setRenderTarget(null)
    await Promise.all([city, r.compileAsync(this.overlay, this.camera)])
  }

  /** Something that casts shadows was added. */
  refreshShadows() { this.stale = true; this.invalidate() }

  /** The kept picture no longer fits; start again. */
  invalidate() { this.count = 0 }
  get settled() { return this.count > this.tier.refine }

  private aim(light: THREE.DirectionalLight, shadow: THREE.DirectionalLightShadow, dir: THREE.Vector3, centre: THREE.Vector3, reach: number) {
    light.shadow = shadow
    light.position.copy(centre).addScaledVector(dir, reach + 900)
    light.target.position.copy(centre)
    light.updateMatrixWorld()
    light.target.updateMatrixWorld()
    const c = shadow.camera as THREE.OrthographicCamera
    c.left = c.bottom = -reach
    c.right = c.top = reach
    c.far = (reach + 900) * 2
    c.updateProjectionMatrix()
    shadow.normalBias = reach * 2 / shadow.mapSize.x * 0.9
  }

  /** Add one picture to the kept one. While moving, that is the only one. */
  private capture(moving: boolean) {
    const r = this.renderer, look = this.look, cam = this.camera, i = this.count
    if (!look) return
    r.info.reset()
    const s = this.scale = moving ? this.pace : 1, w = Math.max(2, Math.round(this.width * s)), h = Math.max(2, Math.round(this.height * s))
    const sun = U.uSunDir.value.clone(), refined = i > 0 && !moving, home = this.room?.centre ?? HOME, all = this.room?.reach ?? 3900
    if (this.stale) {
      this.aim(this.sun, this.wide, sun, home, all)
      this.wide.needsUpdate = this.soft.shadow.needsUpdate = true
      this.aim(this.soft, this.soft.shadow, new THREE.Vector3(0.1, 1, 0.1).normalize(), this.room?.centre ?? this.target, this.room?.reach ?? 1500)
      r.shadowMap.needsUpdate = true
      this.stale = false
    }
    if (refined) {
      // Shadows are fitted to what the camera sees; sun and sky take turns, so each picture costs one of them.
      const reach = this.room?.reach ?? Math.min(3600, Math.max(260, cam.position.distanceTo(this.target) * 1.15)), centre = this.room?.centre ?? this.target.clone().addScaledVector(this.target.clone().sub(cam.position).setY(0).normalize(), reach * 0.35)
      if (i % 2) {
        const a = halton(i, 3) * Math.PI * 2, d = Math.sqrt(halton(i, 2)) * 0.014
        this.aim(this.sun, this.fit, sun.clone().add(new THREE.Vector3(Math.cos(a) * d, Math.sin(a * 1.7) * d * 0.6, Math.sin(a) * d)).normalize(), centre, reach)
        this.fit.needsUpdate = true
      }
      if (i % 2 === 0 || i === 1) {
        const n = (i >> 1) + 1, y = 0.08 + 0.92 * halton(n, 2), a = n * 2.399963 + 0.7, q = Math.sqrt(1 - y * y), dir = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q)
        this.sky.radiance(dir, this.soft.color)
        this.soft.intensity = Math.PI * 1.75
        this.aim(this.soft, this.soft.shadow, dir, centre, reach)
        this.soft.shadow.needsUpdate = true
      }
      U.uAmbient.value.set(0.22, 0)
      r.shadowMap.needsUpdate = true
    } else {
      this.aim(this.sun, this.wide, sun, home, all)
      this.soft.intensity = 0
      // Under the roof only part of the sky is seen.
      U.uAmbient.value.set(0.2, this.room ? 0.4 : 0.92)
    }
    const near = this.room ? 0.22 : THREE.MathUtils.clamp(cam.position.y * 0.05, 2, 60)
    if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix() }
    const aim = (dx: number, dy: number) => cam.setViewOffset(this.width, this.height, this.shift.x * this.width + dx, this.shift.y * this.height + dy, this.width, this.height)
    if (refined) aim(halton(i, 2) - 0.5, halton(i, 3) - 0.5); else aim(0, 0)
    const stand = cam.position.clone(), pupil = refined ? this.room?.pupil ?? 0 : 0
    if (pupil) {
      const a = i * 2.399963, d = Math.sqrt((i % this.tier.refine + 0.5) / this.tier.refine) * pupil
      cam.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), Math.cos(a) * d).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), Math.sin(a) * d)
    }
    cam.updateMatrixWorld()
    this.hdr.viewport.set(0, 0, w, h)
    this.hdr.scissor.set(0, 0, w, h)
    this.hdr.scissorTest = s < 1
    ROOM.uPx.value = h / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    r.setRenderTarget(this.hdr)
    r.clear()
    r.render(this.scene, cam)
    if (refined) aim(0, 0)
    cam.position.copy(stand)
    cam.updateMatrixWorld()
    const b = uniforms(this.blend)
    // The first, plain picture counts as three, so the light settles instead of flickering.
    b.k.value = refined ? 1 / (i + 3) : 1
    b.s.value = s
    r.autoClear = false
    r.setRenderTarget(this.kept)
    this.blend.render(r)
    this.bloom()
    r.autoClear = true
    this.count = moving ? 0 : i + 1
  }

  private bloom() {
    const r = this.renderer, d = uniforms(this.down), u = uniforms(this.up)
    let src = this.kept
    this.chain.forEach((t, i) => {
      d.t.value = src.texture
      d.px.value.set(1 / src.width, 1 / src.height)
      d.first.value = i === 0 ? 1 : 0
      r.setRenderTarget(t)
      this.down.render(r)
      src = t
    })
    for (let i = this.chain.length - 1; i > 0; i--) {
      u.t.value = this.chain[i].texture
      u.px.value.set(1 / this.chain[i].width, 1 / this.chain[i].height)
      r.setRenderTarget(this.chain[i - 1])
      this.up.render(r)
    }
  }

  /** One frame on screen: the city if needed, then everything that moves on top of it. */
  draw(moving: boolean, refine = true) {
    const r = this.renderer
    if (moving || (refine && !this.settled)) this.capture(moving)
    uniforms(this.finish).s.value = this.scale
    r.setRenderTarget(null)
    r.autoClear = false
    r.clear()
    this.finish.render(r)
    ROOM.uPx.value = this.height / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    r.render(this.overlay, this.camera)
    r.autoClear = true
  }
}
