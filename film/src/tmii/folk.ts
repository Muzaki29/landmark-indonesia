import * as THREE from 'three'
import { roundNormals } from '../engine/kit'
import { random } from '../engine/shared'
import { real, shadowTwin } from './light'

/** One visitor: feet at `pos`, `turn` 0 looks along +z. Speed 0 stands still. */
export interface Visitor { pos: THREE.Vector3; turn: number; pose: 'stand' | 'walk' | 'sit'; path?: THREE.Vector3[]; speed?: number; from?: number; /** height as a share of 1.66 m; children are about 0.7 */ tall?: number }

const PART = { body: 0, thighL: 1, shinL: 2, thighR: 3, shinR: 4, armL: 5, foreL: 6, armR: 7, foreR: 8, veil: 9, hair: 10, skirt: 11, bag: 12, long: 13 } as const
const TONE = { top: 0, bottom: 1, skin: 2, hair: 3, veil: 4, shoe: 5, bag: 6 } as const

/** A person of 1.66 m built from tapered, slightly flattened limbs. Faces stay plain on purpose. */
function figure(fine: boolean) {
  const parts: { g: THREE.BufferGeometry; part: number; tone: number }[] = [], n = fine ? 12 : 6
  const loft = (part: number, tone: number, rings: [x: number, y: number, z: number, rx: number, rz: number][]) => {
    const pos: number[] = [], index: number[] = []
    rings.forEach(([x, y, z, rx, rz]) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pos.push(x + Math.cos(a) * rx, y, z + Math.sin(a) * rz) } })
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; index.push(a, a + n, b, b, a + n, b + n) }
    for (const [r, flip] of [[0, false], [rings.length - 1, true]] as const) for (let i = 1; i < n - 1; i++) index.push(r * n, r * n + (flip ? i + 1 : i), r * n + (flip ? i : i + 1))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(index)
    parts.push({ g: g.toNonIndexed(), part, tone })
  }
  loft(PART.body, TONE.top, [[0, 0.84, 0, 0.176, 0.13], [0, 0.96, 0, 0.166, 0.122], [0, 1.09, 0.004, 0.156, 0.114], [0, 1.22, 0.008, 0.17, 0.12], [0, 1.32, 0, 0.192, 0.112], [0, 1.38, -0.006, 0.178, 0.094], [0, 1.42, -0.01, 0.112, 0.078], [0, 1.45, -0.01, 0.062, 0.058]])
  loft(PART.body, TONE.skin, [[0, 1.4, -0.006, 0.05, 0.052], [0, 1.46, 0, 0.046, 0.05], [0, 1.485, 0.018, 0.05, 0.062], [0, 1.52, 0.016, 0.066, 0.082], [0, 1.57, 0.008, 0.073, 0.092], [0, 1.62, 0, 0.07, 0.09], [0, 1.655, -0.006, 0.05, 0.066], [0, 1.67, -0.008, 0.018, 0.026]])
  loft(PART.hair, TONE.hair, [[0, 1.5, -0.036, 0.056, 0.052], [0, 1.56, -0.026, 0.083, 0.084], [0, 1.618, -0.01, 0.085, 0.101], [0, 1.668, -0.008, 0.068, 0.088], [0, 1.7, -0.012, 0.026, 0.038]])
  loft(PART.veil, TONE.veil, [[0, 1.2, 0, 0.2, 0.14], [0, 1.32, -0.004, 0.192, 0.13], [0, 1.41, -0.006, 0.13, 0.112], [0, 1.47, -0.006, 0.086, 0.092], [0, 1.56, -0.014, 0.086, 0.094], [0, 1.635, -0.014, 0.08, 0.096], [0, 1.685, -0.014, 0.046, 0.06], [0, 1.7, -0.014, 0.014, 0.02]])
  for (const [s, thigh, shin, arm, fore] of [[1, PART.thighL, PART.shinL, PART.armL, PART.foreL], [-1, PART.thighR, PART.shinR, PART.armR, PART.foreR]]) {
    loft(thigh, TONE.bottom, [[s * 0.084, 0.47, 0, 0.068, 0.072], [s * 0.086, 0.62, 0, 0.076, 0.082], [s * 0.086, 0.78, 0, 0.086, 0.096], [s * 0.07, 0.92, 0, 0.074, 0.088]])
    loft(shin, TONE.bottom, [[s * 0.082, 0.055, -0.004, 0.058, 0.066], [s * 0.082, 0.2, -0.008, 0.056, 0.063], [s * 0.084, 0.36, -0.006, 0.062, 0.068], [s * 0.084, 0.5, 0, 0.068, 0.072]])
    loft(shin, TONE.shoe, [[s * 0.082, 0, 0.05, 0.043, 0.125], [s * 0.082, 0.045, 0.045, 0.043, 0.118], [s * 0.082, 0.085, 0.005, 0.034, 0.055]])
    loft(arm, TONE.top, [[s * 0.236, 1.05, 0, 0.053, 0.056], [s * 0.224, 1.2, 0, 0.053, 0.06], [s * 0.196, 1.33, -0.004, 0.056, 0.066], [s * 0.158, 1.395, -0.006, 0.046, 0.056]])
    loft(fore, TONE.skin, [[s * 0.236, 0.78, 0.01, 0.018, 0.028], [s * 0.236, 0.84, 0.01, 0.024, 0.036], [s * 0.234, 0.89, 0.004, 0.021, 0.024], [s * 0.23, 1, 0, 0.03, 0.032], [s * 0.228, 1.1, 0, 0.034, 0.035]])
  }
  loft(PART.skirt, TONE.bottom, [[0, 0.13, 0, 0.235, 0.215], [0, 0.45, 0, 0.198, 0.168], [0, 0.75, 0, 0.172, 0.132], [0, 0.96, 0, 0.156, 0.112]])
  loft(PART.long, TONE.top, [[0, 0.66, 0, 0.188, 0.146], [0, 0.82, 0, 0.176, 0.13], [0, 0.98, 0, 0.158, 0.114]])
  loft(PART.bag, TONE.bag, [[0, 1.02, -0.19, 0.125, 0.065], [0, 1.18, -0.2, 0.14, 0.08], [0, 1.36, -0.17, 0.115, 0.055]])
  const pos: number[] = [], part: number[] = []
  for (const p of parts) { pos.push(...Array.from(p.g.attributes.position.array)); for (let i = 0; i < p.g.attributes.position.count; i++) part.push(p.part, p.tone) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2))
  g.computeVertexNormals()
  roundNormals(g, 0.2)
  return g
}

