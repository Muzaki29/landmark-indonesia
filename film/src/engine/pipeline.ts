import * as THREE from 'three'
import { SunLight } from 'three/examples/jsm/lights/SunLight.js'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { U } from './shared'
import { Sky, type Look } from './sky'

const halton = (i: number, b: number) => {
  let f = 1, r = 0
  while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) }
  return r
}

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }))

export interface Shot {
  camera: THREE.PerspectiveCamera
  /** metres in front of the camera where shadows stop */
  shadowFar: number
  /** aperture radius in metres and focus distance; 0 keeps everything sharp */
  aperture?: number
  focus?: number
}

/**
 * Draws each film frame many times and averages the results. Every sub-frame
 * moves time, the pixel grid, the sun's position on its disc and the direction
 * of one sky light. The average gives motion blur, smooth edges, soft shadows,
 * sky occlusion and depth of field from the same loop.
 */
export class Pipeline {
  readonly renderer: THREE.WebGLRenderer
  readonly sky: Sky
  readonly scene = new THREE.Scene()
  readonly sun = new SunLight(0xffffff, 1)
  readonly skyLight = new SunLight(0xffffff, 1)
  /** objects left out of the mirrored view, such as the road itself */
  readonly notMirrored: THREE.Object3D[] = []
  /** replaces the plain averaging pass, so an effect can use the depth of each sub-frame */
  blend: FullScreenQuad | null = null
  beforeBlend: ((camera: THREE.PerspectiveCamera, sub: number) => void) | null = null

  private hdr: THREE.WebGLRenderTarget
  private accum: THREE.WebGLRenderTarget
  private mirror: THREE.WebGLRenderTarget
  private chain: THREE.WebGLRenderTarget[] = []
  private mirrorCamera = new THREE.PerspectiveCamera()
  private blank = new THREE.DataTexture(new Uint8Array(4), 1, 1)
  private add: FullScreenQuad
  private down: FullScreenQuad
  private up: FullScreenQuad
  private finish: FullScreenQuad
  private look: Look | null = null
  private envKey = ''

