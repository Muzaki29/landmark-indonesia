import * as THREE from 'three'
import { extend } from '../../film/src/engine/shared'
import { BOWL, onBowl, type Seat } from './bowl'
import { Fans, farCrowd, type Everyone } from './crowd'
import { ROOM, STAGE_LIGHT } from './glow'

const UP = new THREE.Vector3(0, 1, 0), v3 = (p: [number, number, number]) => new THREE.Vector3(...p)

/** Height of the underside of the roof, as in stadium.ts. */
const LID: [number, number][] = [[0.54, 34.6], [0.7, 33], [0.86, 30], [0.995, 26.2]]
const lid = (k: number) => { const i = Math.max(1, LID.findIndex(([x]) => x >= k)), [a, ya] = LID[i - 1], [b, yb] = LID[i]; return ya + (yb - ya) * (k - a) / (b - a) }

/** Steel under the roof: trusses that run outwards, rings that tie them together, and floodlights along the edge. */
function roofFrame() {
  const bars: [THREE.Vector3, THREE.Vector3, number][] = [], n = 72, ks = [0.546, 0.61, 0.675, 0.74, 0.805, 0.87, 0.935, 0.985]
  const top = (k: number, a: number) => v3(onBowl(k, a, lid(k) - 0.25)), low = (k: number, a: number) => v3(onBowl(k, a, lid(k) - 2.5 + 1.2 * (k - 0.546) / 0.44))
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI * 2
    for (let j = 1; j < ks.length; j++) {
      const k0 = ks[j - 1], k1 = ks[j], m = (k0 + k1) / 2
      bars.push([low(k0, a), low(k1, a), 0.13], [top(k0, a), top(k1, a), 0.11], [top(k0, a), low(m, a), 0.07], [low(m, a), top(k1, a), 0.07])
    }
    bars.push([top(ks[0], a), low(ks[0], a), 0.1])
  }
  for (const [k, r] of [[0.546, 0.17], [0.61, 0.07], [0.675, 0.09], [0.74, 0.07], [0.805, 0.09], [0.87, 0.07], [0.935, 0.09]]) for (let i = 0; i < 144; i++) {
    const a = i / 144 * Math.PI * 2, b = (i + 1) / 144 * Math.PI * 2
    bars.push([top(k, a), top(k, b), r])
    if (k < 0.6) bars.push([low(k, a), low(k, b), 0.13])
  }
  const steel = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 4, 1, true), extend(new THREE.MeshStandardMaterial({ color: 0x8b8e93, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }), {
    uniforms: ROOM, head: STAGE_LIGHT, glow: 'totalEmissiveRadiance += diffuseColor.rgb * stageLight(vWp, wn);', final: 'gl_FragColor.rgb = smoke(gl_FragColor.rgb, vWp);',
  }), bars.length)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), size = new THREE.Vector3()
  bars.forEach(([a, b, r], i) => { const d = b.clone().sub(a), l = d.length(); steel.setMatrixAt(i, m.compose(a.clone().add(b).multiplyScalar(0.5), q.setFromUnitVectors(UP, d.normalize()), size.set(r, l, r))) })
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.5, 0.14), extend(new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.5 }), {
    uniforms: ROOM, head: `varying float vFace; ${STAGE_LIGHT}`, vertexHead: 'varying float vFace;', vertex: 'vFace = normal.z;', glow: 'totalEmissiveRadiance += vec3(1., .97, .92) * step(.5, vFace) * uHouse * 9.;',
  }), 192)
  for (let i = 0; i < 192; i++) {
    const a = (i + 0.5) / 192 * Math.PI * 2, p = v3(onBowl(0.552, a, 33.1)), aim = new THREE.Vector3(BOWL.x + Math.cos(a) * 20, 0, BOWL.z + Math.sin(a) * 30).sub(p).normalize()
    lamps.setMatrixAt(i, m.compose(p, q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), aim), size.set(1, 1, 1)))
  }
  const group = new THREE.Group()
  for (const o of [steel, lamps]) { o.frustumCulled = false; group.add(o) }
  steel.castShadow = steel.receiveShadow = true
  return group
}

/** What is only worth drawing for someone who sits in the stadium. */
export class Inside {
  readonly group = new THREE.Group()
  private fans: Fans
  constructor(all: Everyone, share: number, close: number) {
    this.fans = new Fans(all, close)
    this.group.add(farCrowd(all, share), this.fans.mesh, this.fans.chairs, roofFrame())
    this.group.name = 'dalam'
    this.group.visible = false
  }
  sit(s: Seat) {
    ROOM.uEye.value.set(s.x, s.y, s.z)
    ROOM.uNear.value = this.fans.gather(ROOM.uEye.value)
  }
}
