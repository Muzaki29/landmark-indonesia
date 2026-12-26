import * as THREE from 'three'
import { branches, crown, leafTexture, palmCrown } from '../../film/src/engine/scatter'
import { depthTwin, extend } from '../../film/src/engine/shared'
import type { Pack } from './data'

const CELL = 256, GRID = 4, HALF = 0.62, MID = 0.56
/** Heights of the camera, in degrees, from which every tree is photographed. */
const VIEWS = [8, 32, 58, 84]

/**
 * Photographs of the film's leafy trees: four trees from four heights, once as
 * colour and once as surface direction. A tree in the city is then one flat
 * card that still takes the light of the hour.
 */
function photograph(renderer: THREE.WebGLRenderer) {
  const size = CELL * GRID, options = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 }
  const color = new THREE.WebGLRenderTarget(size, size, options), facing = new THREE.WebGLRenderTarget(size, size, options)
  const mode = { value: 0 }, make = (map: THREE.Texture | null, bark: boolean) => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { map: { value: map }, mode },
    vertexShader: 'varying vec2 vUv; varying vec3 n, p; void main(){ vUv = uv; n = normal; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vUv; varying vec3 n, p; uniform sampler2D map; uniform float mode;
      void main(){ vec4 t = ${bark ? 'vec4(.10, .07, .05, 1.)' : 'texture2D(map, vUv)'}; if(t.a < .42) discard;
        // Leaves inside and below the crown get less light.
        float deep = mix(.34, 1., smoothstep(.12, .42, length(p - vec3(0., .62, 0.)))) * mix(.5, 1., smoothstep(.35, .85, p.y));
        gl_FragColor = mode < .5 ? vec4(sqrt(t.rgb * deep), 1.) : vec4(normalize(n) * .5 + .5, 1.); }`,
  })
  const leaf = make(leafTexture(false), false), frond = make(leafTexture(true), false), bark = make(null, true)
  const empty = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { mode },
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform float mode; void main(){ gl_FragColor = mode < .5 ? vec4(.26, .33, .19, 0.) : vec4(.5, .9, .5, 0.); }',
  }))
  empty.renderOrder = -1
  empty.frustumCulled = false
  const camera = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0.01, 6), keep = renderer.getRenderTarget(), auto = renderer.autoClear
  const shapes = [1, 2, 7].map((s) => [new THREE.Mesh(crown(s, 420), leaf), new THREE.Mesh(branches(), bark)])
  shapes.push([new THREE.Mesh(palmCrown(6), frond), new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.94, 7).translate(0, 0.47, 0), bark)])
  renderer.autoClear = false
  shapes.forEach((parts, col) => VIEWS.forEach((deg, row) => {
    const scene = new THREE.Scene(), e = THREE.MathUtils.degToRad(deg)
    scene.add(empty, ...parts)
    camera.position.set(0, MID + Math.sin(e) * 3, Math.cos(e) * 3)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, MID, 0)
    for (const [target, m] of [[color, 0], [facing, 1]] as const) {
      mode.value = m
      target.viewport.set(col * CELL, row * CELL, CELL, CELL)
      target.scissor.set(col * CELL, row * CELL, CELL, CELL)
      target.scissorTest = true
      renderer.setRenderTarget(target)
      renderer.clear(false, true)
      renderer.render(scene, camera)
    }
  }))
  renderer.setRenderTarget(keep)
  renderer.autoClear = auto
  for (const parts of shapes) for (const m of parts) m.geometry.dispose()
  return { color: color.texture, facing: facing.texture }
}

const HEAD = /* glsl */ `
attribute vec2 iT, iG; varying vec3 vSpin; varying float vTone;
void tree(vec3 back, float flatView, out vec3 at, out vec2 leafUv, out vec3 spin){
  vec2 q = uv * 2. - 1.; vec3 foot = vec3(iT.x * .25, 0., iT.y * .25); float palm = step(.5, iG.y), h = iG.x * .1 * (1. + .3 * palm) * 1.12, r = fract(iT.x * .137 + iT.y * .311);
  vec3 c = foot + vec3(0., ${MID.toFixed(2)} * h, 0.), d = normalize(mix(cameraPosition - c, back, flatView));
  vec3 side = normalize(vec3(d.z, 0., -d.x) + vec3(1e-5, 0., 0.)), up = cross(d, side);
  float e = asin(clamp(d.y, -1., 1.)) * 57.2958, row = e < 20. ? 0. : e < 45. ? 1. : e < 71. ? 2. : 3.;
  // Real crowns differ in width; mirrored cards hide that there are only four of them.
  float wide = palm > .5 ? 1. : .92 + .38 * fract(r * 7.7), flip = fract(r * 3.3) < .5 ? -1. : 1.;
  at = c + (side * q.x * wide * flip + up * q.y) * h * ${HALF.toFixed(2)};
  leafUv = (vec2(palm > .5 ? 3. : floor(r * 2.999), row) + mix(vec2(.006), vec2(.994), uv)) / ${GRID.toFixed(1)};
  spin = vec3(normalize(d.zx + vec2(1e-5)), flip);
}`

export function buildTrees(renderer: THREE.WebGLRenderer, pack: Pack, blocked: (x: number, z: number) => boolean, share = 1) {
  const pos = pack.shorts('treePos'), info = pack.bytes('treeInfo'), unit = pack.info.unit, n = pos.length / 2, at = new Int16Array(pos.length), size = new Uint8Array(pos.length)
  let k = 0
  for (let i = 0; i < n; i++) {
    const x = pos[i * 2] * unit, z = pos[i * 2 + 1] * unit
    if (blocked(x, z) || (share < 1 && Math.hypot(x, z) > 1100 && (i * 0.618) % 1 > share)) continue
    at[k * 2] = pos[i * 2]; at[k * 2 + 1] = pos[i * 2 + 1]
    size[k * 2] = info[i * 2]; size[k * 2 + 1] = info[i * 2 + 1]
    k++
  }
  const photo = photograph(renderer), g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1)
  g.setAttribute('position', quad.attributes.position)
  g.setAttribute('uv', quad.attributes.uv)
  g.setIndex(quad.index)
  g.setAttribute('iT', new THREE.InstancedBufferAttribute(at.slice(0, k * 2), 2))
  g.setAttribute('iG', new THREE.InstancedBufferAttribute(size.slice(0, k * 2), 2))
  g.instanceCount = k
  const vertex = (flat: string, more = '') => `vec3 tAt, tSpin; vec2 tUv; tree(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]), ${flat}, tAt, tUv, tSpin); transformed = tAt; vMapUv = tUv; ${more}`
  const material = extend(new THREE.MeshStandardMaterial({ map: photo.color, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.5 }), {
    vertexHead: HEAD, normal: 'objectNormal = vec3(0., 1., 0.);', vertex: vertex('0.', 'vSpin = tSpin; vTone = fract(iT.x * .0713 + iT.y * .0471);'),
    uniforms: { uFacing: { value: photo.facing } },
    head: 'varying vec3 vSpin; varying float vTone; uniform sampler2D uFacing;',
    color: /* glsl */ `
      // Small copies of a cut-out picture lose their thin parts, so far trees are filled in again.
      diffuseColor.a *= 1. + .3 * max(0., log2(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * ${(CELL * GRID).toFixed(1)}));
      diffuseColor.rgb *= diffuseColor.rgb * mix(vec3(.72, .86, .62), vec3(1.25, 1.12, .82), vTone) * 1.15;
      vec3 f = texture2D(uFacing, vMapUv).xyz * 2. - 1.; f.x *= vSpin.z; wn = normalize(vec3(f.x * vSpin.x + f.z * vSpin.y, f.y, -f.x * vSpin.y + f.z * vSpin.x)); upward = max(wn.y, 0.);`,
    bump: 'normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);',
    glow: 'totalEmissiveRadiance *= vec3(.40, .32, .27); totalEmissiveRadiance += diffuseColor.rgb * vec3(.9, 1., .35) * pow(max(dot(normalize(vWp - cameraPosition), uSunDir), 0.), 3.) * .5 * step(.03, uSunDir.y);',
  })
  const mesh = new THREE.Mesh(g, material), depth = depthTwin({ vertexHead: HEAD.replace('varying vec3 vSpin; varying float vTone;', ''), vertex: vertex('1.') })
  mesh.customDepthMaterial = depth
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.name = 'pohon'
  return mesh
}
