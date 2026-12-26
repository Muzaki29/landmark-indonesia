import * as THREE from 'three'

/**
 * Uniforms every material in the film shares: one sun, one haze, one map of
 * street light. Changing a value here changes the whole city in the same frame.
 */
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
  uHazeColor: { value: new THREE.Color(0.7, 0.75, 0.8) },
  uHazeSun: { value: new THREE.Color(1, 0.8, 0.6) },
  /** x: density per metre at ground level, y: how fast it thins with height */
  uHaze: { value: new THREE.Vector2(0.0004, 0.004) },
  uLampNear: { value: null as THREE.Texture | null },
  uLampFar: { value: null as THREE.Texture | null },
  /** centre x, centre z, half size */
  uLampNearBox: { value: new THREE.Vector3(0, 0, 400) },
  uLampFarBox: { value: new THREE.Vector3(0, 0, 2400) },
  uLamp: { value: 0 },
  uWindows: { value: 0 },
  uWet: { value: 0 },
  /** 1 while drawing the mirrored view that wet roads reflect */
  uMirror: { value: 0 },
  uMirrorMap: { value: null as THREE.Texture | null },
  uMirrorMatrix: { value: new THREE.Matrix4() },
  /** changes every sub-frame, so rough reflections blur when frames are averaged */
  uJitter: { value: new THREE.Vector2() },
  uRain: { value: 0 },
  uFlash: { value: 0 },
  /** sky light without shadows: x everywhere, y only where the sky is open */
  uAmbient: { value: new THREE.Vector2(0.22, 0) },
  /** only read when noise is baked, see NOISE */
  uNoise: { value: null as THREE.Texture | null },
  uDense: { value: null as THREE.Texture | null },
  uDenseBox: { value: new THREE.Vector4(0, 0, 1, 1) },
}

/**
 * A live page on a phone cannot afford a dozen hashes per pixel, so a build with
 * VITE_BAKED_NOISE reads the same patterns from one small texture (`bakeNoise`).
 */
export const BAKED = Boolean(import.meta.env?.VITE_BAKED_NOISE)

const HASH = 'float hash1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }'

export const NOISE = BAKED ? /* glsl */ `
uniform sampler2D uNoise;
${HASH}
float vnoise(vec2 p){ return texture2D(uNoise, p * .015625).r; }
float fbm(vec2 p){ return texture2D(uNoise, p * .015625).g; }
` : /* glsl */ `
float hash1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash1(i), hash1(i+vec2(1,0)), f.x), mix(hash1(i+vec2(0,1)), hash1(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
`

const COMMON = /* glsl */ `
uniform float uTime, uLamp, uWindows, uWet, uMirror, uRain, uFlash;
uniform vec2 uHaze, uJitter;
uniform vec3 uSunDir, uHazeColor, uHazeSun, uLampNearBox, uLampFarBox;
uniform sampler2D uLampNear, uLampFar;
uniform vec2 uAmbient;
varying vec3 vWp;
varying vec3 vWn;
${NOISE}
vec3 haze(vec3 c, vec3 wp){
  vec3 d = wp - cameraPosition; float len = max(length(d), .001); vec3 rd = d / len;
  float k = rd.y * uHaze.y;
  float od = uHaze.x * exp(-max(cameraPosition.y, 0.) * uHaze.y) * (abs(k) > 1e-5 ? (1. - exp(-len * k)) / k : len);
${BAKED ? '  od *= 1. + pow(len / 6500., 2.); // far land melts into the sky\n' : ''}  float f = 1. - exp(-max(od, 0.));
  float s = max(dot(rd, uSunDir), 0.);
  return mix(c, mix(uHazeColor, uHazeSun, .75 * pow(s, 5.) + .12 * s), f);
}
vec3 lampLight(vec3 wp, vec3 n){
  if(uLamp <= 0.) return vec3(0.);
  vec2 a = (wp.xz - uLampNearBox.xy) / uLampNearBox.z, b = (wp.xz - uLampFarBox.xy) / uLampFarBox.z;
  float inNear = 1. - smoothstep(.86, .98, max(abs(a.x), abs(a.y)));
  // Look a little towards where the surface faces, so a wall is lit by the street in front of it.
  vec2 push = n.xz * 2.5;
  vec3 e = texture2D(uLampFar, (wp.xz + push - uLampFarBox.xy) / uLampFarBox.z * .5 + .5).rgb * step(max(abs(b.x), abs(b.y)), .995);
  if(inNear > 0.) e = mix(e, texture2D(uLampNear, (wp.xz + push - uLampNearBox.xy) / uLampNearBox.z * .5 + .5).rgb, inNear);
  float up = max(wp.y - 5., 0.);
  return e * uLamp * exp(-up / 6.5) * (.45 + .55 * max(n.y, 0.));
}
${BAKED ? /* glsl */ `
uniform sampler2D uDense; uniform vec4 uDenseBox;
// Between packed buildings little sky is visible; the ground map knows how packed a place is.
float openSky(vec3 p){
  vec2 g = (p.xz - uDenseBox.xy) / uDenseBox.zw;
  return 1. - .6 * smoothstep(.08, .75, texture2D(uDense, vec2(g.x, 1. - g.y)).b) * (1. - smoothstep(2., 24., p.y));
}` : 'float openSky(vec3 p){ return 1.; }'}
`

