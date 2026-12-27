import * as THREE from 'three'
import { clamp, random } from '../engine/shared'
import { FORMS, growPalm, growTree, growTuft, type Grown } from './grow'
import type { Land } from './land'
import { drawLeaves } from './leaves'
import { real, shadowTwin } from './light'
import type { Surfaces } from './surfaces'

/** Wind: whole trees lean slowly, twigs shiver. Leaves and shadows use the same motion. */
const WIND = /* glsl */ `
#ifdef USE_INSTANCING
{ vec2 o = instanceMatrix[3].xz; float g = sin(uTime * .9 + o.x * .061 + o.y * .043) * .6 + sin(uTime * 1.9 + o.x * .17) * .4, h = max(position.y, 0.) * .05;
  transformed.xz += vec2(.16, .09) * g * h * h;
  transformed += vec3(.7, 1., .5) * sin(uTime * vec3(4.3, 5.1, 3.7) + position.yzx * 1.7 + o.x) * .012 * uShiver; }
#endif
`

/** Something planted by hand: type as in the map, 7 for bushes, 8 for tussocks of grass, 9 for creepers, 10 for a clipped fig tree, 11 for ground cover, 12 for a pale hedge, 13 for a clipped green hedge and 14 for a shrub with red leaves. */
export interface Extra { type: number; x: number; north: number; base: number; height: number }
interface Plant { x: number; y: number; z: number; scale: THREE.Vector3; turn: number; reach: number; middle: number; kind: number }
interface Layer { leaves: THREE.InstancedMesh; wood: THREE.InstancedMesh | null; shade: THREE.InstancedMesh; shadeWood: THREE.InstancedMesh | null; count: number; shadeCount: number }

const LODS = 5

/** How leaves take the light, fitted to the trees along both shores in the reference photo. */
export const LEAF = {
  uLeafGain: { value: new THREE.Color(1.3, 1.268, 1.055) },
  /** skylight between the leaves, light through a leaf, share of a leaf's own direction, contrast of the leaf picture */
  uLeafLook: { value: new THREE.Vector4(1, 2, 0.1, 0.456) },
  /** 0 for the low sun of that photo, 1 for a high one, under which photographs of the park show greener leaves that differ less */
  uLeafDay: { value: 0 },
}

/**
 * Every tree of the park. For each sub-frame a tree picks the model that suits
 * its size in the picture; close to a switch it alternates between the two, so
 * the averaged film never shows a tree popping from one model to the next.
 */
export class Forest {
  readonly group = new THREE.Group()
  readonly plants: Plant[] = []
  readonly sheet = drawLeaves()
  private layers: Layer[][] = []
  private matrices: Float32Array
  private planes = Array.from({ length: 4 }, () => new THREE.Plane())

