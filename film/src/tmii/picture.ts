import * as THREE from 'three'
import { SunLight } from 'three/examples/jsm/lights/SunLight.js'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { Shot } from '../engine/pipeline'
import { DAYLIGHT, type Exposure } from './exposure'
import { Firmament, type Day } from './firmament'
import { L } from './light'

const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
const halton = (i: number, b: number) => {
  let f = 1, r = 0
  while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) }
  return r
}

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }))
const uniforms = (quad: FullScreenQuad) => (quad.material as THREE.ShaderMaterial).uniforms

/**
 * Takes one photograph from many. Every sub-frame moves time, the pixel grid,
 * the sun on its disc, one piece of the sky and the point on the lens. The
 * average holds motion blur, clean edges, soft shadows, shade under trees and
 * depth of field, the way an open shutter would gather them.
 */
export class Picture {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly sky: Firmament
  readonly sun = new SunLight(0xffffff, 1)
  readonly skyLight = new SunLight(0xffffff, 1)
  /** objects left out of the view that water mirrors, first of all the water */
  readonly notMirrored: THREE.Object3D[] = []
  exposure: Exposure = DAYLIGHT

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

  constructor(canvas: HTMLCanvasElement, readonly width: number, readonly height: number) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true, preserveDrawingBuffer: true })
    r.setPixelRatio(1)
    r.setSize(width, height, false)
    r.toneMapping = THREE.NoToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    r.info.autoReset = false
    this.sky = new Firmament(r)

    const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }
    this.hdr = new THREE.WebGLRenderTarget(width, height, { ...half, depthTexture: new THREE.DepthTexture(width, height, THREE.FloatType) })
    this.accum = new THREE.WebGLRenderTarget(width, height, { ...half, type: THREE.FloatType, depthBuffer: false })
    // Smaller copies give the blurred reflection of water that is rough within one pixel.
    this.mirror = new THREE.WebGLRenderTarget(Math.round(width * 0.7), Math.round(height * 0.7), { ...half, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 16 })
    for (let i = 0, w = width, h = height; i < 7; i++) {
      w = Math.max(2, w >> 1); h = Math.max(2, h >> 1)
      this.chain.push(new THREE.WebGLRenderTarget(w, h, { ...half, depthBuffer: false }))
    }
    this.sun.castShadow = this.skyLight.castShadow = true
    this.sun.shadow.mapSize.set(4096, 4096)
    this.skyLight.shadow.mapSize.set(1536, 1536)
    // Depth is reversed here, so a positive bias is the one that prevents false self-shadowing.
    this.sun.shadow.bias = this.skyLight.shadow.bias = 0.00006
    this.sun.shadow.radius = 1
    this.skyLight.shadow.radius = 2.2
    this.scene.add(this.sun, this.skyLight, this.sky.dome)
    this.blank.needsUpdate = true
    L.uMirrorMap.value = this.blank

    this.add = pass('varying vec2 vUv; uniform sampler2D t; uniform float k; void main(){ vec3 c = texture2D(t, vUv).rgb; c = min(max(c, 0.), vec3(260.)); gl_FragColor = vec4(c * k, k); }',
      { t: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true })
    this.down = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      vec3 s(float x, float y){ return texture2D(t, vUv + vec2(x, y) * px).rgb; }
      void main(){ vec3 c = s(0.,0.) * .25 + (s(1.,1.) + s(-1.,1.) + s(1.,-1.) + s(-1.,-1.)) * .125 + (s(2.,0.) + s(-2.,0.) + s(0.,2.) + s(0.,-2.)) * .0625; gl_FragColor = vec4(c, 1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() } })
    this.up = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = vec3(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) c += texture2D(t, vUv + vec2(x,y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.) / 16.; gl_FragColor = vec4(c, .55); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true })
    this.finish = pass(`varying vec2 vUv; uniform sampler2D t, b; uniform float flare, gain, contrast, saturation, vignette, grain, seed; uniform vec3 balance; uniform vec2 aspect, px;
      /** Camera curve: more contrast than the eye sees, a soft shoulder, as cameras save their pictures. */
      vec3 develop(vec2 uv){
        vec3 c = mix(texture2D(t, uv).rgb, texture2D(b, uv).rgb, flare) * balance * gain;
        c = 1. - exp(-1.22 * .18 * pow(max(c, 0.) / .18, vec3(contrast)));
        c = clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, saturation), 0., 1.);
        return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
      }
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031 + seed); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){
        vec2 d = (vUv - .5) * aspect; float r2 = dot(d, d);
        vec2 ca = (vUv - .5) * r2 * .0011;
        vec3 c = develop(vUv);
        c.r = mix(c.r, develop(vUv + ca).r, .8); c.b = mix(c.b, develop(vUv - ca).b, .8);
        // The small sharpening every camera applies when it saves a picture.
        vec3 soft = (develop(vUv + vec2(px.x, 0.)) + develop(vUv - vec2(px.x, 0.)) + develop(vUv + vec2(0., px.y)) + develop(vUv - vec2(0., px.y))) * .25;
        c += clamp((c - soft) * .38, -.05, .05);
        c *= 1. - vignette * smoothstep(.08, .6, r2);
        float l = dot(c, vec3(.2126, .7152, .0722)); vec2 g = gl_FragCoord.xy;
        float n = (h(g) + h(g + 57.) + h(g * .73 + 11.) - 1.5) * .66;
        c += n * grain * (1. - .55 * l) * smoothstep(-.02, .12, l);
        gl_FragColor = vec4(clamp(c, 0., 1.), 1.); }`,
      { t: { value: this.accum.texture }, b: { value: this.chain[0].texture }, flare: { value: 0 }, gain: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 }, vignette: { value: 0 }, grain: { value: 0 }, seed: { value: 0 },
        balance: { value: new THREE.Vector3(1, 1, 1) }, px: { value: new THREE.Vector2(1 / width, 1 / height) }, aspect: { value: new THREE.Vector2(Math.min(1, width / height), Math.min(1, height / width)) } })
  }

  setDay(day: Day) { this.scene.environment = this.sky.apply(day) }

  /** `at(u)` moves the world and returns the camera for sub-frame position u in 0..1. */
  render(samples: number, frame: number, at: (u: number) => Shot) {
    const r = this.renderer, dir = new THREE.Vector3(), light = new THREE.Color(), day = this.sky.day
    if (!day) throw new Error('setDay must run before render')
    r.info.reset()
    r.setRenderTarget(this.accum)
    r.setClearColor(0, 0)
    r.clear()
    // The dither visits evenly spaced thresholds, each far from the last, and starts elsewhere in every film frame.
    let hop = Math.max(1, Math.round(samples * 0.618))
    while (samples > 1 && gcd(hop, samples) > 1) hop++
    for (let i = 0; i < samples; i++) {
      const shot = at((i + 0.5) / samples), cam = shot.camera
      cam.aspect = this.width / this.height
      cam.clearViewOffset()
      cam.updateProjectionMatrix()
      this.lens(cam, shot, halton(i + 1, 5), halton(i + 1, 7))
      cam.setViewOffset(this.width, this.height, halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5, this.width, this.height)
      cam.updateMatrixWorld(true)
      L.uSub.value = (((i * hop) % samples + 0.5) / samples + frame * 0.7548777) % 1

      // Sun: a point on its disc, a little enlarged by haze. The points are spread evenly for every
      // number of samples, because a low sun moves the end of a long shadow by many metres.
      const a = i * 2.399963 + 2.1, rad = Math.sqrt((i + 0.5) / samples) * 0.0085, up = Math.abs(this.sky.sun.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
      const side = new THREE.Vector3().crossVectors(up, this.sky.sun).normalize(), over = new THREE.Vector3().crossVectors(this.sky.sun, side)
      dir.copy(this.sky.sun).addScaledVector(side, Math.cos(a) * rad).addScaledVector(over, Math.sin(a) * rad).normalize()
      this.sun.position.copy(dir).multiplyScalar(100)
      this.sun.color.copy(L.uSunLight.value).add(this.sky.glow)
      this.sun.intensity = this.sky.sun.y > 0 ? 1 : 0
      this.sun.shadow.camera.far = shot.shadowFar
      this.sun.shadow.normalBias = shot.shadowFar * 0.00042

      this.sky.part(i, samples, dir, light)
      this.skyLight.position.copy(dir).multiplyScalar(100)
      this.skyLight.color.copy(light)
      this.skyLight.intensity = Math.PI * 2 * 0.98
      this.skyLight.shadow.camera.far = shot.shadowFar
      this.skyLight.shadow.normalBias = shot.shadowFar * 0.0011
      this.scene.updateMatrixWorld()

      // The mirrored view borrows the shadows fitted to the real camera.
      r.shadowMap.needsUpdate = true
      if (i === 0) {
        r.setRenderTarget(this.hdr)
        r.render(this.scene, cam)
      }
      this.reflect(cam)
      r.shadowMap.needsUpdate = true
      r.setRenderTarget(this.hdr)
      r.clear()
      r.render(this.scene, cam)
      const u = uniforms(this.add)
      u.t.value = this.hdr.texture
      u.k.value = 1 / samples
      r.autoClear = false
      r.setRenderTarget(this.accum)
      this.add.render(r)
      r.autoClear = true
    }
    this.develop(frame)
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

  /** The scene seen from below the water, a little wider than the picture so waves never look past its edge. */
  private reflect(cam: THREE.PerspectiveCamera) {
    const r = this.renderer, m = this.mirrorCamera, f = cam.getWorldDirection(new THREE.Vector3())
    m.copy(cam)
    m.clearViewOffset()
    m.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * 1.16))
    m.updateProjectionMatrix()
    m.position.set(cam.position.x, 2 * L.uMirrorLevel.value - cam.position.y, cam.position.z)
    if (Math.hypot(f.x, f.z) < 0.01) m.up.set(0, 0, -1)
    else m.up.set(0, 1, 0)
    m.lookAt(m.position.clone().add(new THREE.Vector3(f.x, -f.y, f.z)))
    m.updateMatrixWorld(true)
    L.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse)
    const hidden = this.notMirrored.filter((o) => o.visible)
    hidden.forEach((o) => { o.visible = false })
    const update = r.shadowMap.needsUpdate
    r.shadowMap.needsUpdate = false
    L.uMirror.value = 1
    L.uMirrorMap.value = this.blank
    r.setRenderTarget(this.mirror)
    r.clear()
    r.render(this.scene, m)
    L.uMirror.value = 0
    L.uMirrorMap.value = this.mirror.texture
    r.shadowMap.needsUpdate = update
    hidden.forEach((o) => { o.visible = true })
  }

  private develop(frame: number) {
    const r = this.renderer, d = uniforms(this.down), u = uniforms(this.up), e = this.exposure
    let src = this.accum
    for (const t of this.chain) {
      d.t.value = src.texture
      d.px.value.set(1 / src.width, 1 / src.height)
      r.setRenderTarget(t)
      this.down.render(r)
      src = t
    }
    r.autoClear = false
    for (let i = this.chain.length - 1; i > 0; i--) {
      u.t.value = this.chain[i].texture
      u.px.value.set(1 / this.chain[i].width, 1 / this.chain[i].height)
      r.setRenderTarget(this.chain[i - 1])
      this.up.render(r)
    }
    r.autoClear = true
    const f = uniforms(this.finish)
    f.flare.value = e.flare
    f.gain.value = 2 ** e.stops
    f.balance.value.set(e.warm, 1, e.cool)
    f.contrast.value = e.contrast
    f.saturation.value = e.saturation
    f.vignette.value = e.vignette
    f.grain.value = e.grain
    f.seed.value = ((frame % 89) * 0.618034) % 1
    r.setRenderTarget(null)
    this.finish.render(r)
  }

  /** Average colour of parts of the picture before the camera curve, for calibration against photographs. */
  measure(x: number, y: number, w: number, h: number) {
    const out = new Float32Array(w * h * 4), sum = [0, 0, 0]
    this.renderer.readRenderTargetPixels(this.accum, x, this.height - y - h, w, h, out)
    for (let i = 0; i < out.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += out[i + k] / (w * h)
    return sum
  }
}
