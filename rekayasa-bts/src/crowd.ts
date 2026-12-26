import * as THREE from 'three'
import { roundNormals } from '../../film/src/engine/kit'
import { U, depthTwin, extend, random } from '../../film/src/engine/shared'
import { BOWL, LEVEL, places } from './bowl'
import { BEHIND, ROOM, STAGE_LIGHT } from './glow'

const tau = Math.PI * 2

/** What someone wears and does follows from one number, so a person looks the same as a dot far away and as a figure close by. */
const WHO = /* glsl */ `
float pick(float seed, float k){ return fract(seed * k); }
vec3 clothes(float s){ float a = pick(s, 91.7), b = pick(s, 37.3); return a < .27 ? vec3(.022,.021,.026) : a < .52 ? mix(vec3(.15,.055,.33), vec3(.34,.19,.55), b) : a < .74 ? vec3(.62,.60,.58) * (.75 + .3 * b) : a < .84 ? vec3(.52,.20,.32) : a < .93 ? vec3(.05,.085,.17) : vec3(.33,.27,.20); }
vec3 hairs(float s){ float a = pick(s, 53.9), b = pick(s, 71.3); return pick(s, 17.9) < .34 ? (a < .4 ? vec3(.030,.028,.034) : a < .7 ? vec3(.33,.26,.24) : mix(vec3(.24,.14,.36), vec3(.50,.40,.44), b)) : a < .86 ? vec3(.012,.009,.008) : vec3(.10,.045,.022); }
bool veiled(float s){ return pick(s, 17.9) < .34; }
vec3 skins(float s){ return mix(vec3(.44,.26,.165), vec3(.25,.135,.078), pick(s, 29.3)); }
`

export interface Everyone { at: Float32Array; seed: Float32Array; count: number }
/** Every place in the stadium in a shuffled order, so that the first few are spread over the whole of it. */
export function everyone(): Everyone {
  const all = places(), count = all.length / 4, rnd = random(26), order = Uint32Array.from({ length: count }, (_, i) => i), at = new Float32Array(count * 4), seed = new Float32Array(count)
  for (let i = count - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t }
  order.forEach((from, i) => { at.set(all.subarray(from * 4, from * 4 + 4), i * 4); seed[i] = rnd() })
  return { at, seed, count }
}

const three = (at: Float32Array, lift = 0) => { const n = at.length / 4, out = new Float32Array(n * 3); for (let i = 0; i < n; i++) { out[i * 3] = at[i * 4]; out[i * 3 + 1] = at[i * 4 + 1] + lift; out[i * 3 + 2] = at[i * 4 + 2] } return out }

