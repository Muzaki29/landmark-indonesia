import * as THREE from 'three'
import { BOWL, PANELS } from './bowl'

/** What the inside of the stadium shares: how much of the show is on, who has arrived, and where the visitor sits. */
export const ROOM = {
  /** 0 no show, 1 every light in the stands is on */
  uShow: { value: 0 },
  /** 1 while something plays on the screens */
  uScreen: { value: 0 },
  /** share of the crowd that is inside */
  uFull: { value: 0 },
  /** floodlights under the roof, on before and after the show */
  uHouse: { value: 0 },
  /** 1 while the picture is taken from a seat */
  uSeat: { value: 0 },
  uEye: { value: new THREE.Vector3() },
  /** from the seat to the stage, along the ground */
  uFace: { value: new THREE.Vector2(0, 1) },
  /** within this many metres of the seat people and chairs are solid models; behind the visitor the reach is shorter, see `away` */
  uNear: { value: 12 },
  /** pixels that one metre covers at a distance of one metre */
  uPx: { value: 900 },
}

const vec = (...v: number[]) => `vec3(${v.map((n) => n.toFixed(2)).join(', ')})`
const ends = [0, 1].map((e) => { const l = PANELS.filter((p) => p.end === e); return vec(BOWL.x, 14.5, l.reduce((s, p) => s + (p.a[1] + p.b[1]) / 2 / l.length, 0)) })

/** How much farther a metre behind the visitor counts than one towards the stage. */
export const BEHIND = 1.8
/** Distance from the visitor, by which solid models take over from painted ones. */
export const AWAY = /* glsl */ `
uniform float uNear; uniform vec3 uEye; uniform vec2 uFace;
float away(vec3 p){ vec3 d = p - uEye; return length(d) * (dot(d.xz, uFace) > 0. ? 1. : ${BEHIND.toFixed(1)}); }
`

/** Light that the stage and the screens throw on a point `p` that faces `n`. */
export const STAGE_LIGHT = /* glsl */ `
uniform float uShow, uScreen, uFull, uSeat, uHouse;
${AWAY}
vec3 stageLight(vec3 p, vec3 n){
  vec3 house = vec3(1., .97, .91) * uHouse * (.10 + .42 * max(n.y, 0.)) * smoothstep(34., 30., p.y);
  if(uShow <= 0.) return house;
  vec3 l = ${vec(BOWL.x, 10, BOWL.z)} - p; float d = dot(l, l); vec3 e = vec3(1., .70, .88) * max(dot(n, l) / sqrt(d) * .8 + .2, 0.) * 620. / (d + 420.);
  l = ${ends[0]} - p; d = dot(l, l); e += vec3(.62, .55, 1.) * max(dot(n, l) / sqrt(d) * .85 + .15, 0.) * 430. / (d + 300.);
  l = ${ends[1]} - p; d = dot(l, l); e += vec3(.95, .55, .82) * max(dot(n, l) / sqrt(d) * .85 + .15, 0.) * 430. / (d + 300.);
  return house + (e + vec3(.030, .014, .062)) * uShow;
}
/** Smoke in the light makes the far side paler. */
vec3 smoke(vec3 c, vec3 p){ float d = distance(p, cameraPosition); return mix(c, vec3(.050, .026, .105), (1. - exp(-d * .0022)) * uShow * uSeat); }
`

/** Moving pictures on the screens: `u` metres along a banner, `v` 0 to 1 upwards. Colours only, no artwork of the tour. */
export const SCREEN_PICTURE = /* glsl */ `
vec3 stripes(float u, float v, float t){
  float w = u * .32 + sin(v * 3.1 + t * .7) * .5 - t * .55; float i = floor(w), f = fract(w), h = hash1(vec2(i, 3.));
  vec3 c = h < .3 ? vec3(1., .10, .16) : h < .5 ? vec3(1., .62, .74) : h < .68 ? vec3(.36, .16, 1.) : h < .84 ? vec3(.98, .94, .90) : vec3(.05, .28, .95);
  return c * (.72 + .28 * smoothstep(0., .5, min(f, 1. - f)));
}
vec3 dusk(float u, float v, float t){
  float cloud = fbm(vec2(u * .22 - t * .12, v * 2.6 + 4.)); vec3 c = mix(vec3(1., .42, .56), vec3(.16, .30, .95), smoothstep(-.1, .9, v + (cloud - .5) * .7));
  float d = length(vec2(mod(u + 11., 22.) - 11., (v - .42) * 8.)); return c + vec3(1., .78, .62) * (smoothstep(2.4, 2.1, d) * .9 + .4 * exp(-d * .5));
}
vec3 ink(float u, float v, float t){
  vec3 c = vec3(.96, .93, .87); for(int i = 0; i < 4; i++){ float k = float(i), h = .74 - k * .17 + (fbm(vec2(u * (.10 + k * .05) + k * 9. + t * .03, k)) - .5) * .85; c = mix(c, vec3(.16, .15, .17) + (3. - k) * .17, smoothstep(.02, -.03, v - h) * (.92 - .55 * smoothstep(h, h - .5, v))); }
  float d = length(vec2(mod(u + 4., 33.) - 16., (v - .78) * 8.)); return mix(c, vec3(.86, .06, .05), smoothstep(.95, .85, d));
}
vec3 panels(float u, float v, float t){
  float i = floor(u / 5.4 + floor(t * .5) * .5), h = hash1(vec2(i, floor(t * .5))); vec3 c = mix(vec3(.80, .02, .03), vec3(1., .16, .12), v) * (.55 + .6 * h);
  return c + vec3(1., .75, .7) * smoothstep(.05, 0., abs(fract(u / 5.4 + .5 * floor(t * .5)) - fract(t * .5))) * .8;
}
vec3 screenPicture(float u, float v, float t){
  float s = t / 11., i = mod(floor(s), 4.), f = smoothstep(.9, 1., fract(s)); vec3 a, b;
  a = i < .5 ? dusk(u, v, t) : i < 1.5 ? stripes(u, v, t) : i < 2.5 ? ink(u, v, t) : panels(u, v, t);
  if(f <= 0.) return a;
  b = i < .5 ? stripes(u, v, t) : i < 1.5 ? ink(u, v, t) : i < 2.5 ? panels(u, v, t) : dusk(u, v, t);
  return mix(a, b, f);
}
`