interface Snippets {
  /** extra attributes, varyings and functions for the vertex shader */
  vertexHead?: string
  /** edits `transformed` (and `objectNormal`, which is already set) */
  vertex?: string
  normal?: string
  /** extra varyings, uniforms and functions for the fragment shader */
  head?: string
  /** edits diffuseColor; may declare locals the later snippets reuse */
  color?: string
  /** edits roughnessFactor */
  rough?: string
  /** edits `normal`, in view space */
  bump?: string
  /** edits totalEmissiveRadiance */
  glow?: string
  /** edits gl_FragColor before haze */
  final?: string
  /** edits gl_FragColor after haze */
  last?: string
  uniforms?: Record<string, THREE.IUniform>
}

/** Give a standard material the film's shared light, haze and wetness, plus its own snippets. */
export function extend<T extends THREE.Material>(material: T, s: Snippets = {}): T {
  const key = Object.values(s).filter((v) => typeof v === 'string').join('|')
  material.customProgramCacheKey = () => key
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U, s.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp;\nvarying vec3 vWn;\nuniform float uTime;\n${s.vertexHead ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${s.normal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${s.vertex ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 q = vec4(transformed, 1.); vec3 m = objectNormal;
          #ifdef USE_INSTANCING
            q = instanceMatrix * q; m = mat3(instanceMatrix) * m;
          #endif
          vWp = (modelMatrix * q).xyz; vWn = normalize(mat3(modelMatrix) * m); }`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${s.head ?? ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif(uMirror > .5 && vWp.y < .04) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wn = normalize(vWn); if(!gl_FrontFacing) wn = -wn;
        float upward = max(wn.y, 0.);
        ${s.color ?? ''}
        diffuseColor.rgb *= 1. - .38 * uWet * (.25 + .75 * upward);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, .34), uWet * upward * .8);
        ${s.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${s.bump ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * lampLight(vWp, wn);
        ${s.glow ?? ''}`)
      // Ambient light arrives through the shadowed sky light instead, so corners stay dark.
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(
        'iblIrradiance += getIBLIrradiance( geometryNormal );', 'iblIrradiance += (uAmbient.x + uAmbient.y * openSky(vWp)) * getIBLIrradiance( geometryNormal );'))
      .replace('#include <fog_fragment>', `${s.final ?? ''}\ngl_FragColor.rgb = haze(gl_FragColor.rgb, vWp);\n${s.last ?? ''}`)
  }
  return material
}

/** Depth-only twin of a material that moves its vertices, so its shadow moves too. */
export function depthTwin(s: Pick<Snippets, 'vertexHead' | 'vertex' | 'uniforms'>) {
  const material = new THREE.MeshDepthMaterial()
  material.customProgramCacheKey = () => `depth|${s.vertexHead}|${s.vertex}`
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U, s.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\n${s.vertexHead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${s.vertex ?? ''}`)
  }
  return material
}

/** Repeating noise in one texture: red is a single layer, green is four layers added together. */
export function bakeNoise(size = 512, cells = 64) {
  const rnd = random(77), grid = Float32Array.from({ length: cells * cells }, rnd), data = new Uint8Array(size * size * 4)
  const layer = (x: number, y: number, f: number, o: number) => {
    const n = cells * f, u = x / size * n + o, v = y / size * n + o * 3, i = Math.floor(u), j = Math.floor(v)
    let a = u - i, b = v - j
    a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b)
    // Finer layers repeat the grid more often, so the edges still meet.
    const g = (p: number, q: number) => grid[(((p % cells) + cells) % cells) + (((q % cells) + cells) % cells) * cells]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = (x + y * size) * 4, one = layer(x, y, 1, 0)
    data[k] = one * 255
    data[k + 1] = (one * 0.5 + layer(x, y, 2, 17) * 0.25 + layer(x, y, 4, 5) * 0.125 + layer(x, y, 8, 29) * 0.0625) * 255
    data[k + 3] = 255
  }
  const t = new THREE.DataTexture(data, size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

/** Small seeded generator: the same seed always gives the same film. */
export function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
