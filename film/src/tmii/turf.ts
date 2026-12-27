import * as THREE from 'three'
import { random } from '../engine/shared'
import { Cards } from './grow'
import { LAWN, LAWN_TONES } from './land'
import type { LeafSheet } from './leaves'
import { real } from './light'

/** One bunch of blades: foot position, height in metres, and 1 where long green grass grows. */
export interface Blade { x: number; y: number; north: number; tall: number; lush: number }

/** Three crossed pictures of blades, 1 m high and 1 m wide. */
function bunch(seed: number) {
  const rnd = random(seed), cards = new Cards(), up = new THREE.Vector3(0, 1, 0), white = new THREE.Color(1, 1, 1)
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI + rnd() * 0.6, side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), lean = new THREE.Vector3((rnd() - 0.5) * 0.7, 1, (rnd() - 0.5) * 0.7).normalize()
    cards.add('tuft', new THREE.Vector3((rnd() - 0.5) * 0.5, -0.12, (rnd() - 0.5) * 0.5), lean, side, 1.1, 1.12, up, white, rnd() < 0.5)
  }
  return cards.build()
}

/**
 * Standing grass. A lawn seen at a low angle shows the sides and tips of its
 * blades, not its floor, so bunches of blades take over the colour that the
 * ground has at their foot and add height, gaps and a ragged outline.
 */
export function buildTurf(list: Blade[], sheet: LeafSheet) {
  const group = new THREE.Group(), rnd = random(90), shapes = [bunch(1), bunch(2), bunch(3), bunch(4)]
  const material = real(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, side: THREE.DoubleSide }), {
    vertexHead: 'varying vec2 vLf; varying vec4 vFoot; varying float vTall;',
    vertex: `vLf = uv; vFoot = vec4(0.); vTall = clamp(position.y, 0., 1.);
      #ifdef USE_INSTANCING
      { vec3 o = instanceMatrix[3].xyz; vFoot = vec4(o, length(instanceMatrix[1].xyz));
        float g = sin(uTime * 2.1 + o.x * .31 + o.z * .23) * .6 + sin(uTime * 3.7 + o.x * 1.3) * .4; transformed.xz += vec2(.1, .05) * g * vTall * vTall; }
      #endif`,
    head: `varying vec2 vLf; varying vec4 vFoot; varying float vTall; uniform sampler2D tLeaf; ${LAWN}`,
    color: `vec4 lf = texture2D(tLeaf, vLf);
      if(lf.a < mix(.12, .88, fract(sieve() + vColor.a))) discard;
      float lush = smoothstep(.2, .34, vFoot.w), own = hash1(vFoot.xz * 3.7);
      vec3 base = mix(lawn(vFoot.xyz, dryness(vFoot.xyz)), vec3(.075, .102, .014), lush * .85);
      diffuseColor.rgb = base * mix(clamp(dot(lf.rgb, vec3(.33)) / .15, .6, 1.6) * mix(.6, 1.35, pow(max(vTall, 0.), .8)) * (.82 + .36 * own), 1., mown(vFoot.xyz) * .85);`,
    bump: 'normal = normalize((viewMatrix * vec4(normalize(wn + vec3(fract(own * 7.) - .5, 0., fract(own * 13.) - .5) * .7 + mounds(vFoot.xz)), 0.)).xyz);',
    canopy: '.4', shine: '.03',
    uniforms: { tLeaf: { value: sheet.map }, ...LAWN_TONES },
  })
  shapes.forEach((g, k) => {
    const mine = list.filter((_, i) => i % shapes.length === k), mesh = new THREE.InstancedMesh(g, material, Math.max(1, mine.length))
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3()
    mine.forEach((b, i) => { const w = Math.max(0.3, b.tall * 1.5) * (0.75 + rnd() * 0.6); mesh.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, b.y, -b.north), q.setFromAxisAngle(up, rnd() * Math.PI * 2), size.set(w, b.tall, w))) })
    mesh.count = mine.length
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
  })
  return group
}
