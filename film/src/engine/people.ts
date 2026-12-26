import * as THREE from 'three'
import { roundNormals } from './kit'
import { depthTwin, extend, random } from './shared'

/** Body parts. The vertex shader swings limbs and hides the extras a person does not carry. */
const L = { Body: 0, LegL: 1, LegR: 2, ArmL: 3, ArmR: 4, Head: 5, Hijab: 6, Hair: 7, Bag: 8, Umbrella: 9, Skirt: 10 } as const
const T = { Top: 0, Bottom: 1, Skin: 2, Hair: 3, Veil: 4, Dark: 5, Extra: 6 } as const

class Figure {
  pos: number[] = []
  limb: number[] = []
  tone: number[] = []

  add(g: THREE.BufferGeometry, limb: number, tone: number, m?: THREE.Matrix4) {
    const n = g.index ? g.toNonIndexed() : g
    if (m) n.applyMatrix4(m)
    this.pos.push(...Array.from(n.attributes.position.array))
    for (let i = 0; i < n.attributes.position.count; i++) { this.limb.push(limb); this.tone.push(tone) }
  }

  tube(a: number[], b: number[], r0: number, r1: number, limb: number, tone: number, flat = 1, sides = 8) {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), l = d.length()
    this.add(new THREE.CylinderGeometry(r1, r0, l, sides, 1).scale(1, 1, flat), limb, tone,
      new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)))
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, limb: number, tone: number, w = 10, h = 8) {
    this.add(new THREE.SphereGeometry(1, w, h), limb, tone, new THREE.Matrix4().makeScale(rx, ry, rz).setPosition(x, y, z))
  }
}

function figure() {
  const f = new Figure()
  // Torso from hips to shoulders, a little deeper at the chest
  f.tube([0, 0.86, 0], [0, 1.08, 0], 0.155, 0.14, L.Body, T.Top, 0.72, 10)
  f.tube([0, 1.08, 0], [0, 1.34, 0.005], 0.14, 0.185, L.Body, T.Top, 0.66, 10)
  f.tube([0, 1.34, 0.005], [0, 1.44, 0], 0.185, 0.075, L.Body, T.Top, 0.66, 10)
  f.tube([0, 1.42, 0], [0, 1.52, 0.01], 0.05, 0.048, L.Body, T.Skin)
  f.ball(0, 1.615, 0.015, 0.085, 0.112, 0.098, L.Head, T.Skin)
  f.ball(0, 1.645, -0.012, 0.095, 0.1, 0.104, L.Hair, T.Hair)
  f.ball(0, 1.62, -0.012, 0.108, 0.128, 0.112, L.Hijab, T.Veil)
  f.tube([0, 1.28, -0.005], [0, 1.56, -0.01], 0.2, 0.098, L.Hijab, T.Veil, 0.78, 10)
  for (const s of [1, -1]) {
    const leg = s > 0 ? L.LegL : L.LegR, arm = s > 0 ? L.ArmL : L.ArmR
    f.tube([s * 0.085, 0.92, 0], [s * 0.085, 0.5, 0], 0.092, 0.064, leg, T.Bottom)
    f.tube([s * 0.085, 0.5, 0], [s * 0.085, 0.09, -0.01], 0.064, 0.046, leg, T.Bottom)
    f.add(new THREE.BoxGeometry(0.085, 0.075, 0.25), leg, T.Dark, new THREE.Matrix4().makeTranslation(s * 0.085, 0.04, 0.045))
    f.tube([s * 0.195, 1.38, 0], [s * 0.215, 1.12, 0], 0.052, 0.043, arm, T.Top)
    f.tube([s * 0.215, 1.12, 0], [s * 0.215, 0.88, 0.03], 0.04, 0.031, arm, T.Skin)
    f.ball(s * 0.215, 0.85, 0.035, 0.035, 0.048, 0.03, arm, T.Skin, 6, 5)
  }
  f.tube([0, 0.2, 0], [0, 0.98, 0], 0.235, 0.155, L.Skirt, T.Bottom, 0.8, 12)
  f.add(new THREE.BoxGeometry(0.27, 0.38, 0.15), L.Bag, T.Extra, new THREE.Matrix4().makeTranslation(0, 1.2, -0.2))
  f.add(new THREE.ConeGeometry(0.58, 0.24, 9, 1, true), L.Umbrella, T.Extra, new THREE.Matrix4().makeTranslation(0.12, 2.06, 0.12))
  f.tube([0.12, 1.2, 0.2], [0.12, 2.16, 0.12], 0.011, 0.011, L.Umbrella, T.Dark, 1, 5)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(f.pos, 3))
  g.setAttribute('aLimb', new THREE.Float32BufferAttribute(f.limb, 1))
  g.setAttribute('aTone', new THREE.Float32BufferAttribute(f.tone, 1))
  g.computeVertexNormals()
  roundNormals(g, 0.35)
  return g
}