  constructor(canvas: HTMLCanvasElement, readonly width: number, readonly height: number) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true, preserveDrawingBuffer: true })
    r.setPixelRatio(1)
    r.setSize(width, height, false)
    r.toneMapping = THREE.NoToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    r.info.autoReset = false
    this.sky = new Sky(r)

    const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }
    this.hdr = new THREE.WebGLRenderTarget(width, height, { ...half, depthTexture: new THREE.DepthTexture(width, height, THREE.FloatType) })
    this.accum = new THREE.WebGLRenderTarget(width, height, { ...half, type: THREE.FloatType, depthBuffer: false })
    this.mirror = new THREE.WebGLRenderTarget(width >> 1, height >> 1, half)
    for (let i = 0, w = width, h = height; i < 6; i++) {
      w = Math.max(2, w >> 1); h = Math.max(2, h >> 1)
      this.chain.push(new THREE.WebGLRenderTarget(w, h, { ...half, depthBuffer: false }))
    }

    this.sun.castShadow = this.skyLight.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.skyLight.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.normalBias = 0.12
    this.skyLight.shadow.normalBias = 0.25
    // Depth is reversed here, so a positive bias is the one that prevents false self-shadowing.
    this.sun.shadow.bias = this.skyLight.shadow.bias = 0.0001
    this.sun.shadow.radius = 1.2
    this.skyLight.shadow.radius = 2.5
    this.scene.add(this.sun, this.skyLight, this.sky.dome)
    U.uMirrorMap.value = this.blank
    this.blank.needsUpdate = true

    this.add = pass('varying vec2 vUv; uniform sampler2D t; uniform float k; void main(){ vec3 c = texture2D(t, vUv).rgb; c = min(max(c, 0.), vec3(48.)); gl_FragColor = vec4(c * k, k); }',
      { t: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true })
    this.down = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; return first > .5 ? c * smoothstep(.75, 2.4, max(c.r, max(c.g, c.b))) / (1. + .04 * max(c.r, max(c.g, c.b))) : c; }
      void main(){ vec3 c = s(vec2(0)) * .25 + (s(vec2(1,1)) + s(vec2(-1,1)) + s(vec2(1,-1)) + s(vec2(-1,-1))) * .125 + (s(vec2(2,0)) + s(vec2(-2,0)) + s(vec2(0,2)) + s(vec2(0,-2))) * .0625; gl_FragColor = vec4(c, 1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } })
    this.up = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = vec3(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) c += texture2D(t, vUv + vec2(x,y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.) / 16.; gl_FragColor = vec4(c * .85, 1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true })
    this.finish = pass(`varying vec2 vUv; uniform sampler2D t, b; uniform float bloom, exposure, contrast, saturation, vignette, seed; uniform vec3 lift, gain; uniform vec2 aspect;
      // Filmic curve after Hable, with a soft shoulder so bright signs keep their colour.
      vec3 curve(vec3 x){ return ((x*(.22*x+.03)+.002)/(x*(.22*x+.30)+.06)) - .0333; }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
      void main(){
        vec2 d = (vUv - .5) * aspect; float r2 = dot(d, d);
        vec2 ca = (vUv - .5) * r2 * .0022;
        vec3 c = vec3(texture2D(t, vUv + ca).r, texture2D(t, vUv).g, texture2D(t, vUv - ca).b);
        c += texture2D(b, vUv).rgb * bloom;
        c *= exposure * (1. - vignette * smoothstep(.12, .62, r2));
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = max(mix(vec3(l), c, saturation), 0.);
        c = curve(c * 2.1) / curve(vec3(11.2));
        c = clamp(c, 0., 1.);
        c = pow(c, vec3(1. / 2.2));
        c = (c - .5) * contrast + .5;
        c = c * gain + lift * (1. - c);
        c += (h(gl_FragCoord.xy) - .5) * .022 * (1. - .5 * l);
        gl_FragColor = vec4(clamp(c, 0., 1.), 1.); }`,
      { t: { value: this.accum.texture }, b: { value: this.chain[0].texture }, bloom: { value: 0 }, exposure: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 }, vignette: { value: 0 }, seed: { value: 0 }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) }, aspect: { value: new THREE.Vector2(Math.min(1, width / height), Math.min(1, height / width)) } })
  }

  /** Set weather and light. The sky reflection is rebuilt only when the light changed. */
  setLook(look: Look) {
    this.look = look
    this.sky.apply(look)
    const key = [look.sunAz, look.sunEl, look.clouds, look.cloudDark, look.sky, look.horizon, look.zenith].flat().map((v) => v.toFixed(2)).join()
    if (key !== this.envKey) {
      this.envKey = key
      this.scene.environment = this.sky.environment()
    }
  }

  /** `at(u)` moves the world and returns the camera for sub-frame position u in 0..1. */
  render(samples: number, frame: number, at: (u: number) => Shot) {
    const { renderer: r, look } = this
    if (!look) throw new Error('setLook must run before render')
    const dir = new THREE.Vector3(), radiance = new THREE.Color(), sunBase = U.uSunDir.value.clone()
    r.info.reset()
    r.setRenderTarget(this.accum)
    r.setClearColor(0, 0)
    r.clear()
    for (let i = 0; i < samples; i++) {
      const shot = at((i + 0.5) / samples)
      const cam = shot.camera
      cam.aspect = this.width / this.height
      cam.clearViewOffset()
      cam.updateProjectionMatrix()
      const jx = halton(i + 1, 2) - 0.5, jy = halton(i + 1, 3) - 0.5
      this.lens(cam, shot, halton(i + 1, 5), halton(i + 1, 7))
      cam.setViewOffset(this.width, this.height, jx, jy, this.width, this.height)
      cam.updateMatrixWorld(true)
      U.uJitter.value.set(halton(i + 1, 11) - 0.5, halton(i + 1, 13) - 0.5)

      // Sun: a point on a slightly enlarged disc. Lightning borrows the same light.
      const a = halton(i + 1, 3) * Math.PI * 2, rad = Math.sqrt(halton(i + 1, 2)) * (0.012 + 0.05 * look.cloudDark)
      dir.copy(sunBase).add(new THREE.Vector3(Math.cos(a) * rad, Math.sin(a * 1.7) * rad * 0.6, Math.sin(a) * rad)).normalize()
      this.sun.position.copy(dir).multiplyScalar(100)
      this.sun.color.setRGB(...look.sun)
      this.sun.intensity = look.sunPower
      this.sun.shadow.camera.far = shot.shadowFar
      // A wider shadow area has coarser texels, so surfaces need a larger offset to stay clean.
      this.sun.shadow.normalBias = shot.shadowFar * 0.0009
      this.skyLight.shadow.normalBias = Math.min(shot.shadowFar, 900) * 0.0013

      // Sky: one direction of the hemisphere per sub-frame, weighted so the average is right.
      const y = 0.06 + 0.94 * ((i + 0.5) / samples), phi = i * 2.399963 + 0.7, q = Math.sqrt(1 - y * y)
      dir.set(Math.cos(phi) * q, y, Math.sin(phi) * q)
      this.sky.radiance(dir, radiance)
      this.skyLight.position.copy(dir).multiplyScalar(100)
      this.skyLight.color.copy(radiance).addScalar(U.uFlash.value * 0.42)
      this.skyLight.intensity = Math.PI * 1.75
      this.skyLight.shadow.camera.far = Math.min(shot.shadowFar, 900)
      this.scene.updateMatrixWorld()

      if (look.wet > 0.02) {
        // The mirrored view reuses the shadows of the previous sub-frame, because
        // refitting them to the camera below the road would spoil the main view.
        if (i === 0) {
          r.shadowMap.needsUpdate = true
          r.setRenderTarget(this.hdr)
          r.render(this.scene, cam)
        }
        this.drawMirror(cam)
      }
      r.shadowMap.needsUpdate = true
      r.setRenderTarget(this.hdr)
      r.clear()
      r.render(this.scene, cam)
      const quad = this.blend ?? this.add, m = quad.material as THREE.ShaderMaterial
      this.beforeBlend?.(cam, i)
      if (m.uniforms.depth) m.uniforms.depth.value = this.hdr.depthTexture
      m.uniforms.t.value = this.hdr.texture
      m.uniforms.k.value = 1 / samples
      r.autoClear = false
      r.setRenderTarget(this.accum)
      quad.render(r)
      r.autoClear = true
    }
    U.uSunDir.value.copy(sunBase)
    this.grade(frame, look)
  }

  private lens(cam: THREE.PerspectiveCamera, shot: Shot, u: number, v: number) {
    if (!shot.aperture || !shot.focus) return
    const a = u * Math.PI * 2, r = Math.sqrt(v) * shot.aperture
    cam.updateMatrixWorld(true)
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
    const target = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(shot.focus).add(cam.position)
    cam.position.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r)
    cam.up.copy(up)
    cam.lookAt(target)
  }

  /** The scene seen from below the road surface, for reflections in standing water. */
  private drawMirror(cam: THREE.PerspectiveCamera) {
    const r = this.renderer, m = this.mirrorCamera
    const f = cam.getWorldDirection(new THREE.Vector3())
    m.copy(cam)
    m.position.set(cam.position.x, -cam.position.y, cam.position.z)
    m.up.set(0, 1, 0)
    m.lookAt(m.position.clone().add(new THREE.Vector3(f.x, -f.y, f.z)))
    m.updateMatrixWorld(true)
    U.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse)
    const hidden = this.notMirrored.filter((o) => o.visible)
    hidden.forEach((o) => { o.visible = false })
    U.uMirror.value = 1
    U.uMirrorMap.value = this.blank
    r.setRenderTarget(this.mirror)
    r.clear()
    r.render(this.scene, m)
    U.uMirror.value = 0
    U.uMirrorMap.value = this.mirror.texture
    hidden.forEach((o) => { o.visible = true })
  }

  private grade(frame: number, look: Look) {
    const r = this.renderer, d = (this.down.material as THREE.ShaderMaterial).uniforms, u = (this.up.material as THREE.ShaderMaterial).uniforms
    let src = this.accum
    this.chain.forEach((t, i) => {
      d.t.value = src.texture
      d.px.value.set(1 / src.width, 1 / src.height)
      d.first.value = i === 0 ? 1 : 0
      r.setRenderTarget(t)
      this.down.render(r)
      src = t
    })
    r.autoClear = false
    for (let i = this.chain.length - 1; i > 0; i--) {
      u.t.value = this.chain[i].texture
      u.px.value.set(1 / this.chain[i].width, 1 / this.chain[i].height)
      r.setRenderTarget(this.chain[i - 1])
      this.up.render(r)
    }
    r.autoClear = true
    const f = (this.finish.material as THREE.ShaderMaterial).uniforms
    f.bloom.value = look.bloom * 0.22
    f.exposure.value = look.exposure
    f.contrast.value = look.contrast
    f.saturation.value = look.saturation
    f.vignette.value = look.vignette
    f.seed.value = (frame % 97) * 1.37
    f.lift.value.set(...look.shadowTint)
    f.gain.value.set(...look.lightTint)
    r.setRenderTarget(null)
    this.finish.render(r)
  }
}