const MOVE = {
  // aWho: step phase, stride 0..1, seed, sitting 0..1
  vertexHead: `attribute vec2 aPart; attribute vec4 aWho; varying float vTone; varying float vSeed; varying vec3 vBody;
    vec3 swingAt(vec3 p, float y, float z, float a){ p.y -= y; p.z -= z; float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s + y, p.y * s + p.z * c + z); }
    void pose(inout vec3 p, inout vec3 n){
      float part = floor(aPart.x + .5), ph = aWho.x, st = aWho.y, seed = aWho.z, sit = aWho.w; bool veil = fract(seed * 71.) < .42, skirt = veil && fract(seed * 19.) < .5 && sit < .5, bag = fract(seed * 37.) < .28, tunic = fract(seed * 43.) < .4;
      // A long skirt shortens the step; the hem of a tunic swings out with the legs below it.
      if(skirt) st *= .5;
      if(part == 13.) p.z *= 1. + .42 * st * smoothstep(.92, .66, p.y);
      float side = (part < 2.5 || part == 5. || part == 6.) ? 1. : -1.; float leg = sin(ph + (side > 0. ? 0. : 3.14159)), lift = max(0., sin(ph + (side > 0. ? 1.2 : 4.34)));
      if(part >= 1. && part <= 4.){
        float hip = mix(-leg * .44 * st, -1.5, sit), knee = mix(lift * .95 * st + .05, 1.5, sit);
        if(part == 2. || part == 4.) { p = swingAt(p, .48, 0., knee); n = swingAt(n, 0., 0., knee); }
        p = swingAt(p, .9, 0., hip); n = swingAt(n, 0., 0., hip); if(skirt) p.xz *= .72;
      }
      if(part >= 5. && part <= 8.){
        float arm = mix(leg * .42 * st - .03, -.62, sit), el = mix(-.22 - .35 * st, -.9, sit); if(fract(seed * 91.) < .22 && side > 0. && sit < .5){ arm = -.55; el = -1.9; }
        if(part == 6. || part == 8.) { p = swingAt(p, 1.09, 0., el); n = swingAt(n, 0., 0., el); }
        p = swingAt(p, 1.36, 0., arm); n = swingAt(n, 0., 0., arm);
      }
      if((part == 9. && !veil) || (part == 10. && veil) || (part == 11. && !skirt) || (part == 12. && !bag) || (part == 13. && !(tunic || veil) )) p = vec3(0., 1., 0.);
      if(part == 13. && sit > .5) p.y = max(p.y, .86);
      p.y += (abs(sin(ph)) - .6) * .03 * st - sit * .47; p.x += sin(ph) * .015 * st;
    }`,
  vertex: 'vBody = position; vTone = aPart.y; vSeed = aWho.z; { vec3 n0 = vec3(0.); pose(transformed, n0); }',
}

/** Visitors of the park. Positions follow directly from the time, so any frame can be drawn again. */
export class Folk {
  readonly mesh: THREE.InstancedMesh
  private who: THREE.InstancedBufferAttribute
  private runs: (number[] | null)[]
  private tall: number[]