/** People from a dozen metres on: each one a small painted card that turns to the visitor. */
export function farCrowd(e: Everyone, share: number) {
  const g = new THREE.BufferGeometry(), n = Math.floor(e.count * share)
  g.setAttribute('position', new THREE.BufferAttribute(three(e.at).slice(0, n * 3), 3))
  g.setAttribute('seed', new THREE.BufferAttribute(e.seed.slice(0, n), 1))
  const p = new THREE.Points(g, new THREE.ShaderMaterial({
    toneMapped: false, uniforms: { ...ROOM, uDay: DAY, uLamp: U.uLamp, uNoise: U.uNoise, uTime: U.uTime },
    vertexShader: /* glsl */ `attribute float seed; uniform float uPx; uniform vec3 uDay; varying vec3 vTop, vHair, vSkin, vLight; varying vec4 vPose; ${STAGE_LIGHT}\n${WHO}
      void main(){
        vec4 m = viewMatrix * vec4(position + vec3(0., .95, 0.), 1.); gl_Position = projectionMatrix * m; gl_PointSize = 2.1 * uPx / max(-m.z, .1);
        float tall = 1.54 + .24 * pick(seed, 7.3), pose = pick(seed, 61.7);
        vec3 view = normalize(cameraPosition - position - vec3(0., 1.3, 0.)); vec3 c = vec3(${BOWL.x.toFixed(1)}, 0., ${BOWL.z.toFixed(1)}) - position; float front = dot(normalize(c.xz), normalize(view.xz));
        vTop = clothes(seed); vHair = hairs(seed); vSkin = front > -.1 ? skins(seed) : vHair; bool empty = seed > uFull; vPose = vec4(tall, empty ? 9. : uShow < .5 ? 0. : pose < .42 ? 1. : pose < .56 ? 2. : pose < .7 ? 3. : 0., gl_PointSize, veiled(seed) ? 1. : pick(seed, 23.1) < .62 ? .5 : 0.);
        vLight = stageLight(position + vec3(0., 1.35, 0.), normalize(view + vec3(0., .1, 0.))) + uDay * (.75 + .25 * front) + vec3(.012, .009, .020);
        // On the pitch a chair stands where nobody has come yet; in the stands the seats are painted.
        if(empty && position.y > 1. || away(position) < uNear) gl_Position = vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: /* glsl */ `varying vec3 vTop, vHair, vSkin, vLight; varying vec4 vPose;
      float limb(vec2 p, vec2 a, vec2 b, float r){ vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)) - r; }
      void main(){
        vec2 p = vec2((gl_PointCoord.x - .5) * 2.1, .95 - (gl_PointCoord.y - .5) * 2.1); float h = vPose.x, blur = 2.1 / vPose.z;
        if(vPose.y > 8.){
          float back = max(abs(p.x) - .215, abs(p.y - .66) - .2), pan = max(abs(p.x) - .215, abs(p.y - .43) - .035), leg = max(abs(abs(p.x) - .19) - .018, abs(p.y - .22) - .22);
          if(min(back, min(pan, leg)) > blur * .3) discard; gl_FragColor = vec4(vec3(.034, .035, .040) * (.7 + .6 * smoothstep(.5, .86, p.y)) * vLight, 1.); return;
        }
        // Far away a person is a few pixels: keep the size right and leave out what cannot be seen.
        float head = length((p - vec2(0., h - .13)) * vec2(1.15, 1.)) - .125, body = max(abs(p.x) - mix(.13, .225, smoothstep(.75, 1.32, p.y) * smoothstep(h - .2, h - .33, p.y)), max(p.y - (h - .22), -p.y));
        float arms = 1e3; vec2 sh = vec2(.2, h - .34);
        if(vPose.y > .5 && vPose.y < 2.5) arms = min(limb(p, sh, vec2(.30, h - .10), .05), limb(p, vec2(.30, h - .10), vec2(.25, h + .20), .042));
        if(vPose.y > 1.5 && vPose.y < 2.5){ vec2 o = vec2(-p.x, p.y); arms = min(arms, min(limb(o, sh, vec2(.32, h - .12), .05), limb(o, vec2(.32, h - .12), vec2(.24, h + .16), .042))); }
        if(vPose.y > 2.5){ vec2 o = vec2(abs(p.x), p.y); arms = min(limb(o, sh, vec2(.26, h - .58), .05), limb(o, vec2(.26, h - .58), vec2(.09, h - .42), .042)); }
        // A veil spreads over the shoulders, long hair falls straight.
        bool veil = vPose.w > .75; float drop = vPose.w > .25 ? max(abs(p.x) - (veil ? mix(.17, .105, smoothstep(h - .46, h - .2, p.y)) : .098), max(p.y - h + .12, h - (veil ? .47 : .43) - p.y)) : 1e3, top = min(head, drop);
        float d = min(top, min(body, arms)); if(d > blur * .35) discard;
        bool face = p.y < h - .085 && (vPose.w < .25 || length(p - vec2(0., h - .14)) < .085);
        vec3 c = top < blur * .35 && top < arms ? (face ? vSkin : vHair) : body < arms ? mix(vec3(.03, .034, .05), vTop, smoothstep(.80, .86, p.y)) : mix(vTop, vSkin, smoothstep(h - .12, h - .02, p.y));
        // A round shape is brighter towards the light above and darker between neighbours.
        c *= (.62 + .38 * smoothstep(0., -.06, d)) * mix(.25, 1., smoothstep(.35, 1.25, p.y));
        gl_FragColor = vec4(c * vLight, 1.);
      }`,
  }))
  p.frustumCulled = false
  p.name = 'penonton'
  return p
}
/** Daylight on people, set together with the light of the hour. */
export const DAY = { value: new THREE.Vector3() }

/** Light sticks, one for each of the first `count` people. */
export function sticks(e: Everyone, count: number) {
  const tones = ['#8b3dff', '#7a2bff', '#a45cff', '#c89bff', '#6a35ff', '#ff7ad9'].map((c) => new THREE.Color(c)), n = Math.min(count, e.count), tint = new Float32Array(n * 3), phase = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const c = tones[Math.floor(e.seed[i] ** 1.6 * tones.length)]
    tint.set([c.r, c.g, c.b], i * 3)
    phase.set([e.seed[i], Math.atan2(e.at[i * 4 + 2] - BOWL.z, e.at[i * 4] - BOWL.x)], i * 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(three(e.at.subarray(0, n * 4), 1.78), 3))
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3))
  g.setAttribute('phase', new THREE.BufferAttribute(phase, 2))
  return g
}

// ---- close by -------------------------------------------------------------------
const L = { Body: 0, Leg: 1, ArmL: 3, ArmR: 4, ForeL: 5, ForeR: 6, Head: 7, Short: 8, Long: 9, Veil: 10, Stick: 11, Phone: 12, Fist: 13, Open: 14 } as const
const T = { Top: 0, Bottom: 1, Skin: 2, Hair: 3, Dark: 4, Bulb: 5, Screen: 6 } as const

/** A standing person made of rounded parts; arms, hair and what they hold are chosen per person in the shader. */
function figure() {
  const pos: number[] = [], limb: number[] = [], tone: number[] = []
  const add = (g: THREE.BufferGeometry, l: number, t: number, m?: THREE.Matrix4) => {
    const n = g.index ? g.toNonIndexed() : g
    if (m) n.applyMatrix4(m)
    pos.push(...Array.from(n.attributes.position.array))
    for (let i = 0; i < n.attributes.position.count; i++) { limb.push(l); tone.push(t) }
  }
  const tube = (a: number[], b: number[], r0: number, r1: number, l: number, t: number, flat = 1, sides = 9) => {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), len = d.length()
    add(new THREE.CylinderGeometry(r1, r0, len, sides, 1, true).scale(1, 1, flat), l, t, new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)))
  }
  const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number, l: number, t: number, w = 10, h = 8) => add(new THREE.SphereGeometry(1, w, h), l, t, new THREE.Matrix4().makeScale(rx, ry, rz).setPosition(x, y, z))
  /** A closed shape from rings, bottom to top: height, half width, half depth, shift back. `out` presses points in or out, `rag` makes the lowest edge uneven. */
  const turned = (rings: number[][], l: number, t: number, n: number, out: (a: number, y: number) => number, rag = 0) => {
    const tri: number[] = [], at = (r: number, j: number) => {
      const [y, x, z, back = 0] = rings[r], a = (j % n) / n * tau, k = out(a, y)
      return [Math.sin(a) * x * k, y - (r ? 0 : rag * (0.5 + 0.5 * Math.sin(a * 5 + 1))), Math.cos(a) * z * k + back]
    }
    for (let r = 1; r < rings.length; r++) for (let j = 0; j < n; j++) { const a = at(r - 1, j), c = at(r, j + 1); tri.push(...a, ...at(r - 1, j + 1), ...c, ...a, ...c, ...at(r, j)) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3))
    add(g, l, t)
  }
  turned([[0.84, 0.172, 0.12], [0.95, 0.166, 0.117], [1.08, 0.15, 0.106], [1.2, 0.166, 0.113], [1.31, 0.187, 0.114], [1.375, 0.197, 0.105], [1.42, 0.178, 0.09], [1.455, 0.112, 0.074], [1.485, 0.058, 0.057]], L.Body, T.Top, 16, (a, y) => 1 + 0.014 * Math.sin(a * 5 + y * 9))
  tube([0, 1.43, 0], [0, 1.54, 0.012], 0.054, 0.05, L.Body, T.Skin)
  ball(0, 1.625, 0.018, 0.076, 0.112, 0.094, L.Head, T.Skin, 14, 10)
  ball(0.077, 1.615, 0.01, 0.012, 0.03, 0.02, L.Head, T.Skin, 5, 4)
  ball(-0.077, 1.615, 0.01, 0.012, 0.03, 0.02, L.Head, T.Skin, 5, 4)
  // Hair in locks, long hair in strands with loose ends, and a veil that falls in folds over the back.
  turned([[1.548, 0.05, 0.05, -0.03], [1.575, 0.067, 0.076, -0.024], [1.61, 0.081, 0.097, -0.018], [1.655, 0.093, 0.107, -0.014], [1.695, 0.088, 0.101, -0.013], [1.73, 0.07, 0.083, -0.013], [1.756, 0.042, 0.052, -0.014], [1.769, 0.004, 0.005, -0.014]], L.Short, T.Hair, 20, (a, y) => 1 + 0.045 * Math.sin(a * 5 + y * 31) * Math.sin(y * 47 + a * 2) + 0.022 * Math.sin(a * 11 + y * 60))
  turned([[1.2, 0.066, 0.028, -0.1], [1.27, 0.09, 0.044, -0.096], [1.36, 0.102, 0.056, -0.086], [1.45, 0.101, 0.068, -0.07], [1.53, 0.097, 0.084, -0.048], [1.6, 0.097, 0.102, -0.024], [1.665, 0.094, 0.107, -0.016], [1.72, 0.076, 0.088, -0.015], [1.753, 0.045, 0.054, -0.016], [1.769, 0.004, 0.005, -0.016]], L.Long, T.Hair, 24, (a, y) => 1 + (0.02 + 0.12 * Math.max(0, 1.52 - y)) * (Math.sin(a * 9 + y * 7) + 0.6 * Math.sin(a * 11 - y * 12)), 0.06)
  turned([[1.2, 0.152, 0.132, -0.02], [1.28, 0.163, 0.138, -0.02], [1.35, 0.166, 0.134, -0.018], [1.41, 0.153, 0.122, -0.016], [1.46, 0.127, 0.109, -0.014], [1.52, 0.102, 0.102, -0.015], [1.59, 0.102, 0.109, -0.018], [1.655, 0.1, 0.112, -0.02], [1.71, 0.083, 0.098, -0.02], [1.75, 0.051, 0.062, -0.021], [1.77, 0.004, 0.005, -0.021]], L.Veil, T.Hair, 24, (a, y) => 1 + Math.min(1, Math.max(0, (1.54 - y) / 0.2)) * (0.05 * Math.sin(a * 7 + y * 5) + 0.03 * Math.sin(a * 4 + 2)), 0.035)
  for (const s of [1, -1]) {
    const arm = s > 0 ? L.ArmL : L.ArmR, fore = s > 0 ? L.ForeL : L.ForeR
    tube([s * 0.082, 0.9, 0], [s * 0.088, 0.48, 0.008], 0.092, 0.066, L.Leg, T.Bottom)
    tube([s * 0.088, 0.48, 0.008], [s * 0.09, 0.07, -0.01], 0.066, 0.05, L.Leg, T.Bottom)
    add(new THREE.BoxGeometry(0.09, 0.08, 0.26), L.Leg, T.Dark, new THREE.Matrix4().makeTranslation(s * 0.09, 0.04, 0.045))
    ball(s * 0.184, 1.366, 0, 0.058, 0.056, 0.059, arm, T.Top, 10, 8)
    tube([s * 0.188, 1.366, 0], [s * 0.212, 1.11, 0], 0.056, 0.043, arm, T.Top)
    ball(s * 0.212, 1.11, 0, 0.043, 0.043, 0.043, fore, T.Skin, 8, 6)
    tube([s * 0.212, 1.11, 0], [s * 0.212, 1.0, 0], 0.041, 0.038, fore, T.Skin)
    tube([s * 0.212, 1.0, 0], [s * 0.212, 0.865, 0], 0.038, 0.026, fore, T.Skin)
    // An open hand; the right one closes when it holds a light stick.
    const hand = s > 0 ? L.ForeL : L.Open, x = s * 0.212
    ball(x, 0.825, 0.002, 0.04, 0.05, 0.017, hand, T.Skin, 9, 7)
    for (let f = 0; f < 4; f++) {
      const u = f - 1.5, l = [0.066, 0.078, 0.074, 0.056][f], a = [x + s * u * 0.019, 0.79 + Math.abs(u) * 0.003, 0.004], b = [x + s * u * 0.027, 0.79 - l * 0.55, 0.008], c = [x + s * u * 0.031, 0.79 - l, 0.018]
      tube(a, b, 0.0102, 0.0092, hand, T.Skin, 1, 6)
      tube(b, c, 0.0092, 0.0066, hand, T.Skin, 1, 6)
    }
    tube([x - s * 0.034, 0.84, 0.006], [x - s * 0.068, 0.8, 0.018], 0.0115, 0.0085, hand, T.Skin, 1, 6)
  }
  ball(-0.212, 0.832, 0.014, 0.041, 0.043, 0.038, L.Fist, T.Skin, 10, 8)
  for (let f = 0; f < 4; f++) ball(-0.212, 0.858 - f * 0.018, 0.04, 0.034, 0.0108, 0.019, L.Fist, T.Skin, 7, 5)
  tube([-0.18, 0.85, 0.02], [-0.196, 0.81, 0.052], 0.0125, 0.01, L.Fist, T.Skin, 1, 6)
  // A plain globe on a handle, and a phone held up.
  tube([-0.212, 0.83, 0.02], [-0.212, 0.66, 0.02], 0.016, 0.02, L.Stick, T.Dark, 1, 7)
  ball(-0.212, 0.6, 0.02, 0.058, 0.058, 0.058, L.Stick, T.Bulb, 12, 9)
  add(new THREE.BoxGeometry(0.155, 0.076, 0.009), L.Phone, T.Dark, new THREE.Matrix4().makeTranslation(-0.15, 0.79, 0.03))
  add(new THREE.PlaneGeometry(0.147, 0.068).rotateY(0), L.Phone, T.Screen, new THREE.Matrix4().makeTranslation(-0.15, 0.79, 0.0355))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aLimb', new THREE.Float32BufferAttribute(limb, 1))
  g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 1))
  g.computeVertexNormals()
  roundNormals(g, 0.2)
  return g
}

const POSE = {
  vertexHead: `attribute float aLimb, aTone; attribute vec2 aWho; uniform float uFull, uShow; varying float vTone, vSeed; varying vec2 vCard; ${WHO}
    vec3 swing(vec3 p, vec3 o, float a){ p -= o; float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c) + o; }
    vec3 lean(vec3 p, vec3 o, float a){ p -= o; float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z) + o; }`,
  // aWho: seed, and 1 for the seven figures on the stage. `nrm` is the normal after the pose.
  vertex: (then = '') => `{ vec3 nrm = normal; float s = aWho.x, limb = floor(aLimb + .5), pose = pick(s, 61.7); vTone = aTone; bool cast_ = aWho.y > .5; vSeed = cast_ ? s + 2. : s; vCard = vec2((position.x + .15) / .147 + .5, (position.y - .79) / .068 + .5); if(cast_) pose = .99;
    // Long sleeves for some.
    if((limb == 5. || limb == 6.) && position.y > .87 && (cast_ || veiled(s) || pick(s, 67.1) < .4)) vTone = 0.;
    // Which arms are up, as in the far crowd: one with a light stick, both, both hands in front, or a phone.
    float up = pose < .42 ? 1. : pose < .56 ? 2. : pose < .7 ? 3. : pose < .86 ? 4. : 0., v = pick(s, 83.1); if(uShow < .5 && !(up == 4. && v < .4)) up = 0.;
    bool right = limb == 4. || limb == 6. || limb > 10.5, left = limb == 3. || limb == 5.;
    vec4 a = vec4(-.10, -.25, -.10, -.25); // shoulder and elbow, right then left
    if(up == 1.) a.xy = vec2(-2.35 - .45 * v, -.55 + .4 * v); if(up == 2.) a = vec4(-2.6 - .3 * v, -.35, -2.5 - .4 * v, -.4); if(up == 3.) a = vec4(-.75, -1.75, -.75, -1.75); if(up == 4.) a = vec4(-1.75 - .2 * v, -.85, -1.65 - .2 * v, -.95);
    float side = right ? -1. : 1., raise = right ? a.x : a.z, bend = right ? a.y : a.w;
    if(limb == 5. || limb == 6. || limb > 10.5){ transformed = swing(transformed, vec3(0., 1.11, 0.), bend); nrm = swing(nrm, vec3(0.), bend); }
    if(right || left){ float open = side * (up == 4. ? .42 : .07 * raise * (.4 + v)); transformed = lean(swing(transformed, vec3(0., 1.366, 0.), raise), vec3(side * .186, 1.366, 0.), open); nrm = lean(swing(nrm, vec3(0.), raise), vec3(0.), open);
      if(up == 3.) transformed.x *= mix(1., .3, smoothstep(.1, .32, transformed.z)); }
    bool veil = veiled(s) && !cast_, long_ = !veil && pick(s, 23.1) < .62 && !cast_;
    bool hide = (limb == 8. && (veil || long_)) || (limb == 9. && !long_) || (limb == 10. && !veil) || ((limb == 11. || limb == 13.) && up != 1.) || (limb == 12. && up != 4.) || (limb == 14. && up == 1.);
    if(limb == 7. || limb == 8. || limb == 9. || limb == 10.){ if(!hide) transformed = swing(transformed, vec3(0., 1.5, 0.), (pick(s, 41.3) - .6) * .22); }
    transformed.x += (pick(s, 19.1) - .5) * .10 * smoothstep(.2, 1.5, transformed.y);
    if(hide || (!cast_ && s > uFull) || (cast_ && uFull < .9)) transformed = vec3(0., -1., 0.); ${then} }`,
}

/** Solid people around the seat, and seven plain figures on the stage that show how big a person is there. */
export class Fans {
  readonly mesh: THREE.InstancedMesh
  readonly chairs: THREE.InstancedMesh
  private who: THREE.InstancedBufferAttribute
  constructor(private all: Everyone, private most: number) {
    const g = figure()
    this.who = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2)
    g.setAttribute('aWho', this.who)
    this.mesh = new THREE.InstancedMesh(g, extend(new THREE.MeshStandardMaterial({ roughness: 0.82, side: THREE.DoubleSide, envMapIntensity: 0.5 }), {
      vertexHead: POSE.vertexHead, vertex: POSE.vertex('objectNormal = nrm;'), uniforms: ROOM,
      head: `varying float vTone, vSeed; varying vec2 vCard; ${STAGE_LIGHT}\n${WHO}`,
      color: `float t = floor(vTone + .5); diffuseColor.rgb = t < .5 ? clothes(vSeed) : t < 1.5 ? (pick(vSeed, 13.7) < .5 ? vec3(.022,.03,.055) : vec3(.02)) : t < 2.5 ? skins(vSeed) : t < 3.5 ? hairs(vSeed) : vec3(.02);
        bool star = vSeed > 1.5, hair = t > 2.5 && t < 3.5, veil = hair && veiled(vSeed) && !star; vec3 side = normalize(cross(vec3(0., 1., 0.), wn) + 1e-4);
        // The seven on the stage are plain mannequins, not portraits.
        if(star) diffuseColor.rgb = t > .5 && t < 1.5 || t > 3.5 ? vec3(.10) : vec3(.62, .60, .58);
        else if(t < 1.5 || veil){
          // Folds in the cloth.
          float fold = fbm(wn.xz * 1.7 + vec2(vWp.y * 5., vWp.y * 2.3) + vSeed * 40.) - .5; diffuseColor.rgb *= 1. + .7 * fold; wn = normalize(wn + side * fold * 1.6 + vec3(0., fold, 0.));
        } else if(hair){
          // Strands that catch the light, and a loose outline instead of a clean edge.
          vec2 lock_ = wn.xz * 22. + vSeed * 90.; float strand = vnoise(lock_ + vWp.y * 1.3); diffuseColor.rgb *= .5 + strand;
          if(1. - abs(dot(normalize(cameraPosition - vWp), wn)) > .68 + .32 * vnoise(lock_ * 1.4 + vWp.y * 23.)) discard; wn = normalize(wn + side * (strand - .5) * 1.5);
        }
        float facing = abs(dot(normalize(cameraPosition - vWp), wn));
        // During the show whoever stands in front is little more than an outline against the stage.
        diffuseColor.rgb *= mix(1., .34, uShow * uSeat * (star ? 0. : 1.));`,
      rough: 'if(hair && !veil) roughnessFactor = .5;', bump: 'normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);',
      glow: `vec3 toEye = normalize(cameraPosition - vWp); float rim = pow(1. - facing, 2.8);
        totalEmissiveRadiance += diffuseColor.rgb * stageLight(vWp, wn) * 1.2 + (diffuseColor.rgb * 2.4 + .035) * stageLight(vWp, -toEye) * rim * (star ? 0. : 1.5);
        // Follow spots from the towers reach the stage from every side.
        if(star) totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .94, .90) * (.18 + .82 * facing) * .8 * uShow;
        if(t > 4.5 && t < 5.5) totalEmissiveRadiance += mix(vec3(.22,.04,.80), mix(vec3(.60,.34,1.), vec3(.95,.72,1.), pick(vSeed, 5.3)), pow(facing, 1.7)) * 1.05 * uShow;
        if(t > 5.5){
          // What the phone films: screens above, the ring of the stage, light sticks below.
          vec2 q = vCard; float band = step(.50, q.y) * step(q.y, .76) * step(.14, q.x) * step(q.x, .86) * step(.035, abs(abs(q.x - .5) - .13));
          vec3 shot = mix(vec3(.028,.016,.050), mix(vec3(1.,.42,.56), vec3(.16,.30,.95), smoothstep(.50, .78, q.y)), band);
          shot += vec3(1.,.20,.13) * exp(-pow(length((q - vec2(.5, .39)) * vec2(1., 3.4)) * 16. - 3., 2.)) + vec3(.50,.28,1.) * step(.90, hash1(floor(q * vec2(64., 30.)) + vSeed)) * step(q.y, .36) * .7;
          totalEmissiveRadiance += shot * .62 * uShow;
        }`,
      final: 'gl_FragColor.rgb = smoke(gl_FragColor.rgb, vWp);',
    }), most)
    this.mesh.customDepthMaterial = depthTwin({ vertexHead: POSE.vertexHead, vertex: POSE.vertex(), uniforms: ROOM })
    this.mesh.name = 'orang'

    // Seat pan, back and bracket of one tip-up seat.
    const seat = new THREE.BufferGeometry(), parts = [new THREE.BoxGeometry(0.43, 0.045, 0.40).translate(0, 0.43, -0.02), new THREE.BoxGeometry(0.43, 0.40, 0.04).rotateX(-0.16).translate(0, 0.66, -0.235), new THREE.BoxGeometry(0.07, 0.42, 0.26).translate(0, 0.21, -0.08)].map((b) => b.toNonIndexed())
    for (const name of ['position', 'normal']) seat.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((b) => Array.from(b.attributes[name].array)), 3))
    this.chairs = new THREE.InstancedMesh(seat, extend(new THREE.MeshStandardMaterial({ roughness: 0.55, envMapIntensity: 0.7 }), {
      uniforms: ROOM, head: STAGE_LIGHT, color: 'diffuseColor.rgb *= .8 + .3 * fbm(vWp.xz * 5.);', glow: 'totalEmissiveRadiance += diffuseColor.rgb * stageLight(vWp, wn);', final: 'gl_FragColor.rgb = smoke(gl_FragColor.rgb, vWp);',
    }), most * 2)
    this.chairs.name = 'kursi'
    for (const m of [this.mesh, this.chairs]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false }
  }

  /** Put figures and chairs on the places around `eye`. Everything farther than the returned distance is a painted card. */
  gather(eye: THREE.Vector3) {
    const { at, seed, count } = this.all, near: [number, number][] = [], look = ROOM.uFace.value.set(BOWL.x - eye.x, BOWL.z - eye.z).normalize()
    for (let i = 0; i < count; i++) {
      const dx = at[i * 4] - eye.x, dz = at[i * 4 + 2] - eye.z, d = Math.hypot(dx, at[i * 4 + 1] - eye.y, dz) * (dx * look.x + dz * look.y > 0 ? 1 : BEHIND)
      if (d < 26 && Math.hypot(dx, dz) > 0.3) near.push([d, i])
    }
    near.sort((a, b) => a[0] - b[0])
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), cast = 7
    const limit = Math.min(26, near[Math.min(near.length, this.most - cast) - 1]?.[0] ?? 26)
    let people = 0, seats = 0
    const put = (x: number, y: number, z: number, face: number, s: number, tall: number, stage: number) => {
      this.mesh.setMatrixAt(people, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, face), new THREE.Vector3(tall, tall, tall)))
      this.who.setXY(people++, s, stage)
    }
    for (const [d, i] of near) {
      if (d >= limit) break
      const x = at[i * 4], y = at[i * 4 + 1], z = at[i * 4 + 2], face = at[i * 4 + 3], s = seed[i], flat = y < 1, fx = Math.sin(face), fz = Math.cos(face)
      const ahead = (x - eye.x) * look.x + (z - eye.z) * look.y, beside = Math.abs((x - eye.x) * look.y - (z - eye.z) * look.x)
      if (seats < this.most * 2) {
        this.chairs.setMatrixAt(seats, m.compose(new THREE.Vector3(x - fx * 0.2, y, z - fz * 0.2), q.setFromAxisAngle(up, face), new THREE.Vector3(1, 1, 1)))
        const w = Math.sin(Math.atan2(z - BOWL.z, x - BOWL.x) * 8 + y * 1.1) * 0.5 + 0.5, h = (s * 131.7) % 1
        this.chairs.setColorAt(seats++, c.set(flat ? '#26272b' : h < 0.25 + 0.55 * w ? '#a81d18' : h < 0.82 ? '#cbc9c4' : '#5b5c5f'))
      }
      // Nobody leans over the visitor, and on the flat pitch those right in front are not tall.
      const reach = Math.hypot(x - eye.x, z - eye.z)
      if (reach < 0.75 || (ahead < 0.2 && reach < 1.3)) continue
      const height = 1.54 + 0.24 * ((s * 7.3) % 1), clear = flat && ahead > 0 && beside < 0.4 + ahead * 0.12 && ahead < 9
      const nudge = flat ? ((s * 311) % 1 - 0.5) * 0.12 : 0
      put(x + fx * 0.14 + nudge, y, z + fz * 0.14, face + ((s * 97) % 1 - 0.5) * 0.5, s, (clear ? Math.min(height, 1.56) : height) / 1.74, 0)
    }
    for (let i = 0; i < cast; i++) { const a = i / cast * tau + 0.3; put(BOWL.x + Math.cos(a) * 7.5, LEVEL.round, BOWL.z + Math.sin(a) * 7.5, Math.atan2(Math.cos(a), Math.sin(a)), (0.13 + i * 0.117) % 1, 1.02, 1) }
    this.mesh.count = people
    this.chairs.count = seats
    this.mesh.instanceMatrix.needsUpdate = this.who.needsUpdate = this.chairs.instanceMatrix.needsUpdate = true
    if (this.chairs.instanceColor) this.chairs.instanceColor.needsUpdate = true
    return limit
  }
}