  constructor(land: Land, s: Surfaces, keepOut: (x: number, y: number, low: boolean) => boolean, extra: Extra[] = []) {
    const sheet = this.sheet, rnd = random(2026), span = (a: number, b: number) => a + (b - a) * rnd()
    const kinds: Grown[][] = [
      growTree(FORMS.rain, 11), growTree(FORMS.umbrella, 12),
      growTree(FORMS.round, 21), growTree(FORMS.round, 22), growTree(FORMS.round, 23),
      growTree(FORMS.tall, 31), growTree(FORMS.tall, 32),
      growPalm(false, 41), growPalm(false, 42), growPalm(true, 43),
      growTree(FORMS.column, 51), growTree(FORMS.small, 61), growTree(FORMS.small, 62), growTree(FORMS.bush, 71), growTree(FORMS.bush, 72), growTuft(81), growTuft(82), growTree(FORMS.creeper, 91), growTree(FORMS.creeper, 92),
      growTree(FORMS.fig, 101), growTree(FORMS.mat, 111), growTree(FORMS.mat, 112), growTree(FORMS.mat, 113), growTree(FORMS.pale, 121), growTree(FORMS.pale, 122),
      growTree(FORMS.hedge, 131), growTree(FORMS.hedge, 132), growTree(FORMS.blossom, 141), growTree(FORMS.blossom, 142),
      growPalm(false, 151, true), growPalm(false, 152, true),
    ]
    const size = [FORMS.rain, FORMS.umbrella, FORMS.round, FORMS.round, FORMS.round, FORMS.tall, FORMS.tall, { height: 13, radius: 4.4 }, { height: 13, radius: 4.4 }, { height: 11.5, radius: 3.4 }, FORMS.column, FORMS.small, FORMS.small, FORMS.bush, FORMS.bush, { height: 1, radius: 0.7 }, { height: 1, radius: 0.7 }, FORMS.creeper, FORMS.creeper, FORMS.fig, FORMS.mat, FORMS.mat, FORMS.mat, FORMS.pale, FORMS.pale, FORMS.hedge, FORMS.hedge, FORMS.blossom, FORMS.blossom, { height: 19.4, radius: 2.9 }, { height: 19.4, radius: 2.9 }]
    const pick: Record<number, number[]> = { 0: [0, 1], 1: [2, 3, 4], 2: [5, 6], 3: [7, 8], 4: [9], 5: [10], 6: [11, 12], 7: [13, 14], 8: [15, 16], 9: [17, 18], 10: [19], 11: [20, 21, 22], 12: [23, 24], 13: [25, 26], 14: [27, 28], 15: [29, 30] }

    const plant = (x: number, y: number, type: number, height: number, base?: number) => {
      const ground = base ?? land.height(x, y)
      if (base === undefined && (ground < 0.6 || keepOut(x, y, type === 7))) return
      const list = pick[type], kind = list[Math.floor(rnd() * list.length)], f = size[kind], up = height / f.height
      // Taller trees of one kind are also wider, though not by as much.
      const wide = up ** 0.7 * span(0.9, 1.12)
      this.plants.push({ x, y: ground - (type > 7 ? 0 : 0.12), z: -y, scale: new THREE.Vector3(wide * span(0.94, 1.06), up, wide * span(0.94, 1.06)), turn: rnd() * Math.PI * 2, reach: Math.max(f.radius * wide * 1.15, height * 0.55), middle: height * 0.5, kind })
    }
    const t = land.park.trees
    for (let i = 0; i < t.length; i += 4) {
      plant(t[i], t[i + 1], t[i + 2], t[i + 3])
      // Low growth stands around the feet of most trees.
      const n = t[i + 2] === 6 ? 1 : rnd() < 0.75 ? 2 : 1
      for (let j = 0; j < n; j++) { const a = rnd() * Math.PI * 2, r = span(1, 4.5); plant(t[i] + Math.cos(a) * r, t[i + 1] + Math.sin(a) * r, 7, span(0.9, 2.6)) }
    }

    for (const e of extra) plant(e.x, e.north, e.type, e.height, e.base)

    const shiver = { value: 1 }, head = 'uniform float uShiver; varying vec2 vLf; varying float vTint;', leafy = real(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }), {
      vertexHead: `${head} varying float vCool; float th(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`,
      vertex: `vLf = uv; vTint = vCool = 0.;\n#ifdef USE_INSTANCING\n vTint = th(instanceMatrix[3].xz * 7.13);\n // The north-east shore is planted with darker kinds.\n vCool = smoothstep(-60., -130., instanceMatrix[3].z) * smoothstep(300., 380., instanceMatrix[3].x); vTint *= mix(1., .45, vCool);\n#endif\n${WIND}`,
      head: 'varying vec2 vLf; varying float vTint, vCool; uniform sampler2D tLeaf, tFace; uniform vec3 uLeafMean, uLeafGain; uniform vec4 uLeafLook; uniform float uLeafDay;',
      color: `
        vec4 lf = texture2D(tLeaf, vLf);
        if(lf.a < mix(.1, .9, fract(sieve() + vColor.a))) discard;
        // Neighbouring trees differ: dark blue-green, plain green, olive, yellow-green and a few that turn brown.
        float who = fract(vTint * 7.7); vec3 tint = vTint < .3 ? vec3(.74, .85, 1.02) : vTint < .6 ? vec3(.94, 1., .94) : vTint < .86 ? vec3(1.24, 1.03, .84) : vTint < .96 ? vec3(1.22, 1.22, .86) : vec3(1.7, 1.05, .9); tint = mix(tint, vec3(.98, 1.02, .9), .8 * step(1., vColor.a)); tint *= mix(vec3(1.22), vec3(.9, 1.17, 1.4), vCool);
        diffuseColor.rgb *= pow(clamp(lf.rgb / uLeafMean, .2, 3.), vec3(uLeafLook.w)) * mix(tint, vec3(1.), .4 * uLeafDay) * uLeafGain * mix(vec3(1.), vec3(.79, 1., 1.12), uLeafDay) * (.84 + .3 * who);`,
      bump: `{
        vec3 px = dFdx(vWp), py = dFdy(vWp); vec2 ux = dFdx(vLf), uy = dFdy(vLf); float det = ux.x * uy.y - ux.y * uy.x;
        vec3 T = normalize((px * uy.y - py * ux.y) * sign(det) + 1e-9), B = normalize((py * ux.x - px * uy.x) * sign(det) + 1e-9), G = normalize(cross(px, py));
        if(dot(G, cameraPosition - vWp) < 0.) G = -G;
        vec3 f = texture2D(tFace, vLf).xyz * 2. - 1.; vec3 one = normalize(T * f.x + B * f.y + G * max(f.z, .2));
        normal = normalize((viewMatrix * vec4(normalize(wn + one * uLeafLook.z), 0.)).xyz); }`,
      through: 'uLeafLook.y * vec3(1.05, 1.3, .42)',
      sky: 'uLeafLook.x',
      shine: '.22',
      uniforms: { ...LEAF, tLeaf: { value: sheet.map }, tFace: { value: sheet.normal }, uLeafMean: { value: sheet.mean }, uShiver: shiver },
    })
    const bark = s.material('bark', { bump: 1.4, macro: 0.4, shine: 0.25 }), rings = s.material('palmbark', { bump: 1.2, macro: 0.4, shine: 0.25 })
    const shade = shadowTwin({ vertexHead: 'uniform float uShiver;', vertex: WIND, uniforms: { uShiver: shiver }, map: sheet.map, cut: 0.4 }), shadeWood = new THREE.MeshDepthMaterial(), blank = new THREE.MeshBasicMaterial()

    const total = kinds.map((_, k) => this.plants.filter((p) => p.kind === k).length)
    const instanced = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
      const mesh = new THREE.InstancedMesh(g, m, Math.max(1, n))
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      this.group.add(mesh)
      return mesh
    }
    /** Seen only by the shadow camera. */
    const caster = (g: THREE.BufferGeometry, m: THREE.Material, n: number, layer: () => number) => {
      const mesh = instanced(g, blank, n)
      mesh.customDepthMaterial = m
      mesh.castShadow = true
      mesh.receiveShadow = false
      mesh.onBeforeShadow = () => { mesh.count = layer() }
      mesh.onAfterShadow = () => { mesh.count = 0 }
      return mesh
    }
    kinds.forEach((g, k) => {
      const palm = (k >= 7 && k <= 9) || k > 28
      this.layers.push(g.map((one, lod) => {
        const dark = g[Math.min(LODS - 1, lod + 1)], layer = { count: 0, shadeCount: 0 } as Layer
        layer.leaves = instanced(one.leaves, leafy, total[k])
        layer.wood = one.wood ? instanced(one.wood, palm ? rings : bark, total[k]) : null
        layer.shade = caster(dark.leaves, shade, total[k], () => layer.shadeCount)
        layer.shadeWood = dark.wood ? caster(dark.wood, shadeWood, total[k], () => layer.shadeCount) : null
        // The four meshes of a layer share their two lists of positions.
        if (layer.wood) layer.wood.instanceMatrix = layer.leaves.instanceMatrix
        if (layer.shadeWood) layer.shadeWood.instanceMatrix = layer.shade.instanceMatrix
        return layer
      }))
    })
    this.matrices = new Float32Array(this.plants.length * 16)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
    this.plants.forEach((p, i) => m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.turn), p.scale).toArray(this.matrices, i * 16))
  }

  /** Choose models and hide what no view can see. `detail` above 1 asks for finer trees. */
  update(camera: THREE.PerspectiveCamera, sub: number, height: number, shadowFar: number, detail = 1) {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), pixels = height / (2 * tan) * detail, eye = camera.position, jitter = ((sub * 0.7548777 + 0.31) % 1 - 0.5) * 0.34
    camera.updateMatrixWorld(true)
    // Side planes only: water mirrors what stands above and below the picture.
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), ahead = camera.getWorldDirection(new THREE.Vector3()), flat = new THREE.Vector3(ahead.x, 0, ahead.z), wide = Math.atan(tan * camera.aspect * 1.2)
    const steep = flat.length() < 0.5
    flat.normalize()
    const [near, left, rightSide] = this.planes
    near.setFromNormalAndCoplanarPoint(flat, eye)
    left.setFromNormalAndCoplanarPoint(flat.clone().multiplyScalar(Math.sin(wide)).addScaledVector(right, Math.cos(wide)), eye)
    rightSide.setFromNormalAndCoplanarPoint(flat.clone().multiplyScalar(Math.sin(wide)).addScaledVector(right, -Math.cos(wide)), eye)
    for (const k of this.layers) for (const l of k) { l.count = 0; l.shadeCount = 0 }
    const c = new THREE.Vector3(), low = eye.y * tan * 2.2
    this.plants.forEach((p, i) => {
      c.set(p.x, p.y + p.middle, p.z)
      const d = Math.max(1, c.distanceTo(eye)), f = Math.log2(20 / (pixels / d)) / 1.15, lod = clamp(Math.floor(f + 0.5 + jitter), 0, LODS - 1), from = i * 16
      const inside = (room: number) => steep ? Math.hypot(p.x - eye.x, p.z - eye.z) < low + room : near.distanceToPoint(c) > -room && left.distanceToPoint(c) > -room && rightSide.distanceToPoint(c) > -room
      if (inside(p.reach)) {
        const l = this.layers[p.kind][lod], a = l.leaves.instanceMatrix.array as Float32Array, to = l.count++ * 16
        for (let j = 0; j < 16; j++) a[to + j] = this.matrices[from + j]
      }
      if (d < shadowFar * 1.15 && inside(p.reach + 70)) {
        const l = this.layers[p.kind][lod], a = l.shade.instanceMatrix.array as Float32Array, to = l.shadeCount++ * 16
        for (let j = 0; j < 16; j++) a[to + j] = this.matrices[from + j]
      }
    })
    for (const k of this.layers) for (const l of k) {
      l.leaves.count = l.count
      if (l.wood) l.wood.count = l.count
      for (const [m, n] of [[l.leaves, l.count], [l.shade, l.shadeCount]] as const) {
        m.instanceMatrix.clearUpdateRanges()
        if (n) { m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true }
      }
    }
  }
}