const WALK = {
  // aWalk: step phase, stride 0..1, seed, extras (1 hijab, 2 bag, 4 umbrella, 8 skirt)
  vertexHead: `attribute float aLimb, aTone; attribute vec4 aWalk; varying float vTone; varying float vSeed; varying vec3 vBody;
    vec3 swing(vec3 p, vec3 o, float a){ p -= o; float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c) + o; }`,
  vertex: `{ vTone = aTone; vSeed = aWalk.z; vBody = vec3(position.xy, aLimb > 4.5 && aLimb < 5.5 ? position.z : -1.); float ph = aWalk.x, st = aWalk.y; int ex = int(aWalk.w + .5); float limb = floor(aLimb + .5);
    bool veil = (ex & 1) > 0, bag = (ex & 2) > 0, umb = (ex & 4) > 0, skirt = (ex & 8) > 0;
    float side = (limb == 1. || limb == 4.) ? 1. : -1.; float a = sin(ph) * side;
    if(limb == 1. || limb == 2.){ float k = max(0., sin(ph * 1. + (side > 0. ? 1.15 : 4.29))) * .85 * st;
      if(transformed.y < .5) transformed = swing(transformed, vec3(0., .5, 0.), -k * smoothstep(.5, .44, transformed.y));
      transformed = swing(transformed, vec3(0., .92, 0.), a * .46 * st * -1.); if(skirt && transformed.y > .3) transformed.xz *= .55; }
    if(limb == 3. || limb == 4.){ if(umb && limb == 3.){ if(transformed.y < 1.12) transformed = swing(transformed, vec3(0., 1.12, 0.), -1.5); transformed = swing(transformed, vec3(0., 1.38, 0.), -.75); }
      else { if(transformed.y < 1.12) transformed = swing(transformed, vec3(0., 1.12, 0.), -.32 - .2 * st); transformed = swing(transformed, vec3(0., 1.38, 0.), a * .42 * st * -1. + .04); } }
    bool hide = (limb == 6. && !veil) || (limb == 7. && veil) || (limb == 8. && !bag) || (limb == 9. && !umb) || (limb == 10. && !skirt);
    if(hide) transformed = vec3(0., 1., 0.);
    transformed.y += (abs(sin(ph)) - .6) * .035 * st; transformed.x += sin(ph) * .018 * st; }`,
}

export interface Walk {
  /** route in metres; people wrap around at the end */
  path: THREE.Vector3[]
  count: number
  /** metres per second, 0 for people who stand and wait */
  speed: number
  /** half width of the strip they use */
  spread: number
  /** walk both ways */
  both?: boolean
  umbrella?: number
}

interface Person { walk: number; s: number; side: number; pace: number; seed: number; back: boolean; face: number }

/** A crowd on fixed routes, computed directly from the time so any frame can be redrawn. */
export class People {
  readonly mesh: THREE.InstancedMesh
  private people: Person[] = []
  private runs: number[][]
  private walk: THREE.InstancedBufferAttribute

