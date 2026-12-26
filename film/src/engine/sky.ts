import * as THREE from 'three'
import { NOISE, U, clamp, lerp } from './shared'

type RGB = [number, number, number]

/** Weather, light and grading of one moment. Two looks can be blended. */
export interface Look {
  sunAz: number
  sunEl: number
  sun: RGB
  sunPower: number
  zenith: RGB
  horizon: RGB
  glow: RGB
  sky: number
  haze: number
  hazeFall: number
  clouds: number
  cloudDark: number
  stars: number
  wet: number
  rain: number
  lamp: number
  windows: number
  exposure: number
  contrast: number
  saturation: number
  shadowTint: RGB
  lightTint: RGB
  bloom: number
  vignette: number
}

export const BASE_LOOK: Look = {
  sunAz: 116, sunEl: 44, sun: [1, 0.93, 0.82], sunPower: 6.2,
  zenith: [0.13, 0.32, 0.68], horizon: [0.62, 0.72, 0.82], glow: [1, 0.88, 0.7], sky: 0.9,
  haze: 0.00016, hazeFall: 0.004, clouds: 0.42, cloudDark: 0, stars: 0,
  wet: 0, rain: 0, lamp: 0, windows: 0,
  exposure: 0.8, contrast: 1.1, saturation: 1.08, shadowTint: [0, 0, 0], lightTint: [1, 1, 1], bloom: 0.5, vignette: 0.28,
}

export function mixLook(a: Look, b: Look, t: number): Look {
  const out = { ...a }
  for (const key of Object.keys(a) as (keyof Look)[]) {
    const x = a[key], y = b[key]
    Object.assign(out, { [key]: Array.isArray(x) && Array.isArray(y) ? x.map((v, i) => lerp(v, y[i], t)) : lerp(x as number, y as number, t) })
  }
  return out
}

const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith, uHorizon, uGlow, uSunDir, uSunCol;
uniform float uSkyPower, uClouds, uCloudDark, uStars, uTime, uFlash;
${NOISE}
vec3 skyColor(vec3 rd, float withSun){
  float h = max(rd.y, 0.);
  float s = max(dot(rd, uSunDir), 0.);
  vec3 c = mix(uHorizon, uZenith, 1. - exp(-h * 3.4));
  c = mix(c, uGlow, (.75 * pow(s, 5.) + .12 * s) * exp(-h * 3.2));
  c += uGlow * pow(s, 90.) * .7;
  if(uStars > 0. && rd.y > 0.){
    vec2 q = rd.xz / (1. + rd.y) * 190.; vec2 i = floor(q);
    float n = hash1(i); vec2 o = vec2(hash1(i + 7.1), hash1(i + 3.7)) * .7 + .15;
    c += uStars * smoothstep(.985, 1., n) * smoothstep(.16, .0, length(fract(q) - o)) * vec3(.8, .9, 1.) * smoothstep(.05, .35, rd.y);
  }
  if(rd.y > .005){
    vec2 p = rd.xz / (rd.y + .09) * 1.15 + vec2(uTime * .006, uTime * .002);
    float n = fbm(p) + .28 * fbm(p * 3.7 + 4.);
    float d = smoothstep(1.02 - uClouds, 1.42 - uClouds * .8, n + .18);
    float lit = clamp(n - fbm(p + uSunDir.xz * .22) + .55, 0., 1.);
    vec3 bright = mix(uHorizon * 1.12, uGlow * 1.5, .25 + .55 * pow(s, 2.));
    vec3 dark = mix(uHorizon * .62, uZenith * .5, .35);
    vec3 cloud = mix(dark, bright, lit) * (1. - .55 * uCloudDark * (1. - lit * .5));
    cloud += uFlash * vec3(.75, .82, 1.) * smoothstep(.25, 1., n) * 1.1;
    c = mix(c, cloud, d * smoothstep(.0, .16, rd.y) * .94);
  }
  c *= uSkyPower;
  if(withSun > .5) c += uSunCol * smoothstep(.99985, .99996, dot(rd, uSunDir)) * 60. * (1. - uCloudDark);
  return c;
}`

export class Sky {
  readonly uniforms = {
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
    uSunCol: { value: new THREE.Color() }, uSkyPower: { value: 1 }, uClouds: { value: 0.4 }, uCloudDark: { value: 0 }, uStars: { value: 0 },
    uSunDir: U.uSunDir, uTime: U.uTime, uFlash: U.uFlash, uNoise: U.uNoise, uWithSun: { value: 1 },
  }
  readonly dome: THREE.Mesh
  private envScene = new THREE.Scene()
  private pmrem: THREE.PMREMGenerator
  private env: THREE.WebGLRenderTarget | null = null
  private look: Look = BASE_LOOK

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer)
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, toneMapped: false, uniforms: this.uniforms,
      vertexShader: 'varying vec3 vRd; void main(){ vRd = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p; }',
      fragmentShader: `varying vec3 vRd; uniform float uWithSun; ${SKY_GLSL}
        void main(){ vec3 rd = normalize(vRd); vec3 c = skyColor(rd, uWithSun);
          if(rd.y < 0.) c = mix(c, uHorizon * uSkyPower * .55, smoothstep(0., -.35, rd.y)); gl_FragColor = vec4(c, 1.); }`,
    })
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), material)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -10
    const inner = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), material)
    this.envScene.add(inner)
  }

  apply(look: Look) {
    this.look = look
    const u = this.uniforms
    u.uZenith.value.setRGB(...look.zenith)
    u.uHorizon.value.setRGB(...look.horizon)
    u.uGlow.value.setRGB(...look.glow)
    u.uSunCol.value.setRGB(...look.sun)
    u.uSkyPower.value = look.sky
    u.uClouds.value = look.clouds
    u.uCloudDark.value = look.cloudDark
    u.uStars.value = look.stars
    U.uSunDir.value.copy(direction(look.sunAz, look.sunEl))
    U.uHazeColor.value.setRGB(...look.horizon).multiplyScalar(look.sky)
    U.uHazeSun.value.setRGB(...look.glow).multiplyScalar(look.sky)
    U.uHaze.value.set(look.haze, look.hazeFall)
    U.uLamp.value = look.lamp
    U.uWindows.value = look.windows
    U.uWet.value = look.wet
    U.uRain.value = look.rain
  }

  /** Reflections of the sky for glass, paint and water. */
  environment() {
    const old = this.env
    this.uniforms.uWithSun.value = 0
    this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 100)
    this.uniforms.uWithSun.value = 1
    old?.dispose()
    return this.env.texture
  }

  /** Light arriving from one direction of the sky, without the sun. */
  radiance(dir: THREE.Vector3, out: THREE.Color) {
    const l = this.look, s = Math.max(0, dir.dot(U.uSunDir.value)), k = 1 - Math.exp(-Math.max(dir.y, 0) * 3.4)
    const g = (0.75 * s ** 5 + 0.12 * s) * Math.exp(-Math.max(dir.y, 0) * 3.2)
    const cover = clamp(l.clouds) * 0.55
    const c = [0, 1, 2].map((i) => {
      const clear = lerp(lerp(l.horizon[i], l.zenith[i], k), l.glow[i], g)
      return lerp(clear, l.horizon[i] * (1 - 0.45 * l.cloudDark), cover) * l.sky
    })
    return out.setRGB(c[0], c[1], c[2])
  }
}

/** Compass bearing (0 north, 90 east) and elevation to a unit vector. */
export function direction(az: number, el: number) {
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el)
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))
}
