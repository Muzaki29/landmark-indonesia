import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { direction } from '../engine/sky'
import { clamp, random } from '../engine/shared'
import { Air, type AirMix, type RGB } from './atmosphere'
import { DAYLIGHT } from './exposure'
import { L, SKY_UV } from './light'

export interface Day {
  /** compass bearing and height of the sun, in degrees */
  sunAz: number
  sunEl: number
  air: AirMix
  /** strength of sunlight above the air, in this film's units */
  power: number
  /** share of sunlight that thin veils in front of the sun let through */
  direct: number
  /** how much thicker the haze is near the ground than its average says */
  near: number
  /** extra light low above the horizon, from haze that is lit by other haze; fitted to the reference photo */
  rim: RGB
  /** share of the sky that heaped clouds cover, and where they start and end in metres */
  clouds: number
  cloudBase: number
  cloudTop: number
  /** thin streaks of ice cloud, 0..1 */
  veil: number
  /** 0 for the soft heaps far away in the first picture, 1 for small billowing ones overhead */
  torn: number
  /** moves the cloud field, so scenes do not share one sky */
  drift: [number, number]
  /** share of light that the ground around the camera throws back: little over lawns and trees, more on a paved square */
  ground: RGB
  /** brightness of a town at night on the sky above it */
  town: RGB
  /** 0 by day; turns on lamps */
  lamps: number
}

export const AFTERNOON: Day = {
  sunAz: 249, sunEl: 19, air: { haze: 0.22, hazeHeight: 1200, forward: 0.72 }, power: 12, direct: 0.9, near: 0.75, rim: [0.16, 0.3, 0.34],
  clouds: 0.12, cloudBase: 900, cloudTop: 2300, veil: 0.3, torn: 0, drift: [0, 0], ground: [0.09, 0.1, 0.075], town: [0, 0, 0], lamps: 0,
}

/** `gathered` at the moment of the reference photo. */
const PHOTO_LIGHT: RGB = [1.7758, 1.1408, 0.811]

/** Repeating three-dimensional noise: round billows at three sizes and one smooth field. */
function billows(size = 64) {
  const rnd = random(31), data = new Uint8Array(size ** 3 * 4)
  const cells = (n: number) => Float32Array.from({ length: n * n * n * 3 }, rnd)
  const layers = [4, 8, 16, 32].map((n) => ({ n, p: cells(n) }))
  const worley = ({ n, p }: { n: number; p: Float32Array }, x: number, y: number, z: number) => {
    const fx = x * n, fy = y * n, fz = z * n, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz)
    let best = 9
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      const a = (ix + i + n) % n, b = (iy + j + n) % n, c = (iz + k + n) % n, q = (a + b * n + c * n * n) * 3
      const dx = ix + i + p[q] - fx, dy = iy + j + p[q + 1] - fy, dz = iz + k + p[q + 2] - fz
      best = Math.min(best, dx * dx + dy * dy + dz * dz)
    }
    return 1 - Math.min(1, Math.sqrt(best))
  }
  const lattice = [4, 8, 16].map((n) => ({ n, v: Float32Array.from({ length: n ** 3 }, rnd) }))
  const value = ({ n, v }: { n: number; v: Float32Array }, x: number, y: number, z: number) => {
    const f = (t: number) => t * t * (3 - 2 * t), at = (i: number, j: number, k: number) => v[(i % n) + (j % n) * n + (k % n) * n * n]
    const ix = Math.floor(x * n), iy = Math.floor(y * n), iz = Math.floor(z * n), a = f(x * n - ix), b = f(y * n - iy), c = f(z * n - iz)
    const mix = (p: number, q: number, t: number) => p + (q - p) * t
    const plane = (k: number) => mix(mix(at(ix, iy, k), at(ix + 1, iy, k), a), mix(at(ix, iy + 1, k), at(ix + 1, iy + 1, k), a), b)
    return mix(plane(iz), plane(iz + 1), c)
  }
  for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, w = z / size, k = (x + (y + z * size) * size) * 4
    const [a, b, c, d] = layers.map((l) => worley(l, u, v, w)), s = value(lattice[0], u, v, w) * 0.57 + value(lattice[1], u, v, w) * 0.29 + value(lattice[2], u, v, w) * 0.14
    data[k] = (a * 0.6 + b * 0.28 + c * 0.12) * 255
    data[k + 1] = (b * 0.55 + c * 0.45) * 255
    data[k + 2] = (c * 0.5 + d * 0.5) * 255
    data[k + 3] = s * 255
  }
  const t = new THREE.Data3DTexture(data, size, size, size)
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

