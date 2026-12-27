import * as THREE from 'three'
import { NOISE } from '../engine/shared'

/**
 * Light shared by every surface of the realistic films. All values are in one
 * unit: a white wall facing a light of strength 1 sends back 1/π.
 */
export const L = {
  uTime: { value: 0 },
  /** place of the sub-frame in the pattern of `sieve`, 0..1 */
  uSub: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },
  uSunLight: { value: new THREE.Color(3, 2.8, 2.5) },
  /** light that sunny ground throws back up */
  uBounce: { value: new THREE.Color(0.05, 0.05, 0.04) },
  /** light that has bounced so often that it comes from everywhere */
  uFill: { value: new THREE.Color(0.02, 0.025, 0.03) },
  /** how much red, green and blue the air removes per metre, and the height it thins over */
  uAir: { value: new THREE.Vector4(0.0003, 0.00035, 0.00042, 1200) },
  uSkyMap: { value: null as THREE.Texture | null },
  uSkySoft: { value: null as THREE.Texture | null },
  /** colour of the veil of near air for every compass direction */
  uVeilMap: { value: null as THREE.Texture | null },
  /** strength of all lamps: 0 by day, about 0.01 at dusk and 1 at night, when the camera opens up as well */
  uLamps: { value: 0 },
  /** light that lamps throw on the ground, seen from above, and the square it covers: corner in x and z, one over width and depth */
  uLampMap: { value: null as THREE.Texture | null },
  uLampBox: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** 1 while drawing the view that the water mirrors */
  uMirror: { value: 0 },
  /** height of the water that mirrors: 0 for the lake */
  uMirrorLevel: { value: 0 },
  uMirrorMap: { value: null as THREE.Texture | null },
  uMirrorMatrix: { value: new THREE.Matrix4() },
}

/** Sky pictures keep more detail near the horizon: height is stored as a square root. */
export const SKY_UV = /* glsl */ `
vec2 skyUv(vec3 d){ return vec2(atan(d.x, -d.z) * .15915494 + .5, sqrt(clamp(asin(clamp(d.y, -1., 1.)) * .63661977, 0., 1.))); }
`

export const AIR = /* glsl */ `
uniform vec4 uAir; uniform sampler2D uSkySoft, uVeilMap;
${SKY_UV}
/** Distance washes a colour out: first with light from the air close by, far away with the sky that stands behind it. */
vec3 throughAir(vec3 c, vec3 wp){
  vec3 d = wp - cameraPosition; float len = max(length(d), .001); vec3 rd = d / len;
  float k = rd.y / uAir.w, x = len * k;
  float od = exp(-max(cameraPosition.y, 0.) / uAir.w) * (abs(x) > 1e-3 ? (1. - exp(-x)) / k : len);
  vec3 keep = exp(-uAir.rgb * od);
  vec3 behind = texture2D(uSkySoft, skyUv(normalize(vec3(rd.x, max(rd.y, 0.) + .03, rd.z)))).rgb;
  vec3 close = texture2D(uVeilMap, vec2(skyUv(rd).x, .5)).rgb;
  return c * keep + mix(close, behind, smoothstep(.3, 3., uAir.g * od)) * (1. - keep);
}
`

const COMMON = /* glsl */ `
uniform float uTime, uSub, uLamps, uMirror, uMirrorLevel;
uniform vec3 uSunDir, uSunLight, uBounce, uFill;
varying vec3 vWp, vWn;
${NOISE}
${AIR}
/** A different threshold per pixel and per sub-frame, so averaged edges and leaves become smooth. */
float sieve(){ return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uSub); }
/** The same without any order between neighbours: what is left of it after averaging looks like film grain, not like a woven pattern. */
float grit(){ return fract(hash1(gl_FragCoord.xy) + uSub); }
/** Lamps light what lies flat below them most, and little of what rises above them. */
uniform sampler2D uLampMap; uniform vec4 uLampBox;
vec3 lampsOn(vec3 n){
  if(uLamps <= 0.) return vec3(0.);
  vec2 uv = (vWp.xz - uLampBox.xy) * uLampBox.zw; if(min(uv.x, uv.y) < 0. || max(uv.x, uv.y) > 1.) return vec3(0.);
  vec4 t = textureLod(uLampMap, uv, 0.); float high = vWp.y - t.a / max(t.r + t.g + t.b, 1e-6);
  return t.rgb * uLamps * (n.y > 0. ? mix(.5, 1., n.y) : mix(.5, .1, -n.y)) * exp(-max(high, 0.) * .17);
}
vec3 ambientFrom(vec3 n){ return lampsOn(n) + uFill + 3.14159 * uBounce * clamp(.5 - .5 * n.y, 0., 1.); }
`

export interface Patch {
  /** extra attributes, varyings and functions for the vertex shader */
  vertexHead?: string
  /** edits `transformed`; `objectNormal` is already set */
  vertex?: string
  normal?: string
  /** extra varyings, uniforms and functions for the fragment shader */
  head?: string
  /** edits diffuseColor; `wn` is the world normal of the surface */
  color?: string
  rough?: string
  metal?: string
  /** edits `normal`, in view space */
  bump?: string
  glow?: string
  /** edits gl_FragColor before the air is added */
  final?: string
  /** how much light passes through, as a colour; only for leaves, cloth and paper */
  through?: string
  /** 0..1: how much skylight gets between the leaves, which shade each other more than the shadow map can show */
  sky?: string
  /** 0..1: a mat of upright blades, which a low sun lights far better than a flat floor */
  canopy?: string
  /** how much of its gloss a surface keeps; blades, leaves and rough soil hide most of theirs from the sun and the sky */
  shine?: string
  /** metres that light spreads sideways below the surface, so that shadows on murky water have soft edges */
  soak?: number
  uniforms?: Record<string, THREE.IUniform>
}