  constructor(private list: Visitor[], fine = true, seed = 5) {
    const rnd = random(seed), g = figure(fine)
    this.who = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aWho', this.who)
    const material = real(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), {
      ...MOVE,
      normal: '{ vec3 p0 = position; pose(p0, objectNormal); objectNormal = normalize(objectNormal); }',
      head: `varying float vTone; varying float vSeed; varying vec3 vBody;
        vec3 cloth(float h){ int i = int(h * 14.);
          return i == 0 ? vec3(.5,.48,.45) : i == 1 ? vec3(.018,.019,.023) : i == 2 ? vec3(.17,.03,.03) : i == 3 ? vec3(.05,.066,.12) : i == 4 ? vec3(.3,.26,.21) : i == 5 ? vec3(.075,.088,.066) : i == 6 ? vec3(.2,.205,.21) : i == 7 ? vec3(.34,.32,.31) : i == 8 ? vec3(.3,.18,.17) : i == 9 ? vec3(.022,.026,.045) : i == 10 ? vec3(.17,.2,.25) : i == 11 ? vec3(.24,.11,.05) : i == 12 ? vec3(.045,.04,.038) : vec3(.21,.18,.17); }`,
      color: `float t = floor(vTone + .5), a = fract(vSeed * 13.7), b = fract(vSeed * 29.3), d = fract(vSeed * 47.9), fold = vnoise(vec2(vWp.x + vWp.z, vWp.y * .6) * 9.);
        diffuseColor.rgb = t < .5 ? cloth(a) : t < 1.5 ? (b < .34 ? vec3(.022,.034,.07) : b < .62 ? vec3(.02,.02,.022) : b < .8 ? vec3(.22,.17,.11) : vec3(.09,.085,.08)) : t < 2.5 ? mix(vec3(.4,.22,.13), vec3(.2,.1,.055), d)
          : t < 3.5 ? vec3(.012,.01,.009) : t < 4.5 ? cloth(d) : t < 5.5 ? (a < .72 ? vec3(.035) : vec3(.36)) : cloth(b);
        // Long sleeves go with a veil.
        if(t == 2. && vBody.y < 1.12 && vBody.y > .875 && fract(vSeed * 71.) < .42) { diffuseColor.rgb = cloth(a); t = 0.; }
        // Shade of eyes, brows, nostrils and lips; from ten metres that is all one sees of a face.
        if(t == 2. && vBody.y > 1.48 && vBody.z > .02){
          vec2 e = vec2(abs(vBody.x) - .031, vBody.y - 1.592); float low = smoothstep(1.5, 1.47, vBody.y);
          diffuseColor.rgb *= 1. - .72 * smoothstep(1., .45, length(e / vec2(.0185, .0085))) - .5 * smoothstep(1., .4, length((e - vec2(.002, .0165)) / vec2(.022, .006)));
          diffuseColor.rgb *= 1. - .3 * smoothstep(1., .3, length((vBody.xy - vec2(0., 1.556)) / vec2(.017, .007))) - .16 * smoothstep(.03, .07, abs(vBody.x)) - .25 * low;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .06, .045) * (1.2 - .6 * d), .6 * smoothstep(1., .5, length((vBody.xy - vec2(0., 1.534)) / vec2(.024, .0065)))); }
        if(t < 1.5 || t == 4.) diffuseColor.rgb *= .78 + .4 * fold;`,
      shine: '.25',
    })
    this.mesh = new THREE.InstancedMesh(g, material, list.length)
    this.mesh.customDepthMaterial = shadowTwin(MOVE)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.runs = list.map((v) => v.path ? v.path.reduce<number[]>((a, p, i) => [...a, i ? a[i - 1] + p.distanceTo(v.path?.[i - 1] ?? p) : 0], []) : null)
    this.tall = list.map((v, i) => { this.who.setZ(i, rnd()); const usual = (0.9 + rnd() * 0.17) * (rnd() < 0.1 ? 0.7 : 1); return v.tall ?? usual })
  }

  update(time: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3()
    this.list.forEach((v, i) => {
      const run = this.runs[i], speed = v.speed ?? 0, h = this.tall[i]
      let turn = v.turn
      at.copy(v.pos)
      if (run && v.path) {
        const length = run[run.length - 1], s = ((((v.from ?? 0) + speed * time) % length) + length) % length
        let k = 0
        while (k < run.length - 2 && run[k + 1] < s) k++
        const a = v.path[k], b = v.path[k + 1], u = (s - run[k]) / (run[k + 1] - run[k] || 1), dir = Math.sign(speed) || 1
        at.lerpVectors(a, b, u)
        turn = Math.atan2((b.x - a.x) * dir, (b.z - a.z) * dir)
        this.who.setX(i, s * 4.3 / h + i)
      }
      this.who.setY(i, v.pose === 'walk' ? 1 : 0)
      this.who.setW(i, v.pose === 'sit' ? 1 : 0)
      this.mesh.setMatrixAt(i, m.compose(at, q.setFromAxisAngle(up, turn), size.setScalar(h)))
    })
    this.who.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true
  }
}