const BAKE = /* glsl */ `
precision highp sampler3D;
varying vec2 vUv;
uniform sampler2D uClear; uniform sampler3D uVol;
uniform vec3 uSunDir, uSunHere, uSunIce, uOver, uUnder, uAirLoss, uTown; uniform vec2 uDrift; uniform float uBase, uTop, uCover, uVeil, uTorn, uHazeHeight, uSoft; uniform vec4 uHeap, uHeapFine, uWin; uniform int uSteps;
const float R = 6360e3;
${SKY_UV}
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** The whole sky, or only the window that the camera looks through: middle and width of its directions, lowest and highest angle. */
vec3 dirOf(vec2 uv){ float e = uWin.y > 0. ? mix(uWin.z, uWin.w, uv.y) : uv.y * uv.y * 1.5707963, a = uWin.x + (uv.x - .5) * (uWin.y > 0. ? uWin.y : 6.2831853); return vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e)); }
float rise(float dy, float h){ float k = (1. - dy * dy) / R; return (-dy + sqrt(dy * dy + 2. * h * k)) / max(k, 1e-12); }
float spread(vec2 p){ return texture(uVol, vec3(p / 21000., .13)).a * .55 + texture(uVol, vec3(p / 7300. + .31, .47)).a * .45; }
float density(vec3 p, bool fine){
  float h = (p.y - uBase) / (uTop - uBase);
  if(h < 0. || h > 1.) return 0.;
  float c = smoothstep(.62 - uCover * .42, .92 - uCover * .42, spread(p.xz + uDrift));
  if(c <= 0.) return 0.;
  float tall = mix(.16, 1., c * c);
  float body = smoothstep(0., .05, h) * (1. - smoothstep(tall * .35, tall, h));
  float n = texture(uVol, vec3(p.x, p.y * 1.15, p.z) / 3100. + .17).r;
  float d = clamp((n - .62 + c * .42) * 3.2, 0., 1.) * body;
  if(fine && d > 0.){
    float e = texture(uVol, p / 830.).g * .6 + texture(uVol, p / 260. + .4).b * .4;
    // Ragged below, cauliflower above.
    d = clamp(d - mix(1. - e, e, smoothstep(.04, .3, h)) * .5 * (1. - d * .75), 0., 1.);
  }
  return d;
}
/** Small fair-weather heaps seen from close by: billows upon billows, flat below, with frayed rims. */
float heap(vec3 p, bool fine){
  float h = (p.y - uBase) / (uTop - uBase);
  if(h < 0. || h > 1.) return 0.;
  vec3 q = vec3(p.x + uDrift.x, p.y - uBase, p.z + uDrift.y);
  float c = texture(uVol, vec3(q.xz / 6100., .21)).a * .55 + texture(uVol, vec3(q.xz / 2300. + .3, .63)).a * .45;
  c = smoothstep(uHeap.x - uCover * .3, uHeap.x + .2 - uCover * .3, c);
  if(c <= 0.) return 0.;
  float tall = mix(.2, 1., c), body = smoothstep(0., .07, h) * (1. - smoothstep(tall * .3, tall, h));
  float n = clamp((mix(texture(uVol, q / uHeap.y).r, texture(uVol, q / uHeap.y * 3.13 + .21).r, uHeapFine.w) - .3) / .42, 0., 1.), d = clamp((n * body - (1. - c * .92)) / max(c * .92, .01), 0., 1.);
  // At the edge of a field the cloud is thin and falls to shreds; a single dense puff there would look like a balloon.
  d *= smoothstep(.04, .42, c);
  if(fine && d > 0.){
    float e = texture(uVol, q / uHeapFine.x + .13).g * .5 + texture(uVol, q / uHeapFine.y + .4).b * .32 + texture(uVol, q / uHeapFine.z + .2).b * .18;
    e = mix(e, 1. - e, smoothstep(.02, .16, h)) * uHeap.z;
    d = clamp((d - e) / (1. - e), 0., 1.);
  }
  return d;
}
float cloud(vec3 p, bool fine){ return uTorn > .5 ? heap(p, fine) : density(p, fine); }
float lobe(float g, float c){ return (1. - g * g) / (12.566 * pow(1. + g * g - 2. * g * c, 1.5)); }
void main(){
  vec3 rd = dirOf(vUv); vec3 sky = texture2D(uClear, skyUv(rd)).rgb + uTown * exp(-rd.y * 5.);
  vec3 col = sky; float cs = dot(rd, uSunDir);
  // Ice cloud, far above: long soft streaks.
  float tv = rise(rd.y, 9200.); vec2 q = rd.xz * tv + uDrift * 3.;
  vec2 s = vec2(q.x * .8 + q.y * .6, q.y * .8 - q.x * .6);
  float w = texture(uVol, vec3(s.x / 52000., s.y / 11000., .7)).a, w2 = texture(uVol, vec3(s.x / 15000. + w * .3, s.y / 2600., .2)).a, w3 = texture(uVol, vec3(s.x / 6000., s.y / 900. + w2, .9)).a;
  float ice = smoothstep(.42, .8, w) * (.35 + .65 * w2) * (.55 + .45 * w3) * uVeil * smoothstep(.02, .16, rd.y);
  col = mix(col, uSunIce * (.16 * lobe(.6, cs) * 3. + .035) + uOver * 1.1, ice * .62);
  if(uCover > 0. && rd.y > .004){
    float t0 = rise(rd.y, uBase), t1 = min(rise(rd.y, uTop), t0 + 26000.);
    if(t0 < 90000.){
      int n = rd.y < .12 ? uSteps + uSteps / 2 : uSteps; float dt = (t1 - t0) / float(n), t = t0 + dt * hash(gl_FragCoord.xy), keep = 1.; vec3 sum = vec3(0.); float at = 0., aw = 0.;
      for(int i = 0; i < 480; i++){
        if(i >= n || keep < .012) break;
        vec3 p = rd * t; p.y += t * t * (1. - rd.y * rd.y) / (2. * R);
        float d = cloud(p, true);
        if(d > .002){
          float od = 0., st = 34.; vec3 o = p;
          for(int j = 0; j < 7; j++){ o += uSunDir * st; od += cloud(o, j < 3) * st; st *= 1.62; }
          float k = uTorn > .5 ? uHeap.w : .034, h = (p.y - uBase) / (uTop - uBase), lit = 0., a = 1., b = 1., g = 1.;
          // Light that has bounced inside the cloud is weaker, wider and reaches deeper.
          for(int j = 0; j < 4; j++){ lit += a * exp(-od * k * b) * mix(lobe(.78 * g, cs), lobe(-.22 * g, cs), .35); a *= .58; b *= .36; g *= .55; }
          vec3 around = mix(uUnder, uOver, .3 + .7 * h);
          // Light that wanders inside a heaped cloud has lost most of the blue of the sky.
          if(uTorn > .5) around = mix(around, dot(around, vec3(.3, .5, .2)) * uSunHere / dot(uSunHere, vec3(.3, .5, .2)), uSoft);
          vec3 light = uSunHere * lit * 1.35 + around * (.55 + .45 * exp(-d * 1.5)) * .8;
          float gone = exp(-d * k * dt); sum += keep * (1. - gone) * light; at += t * keep * (1. - gone); aw += keep * (1. - gone); keep *= gone;
        }
        t += dt;
      }
      if(aw > 0.){
        float far = at / aw, path = uHazeHeight * (1. - exp(-rd.y * far / uHazeHeight)) / max(rd.y, .002);
        vec3 clear = exp(-uAirLoss * min(path, far));
        // Hazy air stands in front of distant clouds and takes on the colour of the sky.
        col = col * keep + sum * clear + sky * (1. - clear) * (1. - keep);
      }
    }
  }
  gl_FragColor = vec4(max(col, 0.), 1.);
}`

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'