const THROUGH = (colour: string, sky: string) => /* glsl */ `
#undef RE_Direct
void RE_Direct_Thin(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  IncidentLight l = directLight;
  l.color *= mix(${sky}, 1., step(.9995, dot(l.direction, (viewMatrix * vec4(uSunDir, 0.)).xyz)));
  RE_Direct_Physical(l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  float back = saturate(.22 - .78 * dot(geometryNormal, l.direction));
  reflectedLight.directDiffuse += l.color * back * material.diffuseColor * (${colour}) * RECIPROCAL_PI;
}
#define RE_Direct RE_Direct_Thin
`

/**
 * Grass is no flat floor. Sunlight that grazes a mat of blades is caught by
 * their sides, so its brightness follows Lommel and Seeliger: light over
 * light plus view, instead of the cosine of a flat surface.
 */
const CANOPY = (share: string) => /* glsl */ `
#undef RE_Direct
void RE_Direct_Canopy(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight){
  vec3 before = reflectedLight.directDiffuse;
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  vec3 up = normalize(vNormal); float lit = max(dot(up, directLight.direction), 0.), seen = max(dot(up, geometryViewDir), 0.), part = ${share};
  // Half of the blades' light still depends on how the turf itself leans.
  float lean = mix(1., clamp(dot(geometryNormal, directLight.direction) / max(lit, .08), 0., 2.), .5);
  vec3 mat_ = directLight.color * 2. * lit / (lit + seen + .02) * lean * BRDF_Lambert(material.diffuseColor);
  reflectedLight.directDiffuse = before + mix(reflectedLight.directDiffuse - before, mat_, part);
}
#define RE_Direct RE_Direct_Canopy
`

/** The soft edge of a shadow is dithered. The dither changes with every sub-frame, so that it averages out instead of staying as a grid of dots. */
const SHADOWS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/interleavedGradientNoise\( gl_FragCoord\.xy \)/g, 'grit()')
/** Every pixel and sub-frame looks for its shadow a little to the side, as far as light wanders before it comes out again. */
const SOAK = (reach: number) => /* glsl */ `
vec3 soaked(){ float s = grit(), a = s * 389.6, r = -${reach.toFixed(3)} * log(1. - .97 * s); return vec3(cos(a) * r, 0., sin(a) * r); }
${SHADOWS.replace('vSunShadowWorldPosition.xyz +', 'vSunShadowWorldPosition.xyz + soaked() +')}`

/** Give a standard material this film's light and air, plus its own snippets. */
export function real<T extends THREE.MeshStandardMaterial>(material: T, s: Patch = {}): T {
  const key = Object.values(s).filter((v) => typeof v !== 'object').join('|')
  material.customProgramCacheKey = () => `real|${key}`
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, L, s.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp, vWn;\nuniform float uTime;\n${s.vertexHead ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${s.normal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${s.vertex ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 q = vec4(transformed, 1.); vec3 m = objectNormal;
          #ifdef USE_INSTANCING
            q = instanceMatrix * q; m = mat3(instanceMatrix) * m;
          #endif
          vWp = (modelMatrix * q).xyz; vWn = normalize(mat3(modelMatrix) * m); }`)
    let fragment = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${s.head ?? ''}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(uMirror > .5 && vWp.y < uMirrorLevel + .01) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 wn = normalize(vWn);\n${s.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${s.rough ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${s.metal ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${s.bump ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${s.glow ?? ''}`)
      // The sky arrives through its own shadowed light, so only bounced light is added here.
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps
        .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', `iblIrradiance += ambientFrom(inverseTransformDirection(geometryNormal, viewMatrix)) * (${s.sky ?? '1.'});`))
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
{ float g = mix(${s.shine ?? '.6'}, 1., metalnessFactor); material.specularColor *= g; material.specularColorBlended *= g; material.specularF90 *= g; }`)
      .replace('#include <fog_fragment>', `${s.final ?? ''}\n// One broken pixel would spread into a dark square when the mirrored view is made smaller.
gl_FragColor.rgb = min(max(throughAir(gl_FragColor.rgb, vWp), 0.), vec3(4e4));`)
    fragment = fragment.replace('#include <shadowmap_pars_fragment>', s.soak ? SOAK(s.soak) : SHADOWS)
    if (s.canopy) fragment = fragment.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${CANOPY(s.canopy)}`)
    if (s.through) fragment = fragment.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${THROUGH(s.through, s.sky ?? '1.')}`)
    shader.fragmentShader = fragment
  }
  return material
}

/** Depth-only twin for shadows: it moves its vertices and drops see-through pixels the same way. */
export function shadowTwin(s: Pick<Patch, 'vertexHead' | 'vertex' | 'uniforms'> & { map?: THREE.Texture | null; cut?: number } = {}) {
  const material = new THREE.MeshDepthMaterial({ map: s.map ?? null, alphaTest: s.map ? s.cut ?? 0.42 : 0, side: THREE.DoubleSide })
  material.customProgramCacheKey = () => `depth|${s.vertexHead}|${s.vertex}`
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, L, s.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\n${s.vertexHead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${s.vertex ?? ''}`)
  }
  return material
}