  constructor(private routes: Walk[], seed = 17) {
    const rnd = random(seed)
    this.runs = routes.map((r) => r.path.reduce<number[]>((a, p, i) => [...a, i ? a[i - 1] + p.distanceTo(r.path[i - 1]) : 0], []))
    routes.forEach((r, walk) => {
      const length = this.runs[walk][this.runs[walk].length - 1]
      for (let i = 0; i < r.count; i++) this.people.push({ walk, s: rnd() * length, side: (rnd() * 2 - 1) * r.spread, pace: 0.82 + rnd() * 0.36, seed: rnd(), back: !!r.both && rnd() < 0.5, face: rnd() * Math.PI * 2 })
    })
    const geometry = figure()
    this.walk = new THREE.InstancedBufferAttribute(new Float32Array(this.people.length * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aWalk', this.walk)
    this.mesh = new THREE.InstancedMesh(geometry, extend(new THREE.MeshStandardMaterial({ roughness: 0.86, side: THREE.DoubleSide, envMapIntensity: 0.5 }), {
      ...WALK,
      head: 'varying float vTone; varying float vSeed; varying vec3 vBody; vec3 hue(float h, float s, float v){ vec3 p = abs(fract(vec3(h) + vec3(1., .6667, .3333)) * 6. - 3.); return v * mix(vec3(1.), clamp(p - 1., 0., 1.), s); }',
      color: `float t = floor(vTone + .5); float a = fract(vSeed * 13.7), b = fract(vSeed * 29.3), c = fract(vSeed * 47.9);
        vec3 top = diffuseColor.rgb;
        diffuseColor.rgb = t < .5 ? top : t < 1.5 ? (a < .5 ? vec3(.022,.03,.055) : a < .75 ? vec3(.02) : vec3(.13,.10,.07)) : t < 2.5 ? mix(vec3(.44,.26,.16), vec3(.24,.125,.07), b)
          : t < 3.5 ? vec3(.012,.010,.009) : t < 4.5 ? hue(c, .12 + .45 * a, .12 + .55 * b) : t < 5.5 ? vec3(.03) : hue(b, .62 + .3 * c, .30 + .3 * a);
        // A hint of eyes, brows and mouth, enough to read as a face from a few metres.
        if(vBody.z > .05){ vec2 e = vec2(abs(vBody.x) - .033, vBody.y - 1.628); float face = smoothstep(.013, .008, length(e * vec2(.75, 1.35))) + .8 * smoothstep(.006, .003, abs(e.y - .021 + e.x * .15)) * step(abs(e.x), .017) + .5 * smoothstep(.006, .003, abs(vBody.y - 1.562)) * step(abs(vBody.x), .022); diffuseColor.rgb *= 1. - .82 * clamp(face, 0., 1.); }`,
    }), this.people.length)
    this.mesh.customDepthMaterial = depthTwin(WALK)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    const c = new THREE.Color()
    this.people.forEach((p, i) => {
      const tone = ['#d8d6cf', '#1a1c20', '#7a1f1d', '#1f3d6b', '#c98a2b', '#3f6f52', '#8d8f92', '#5a3558', '#b9cdd8', '#d9b9b0', '#2c2f33'][Math.floor(p.seed * 9973) % 11]
      this.mesh.setColorAt(i, c.set(tone))
      const u = routes[p.walk].umbrella ?? 0, veil = p.seed * 71 % 1 < 0.36
      this.walk.setZ(i, p.seed)
      this.walk.setW(i, (veil ? 1 : 0) + (p.seed * 37 % 1 < 0.3 ? 2 : 0) + (p.seed * 53 % 1 < u ? 4 : 0) + (veil && p.seed * 19 % 1 < 0.45 ? 8 : 0))
    })
  }

  update(time: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(), at = new THREE.Vector3()
    this.people.forEach((p, i) => {
      const r = this.routes[p.walk], run = this.runs[p.walk], length = run[run.length - 1], v = r.speed * p.pace, dir = p.back ? -1 : 1
      const s = ((p.s + time * v * dir) % length + length) % length
      let k = 1
      while (k < run.length - 1 && run[k] < s) k++
      const a = r.path[k - 1], b = r.path[k], t = (s - run[k - 1]) / (run[k] - run[k - 1] || 1), dx = (b.x - a.x), dz = (b.z - a.z), n = Math.hypot(dx, dz) || 1
      // People drift a little instead of walking on rails, and shrink away at the ends of a route.
      const off = p.side + Math.sin(time * 0.4 + p.seed * 40) * 0.12 * Math.min(1, r.speed)
      const ends = r.speed ? Math.min(1, s / 0.7, (length - s) / 0.7) : 1, tall = (0.93 + p.seed * 0.13) * Math.max(ends, 0.001)
      at.set(a.x + dx * t + dz / n * off, a.y + (b.y - a.y) * t, a.z + dz * t - dx / n * off)
      const yaw = r.speed ? Math.atan2(dx * dir, dz * dir) : p.face + Math.sin(time * 0.5 + p.seed * 30) * 0.18
      this.mesh.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, yaw), size.set(tall, tall, tall)))
      // One stride covers about 1.35 m.
      this.walk.setX(i, r.speed ? (p.s + time * v) / 1.35 * Math.PI * 2 : p.seed * 6)
      this.walk.setY(i, r.speed ? Math.min(1, v / 1.15) : 0.03)
    })
    this.mesh.instanceMatrix.needsUpdate = true
    this.walk.needsUpdate = true
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.dispose() }
}