/** The whole sky as one picture, with the light it gives. */
export class Firmament {
  readonly dome: THREE.Mesh
  readonly sun = new THREE.Vector3()
  day: Day | null = null
  private picture: THREE.WebGLRenderTarget
  /** the part of the sky in front of the camera, drawn twice as sharp */
  private window = new THREE.WebGLRenderTarget(3072, 2560, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
  private view = { uWindow: { value: this.window.texture }, uWin: { value: new THREE.Vector4() } }
  private viewKey = ''
  private bake: FullScreenQuad
  private small: FullScreenQuad
  private probe = new THREE.WebGLRenderTarget(96, 48, { type: THREE.FloatType, depthBuffer: false })
  private light = new Float32Array(96 * 48 * 4)
  private pmrem: THREE.PMREMGenerator
  private envScene = new THREE.Scene()
  private env: THREE.WebGLRenderTarget | null = null
  private withSun = { value: 1 }
  /** Light of the bright haze around the sun. It comes from nearly one side, so the sunlight carries it. */
  readonly glow = new THREE.Color(0, 0, 0)
  private key = ''

  constructor(private renderer: THREE.WebGLRenderer, width = 6144) {
    this.pmrem = new THREE.PMREMGenerator(renderer)
    this.picture = new THREE.WebGLRenderTarget(width, width / 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping })
    const v = () => ({ value: new THREE.Vector3() })
    this.bake = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BAKE, depthTest: false, depthWrite: false, toneMapped: false, uniforms: {
      uClear: { value: null }, uVol: { value: billows() }, uSunDir: v(), uSunHere: v(), uSunIce: v(), uOver: v(), uUnder: v(), uAirLoss: v(), uTown: v(), uDrift: { value: new THREE.Vector2() },
      uBase: { value: 900 }, uTop: { value: 2600 }, uCover: { value: 0.3 }, uVeil: { value: 0 }, uTorn: { value: 0 }, uHeap: { value: new THREE.Vector4(0.56, 1900, 0.8, 0.06) }, uHeapFine: { value: new THREE.Vector4(620, 210, 71, 0.35) }, uWin: { value: new THREE.Vector4() }, uSteps: { value: 96 }, uHazeHeight: { value: 1200 }, uSoft: { value: 0.5 },
    } }))
    this.small = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: this.picture.texture } },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ vec3 c = vec3(0.); for(int i=0;i<8;i++) for(int j=0;j<8;j++) c += texture2D(t, vUv + (vec2(i,j) - 3.5) / 8. / vec2(96., 48.)).rgb; gl_FragColor = vec4(c / 64., 1.); }' }))
    L.uSkyMap.value = this.picture.texture
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { uSkyMap: L.uSkyMap, uSunDir: L.uSunDir, uSunLight: L.uSunLight, uBounce: L.uBounce, uWithSun: this.withSun, ...this.view },
      vertexShader: 'varying vec3 vRd; void main(){ vRd = position; gl_Position = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vRd; uniform sampler2D uSkyMap; uniform vec3 uSunDir, uSunLight, uBounce; uniform float uWithSun; uniform sampler2D uWindow; uniform vec4 uWin; ${SKY_UV}
        void main(){ vec3 rd = normalize(vRd); vec3 c = texture2D(uSkyMap, skyUv(rd)).rgb;
          if(uWin.y > 0.){
            vec2 q = vec2((mod(atan(rd.x, -rd.z) - uWin.x + 3.14159265, 6.2831853) - 3.14159265) / uWin.y + .5, (asin(clamp(rd.y, -1., 1.)) - uWin.z) / (uWin.w - uWin.z)), m = min(q, 1. - q);
            c = mix(c, texture2D(uWindow, q).rgb, smoothstep(0., .015, min(m.x, m.y)));
          }
          if(rd.y < 0.) c = mix(c, uBounce, smoothstep(0., -.12, rd.y));
          c += uWithSun * uSunLight * 900. * smoothstep(.999955, .999985, dot(rd, uSunDir));
          gl_FragColor = vec4(c, 1.); }`,
    })
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), material)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -10
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), material))
  }

  /** Work out sky, sunlight and haze for one moment. Returns the picture that mirrors use. */
  apply(day: Day) {
    const key = JSON.stringify(day)
    if (key === this.key) return this.env?.texture ?? null
    this.key = key
    this.day = day
    // The sharp picture still shows the sky of the scene before; it must not end up in the reflections of this one.
    this.view.uWin.value.set(0, 0, 0, 0)
    this.viewKey = ''
    const air = new Air(day.air), sun = this.sun.copy(direction(day.sunAz, day.sunEl)), s: RGB = [sun.x, sun.y, sun.z], p = day.power
    const w = 128, h = 64, clear = new Float32Array(w * h * 4)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const v = (j + 0.5) / h, e = Math.max(0.004, v * v * Math.PI / 2), a = ((i + 0.5) / w - 0.5) * Math.PI * 2
      const c = air.sky([Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)], s)
      const low = Math.exp(-e / 0.06)
      clear.set([c[0] * p * (1 + day.rim[0] * low), c[1] * p * (1 + day.rim[1] * low), c[2] * p * (1 + day.rim[2] * low), 1], (i + j * w) * 4)
    }
    const tex = new THREE.DataTexture(clear, w, h, THREE.RGBAFormat, THREE.FloatType)
    tex.wrapS = THREE.RepeatWrapping
    tex.minFilter = tex.magFilter = THREE.LinearFilter
    tex.needsUpdate = true
    L.uSkySoft.value?.dispose()
    L.uSkySoft.value = tex

    const round = new Float32Array(64 * 4)
    for (let i = 0; i < 64; i++) { const a = ((i + 0.5) / 64 - 0.5) * Math.PI * 2, c = air.veil([Math.sin(a), 0, -Math.cos(a)], s, day.near); round.set([c[0] * p, c[1] * p, c[2] * p, 1], i * 4) }
    const veil = new THREE.DataTexture(round, 64, 1, THREE.RGBAFormat, THREE.FloatType)
    veil.wrapS = THREE.RepeatWrapping
    veil.minFilter = veil.magFilter = THREE.LinearFilter
    veil.needsUpdate = true
    L.uVeilMap.value?.dispose()
    L.uVeilMap.value = veil

    const direct = air.sunlight(sun.y), high = air.sunlight(sun.y, day.cloudBase), loss = [0.78, 1, 1.26].map((k, i) => day.air.haze * k / day.air.hazeHeight + [5.8e-6, 13.6e-6, 33.1e-6][i])
    const above = sun.y > -0.02 ? day.direct : 0
    L.uSunDir.value.copy(sun)
    L.uSunLight.value.setRGB(direct[0] * p * above, direct[1] * p * above, direct[2] * p * above)
    L.uAir.value.set(loss[0] * day.near, loss[1] * day.near, loss[2] * day.near, day.air.hazeHeight)
    L.uLamps.value = day.lamps

    // Average of the sky: what lights the shaded side of clouds and ground.
    const mean = [0, 0, 0]
    let weight = 0
    for (let j = 0; j < h; j++) {
      const v = (j + 0.5) / h, e = v * v * Math.PI / 2, k = Math.sin(e) * Math.cos(e) * v
      for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) mean[c] += clear[(i + j * w) * 4 + c] * k / w
      weight += k
    }
    const u = (this.bake.material as THREE.ShaderMaterial).uniforms, sky = mean.map((c) => c / weight)
    u.uClear.value = tex
    u.uSunDir.value.copy(sun)
    u.uSunHere.value.set(high[0], high[1], high[2]).multiplyScalar(p)
    // After sunset the ice clouds, nine kilometres up, still see the sun for a while.
    const ice = sun.y > 0.05 ? high : air.sunlight(sun.y, 9200)
    u.uSunIce.value.set(ice[0], ice[1], ice[2]).multiplyScalar(p)
    u.uOver.value.set(sky[0], sky[1], sky[2])
    const land = [0.09, 0.1, 0.075], global = sky.map((c, i) => c * Math.PI + direct[i] * p * Math.max(0, sun.y))
    u.uUnder.value.set(...(global.map((g, i) => g * land[i] * 1.6 / Math.PI + sky[i] * 0.35) as RGB))
    u.uAirLoss.value.set(loss[0], loss[1], loss[2])
    u.uTown.value.set(...day.town)
    u.uDrift.value.set(...day.drift)
    u.uBase.value = day.cloudBase
    u.uTop.value = day.cloudTop
    u.uCover.value = day.clouds
    u.uTorn.value = day.torn
    u.uVeil.value = day.veil
    u.uHazeHeight.value = day.air.hazeHeight
    this.paint()
    L.uBounce.value.setRGB(...(global.map((g, i) => g * day.ground[i] / Math.PI) as RGB))
    L.uFill.value.setRGB(...(sky.map((c) => c * 0.16) as RGB))

    this.withSun.value = 0
    this.env?.dispose()
    this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 100)
    this.withSun.value = 1
    return this.env.texture
  }

  /** Light that falls on a scene: half of it lies flat, the rest stands upright and turns every way. */
  gathered(): RGB {
    const sun = L.uSunLight.value, sky = L.uFill.value, up = Math.max(0, this.sun.y), side = this.sun.y > 0 ? Math.sqrt(1 - up * up) : 0
    return (['r', 'g', 'b'] as const).map((c) => (sun[c] + this.glow[c]) * (0.55 * up + 0.27 * side) + sky[c] / 0.16 * Math.PI * 0.775) as RGB
  }

  /**
   * What an automatic camera would choose: exposure from the amount of light and
   * white balance from its colour, which it corrects for the greater part. It
   * agrees with DAYLIGHT for the light of the reference photo.
   */
  meter() {
    const [r, g, b] = this.gathered(), [r0, g0, b0] = PHOTO_LIGHT
    if (g < 1e-7) return { stops: DAYLIGHT.stops, warm: DAYLIGHT.warm, cool: DAYLIGHT.cool }
    // High daylight comes out faintly violet next to photographs of the same places; the tint control takes that away.
    const high = THREE.MathUtils.smoothstep(this.day?.sunEl ?? 0, 10, 24)
    return { stops: DAYLIGHT.stops - Math.log2(g / g0) * 0.94, warm: DAYLIGHT.warm * (r0 / g0 / (r / g)) ** 0.85 * (1 - 0.055 * high), cool: DAYLIGHT.cool * (b0 / g0 / (b / g)) ** 0.85 * (1 - 0.08 * high) }
  }

  /** Draw the sky behind a scene once more, sharp enough for the camera. The window is given in radians: middle, width, lowest and highest angle. */
  frame(window: [number, number, number, number] | null) {
    const show = window && this.day && (this.day.clouds > 0 || this.day.veil > 0), key = show ? this.key + window.map((v) => v.toFixed(3)).join() : ''
    if (key === this.viewKey) return
    this.viewKey = key
    this.view.uWin.value.fromArray(show ? window : [0, 0, 0, 0])
    if (!show) return
    const u = (this.bake.material as THREE.ShaderMaterial).uniforms
    u.uWin.value.copy(this.view.uWin.value)
    u.uSteps.value = 220
    this.tiles(this.window)
    this.renderer.setRenderTarget(null)
    u.uWin.value.set(0, 0, 0, 0)
    u.uSteps.value = 96
  }

  /** The picture is painted in small tiles, so no single step keeps the graphics card busy for long. */
  private tiles(t: THREE.WebGLRenderTarget) {
    const r = this.renderer, nx = 8, ny = 4, clear = r.autoClear
    r.autoClear = false
    t.scissorTest = true
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      t.scissor.set(i * t.width / nx, j * t.height / ny, t.width / nx, t.height / ny)
      r.setRenderTarget(t)
      this.bake.render(r)
      r.getContext().finish()
    }
    t.scissorTest = false
    r.autoClear = clear
  }

  private paint() {
    const r = this.renderer, clear = r.autoClear
    r.autoClear = false
    this.tiles(this.picture)
    r.setRenderTarget(this.probe)
    this.small.render(r)
    r.readRenderTargetPixels(this.probe, 0, 0, 96, 48, this.light)
    r.setRenderTarget(null)
    r.autoClear = clear
    this.split()
  }

  /**
   * Moves the brightest part of the sky from the sky lights to the sunlight. A
   * handful of sky lights cannot sample such a small bright patch: one of them
   * would act as a second sun with hard shadows.
   */
  private split() {
    const f = this.light, w = 96, h = 48, up = (j: number) => Math.sin((j / h) ** 2 * Math.PI / 2), lum = (k: number) => f[k] * 0.2126 + f[k + 1] * 0.7152 + f[k + 2] * 0.0722
    this.glow.setRGB(0, 0, 0)
    if (this.sun.y <= 0) return
    let mean = 0
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) mean += lum((i + j * w) * 4) * (up(j + 1) - up(j)) / w
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = (i + j * w) * 4, keep = Math.min(1, mean * 1.8 / Math.max(1e-6, lum(k))), area = (up(j + 1) - up(j)) * Math.PI * 2 / w
      this.glow.r += f[k] * (1 - keep) * area; this.glow.g += f[k + 1] * (1 - keep) * area; this.glow.b += f[k + 2] * (1 - keep) * area
      for (let c = 0; c < 3; c++) f[k + c] *= keep
    }
  }

  /** Direction and strength of sky light number i of n. Together they stand for the whole sky. */
  part(i: number, n: number, dir: THREE.Vector3, light: THREE.Color) {
    const y = 0.02 + 0.98 * ((i + 0.5) / n), a = i * 2.399963 + 0.7, q = Math.sqrt(1 - y * y)
    dir.set(Math.cos(a) * q, y, Math.sin(a) * q)
    const u = (Math.atan2(dir.x, -dir.z) / (2 * Math.PI) + 0.5) * 96, v = Math.sqrt(clamp(Math.asin(y) * 2 / Math.PI)) * 48
    const x = Math.min(95, Math.floor(u)), k = (x + Math.min(47, Math.floor(v)) * 96) * 4
    return light.setRGB(this.light[k], this.light[k + 1], this.light[k + 2])
  }
}
