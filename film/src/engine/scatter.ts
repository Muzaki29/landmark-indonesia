import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { CityData } from './city'
import { readPoints } from './roads'
import { U, depthTwin, extend, random } from './shared'

const UP = new THREE.Vector3(0, 1, 0)

/** A clump of leaves painted once and reused on every leaf card. */
export function leafTexture(palm: boolean) {
  const size = 256, c = document.createElement('canvas'), rnd = random(palm ? 4 : 3)
  c.width = c.height = size
  const g = c.getContext('2d')
  if (!g) throw new Error('2D canvas is not available')
  if (palm) {
    g.translate(size / 2, size)
    for (let i = 0; i < 46; i++) {
      const t = i / 46, y = -t * size * 0.97, len = size * 0.46 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.95)) ** 0.7
      for (const s of [-1, 1]) {
        g.strokeStyle = `rgb(${50 + rnd() * 40},${82 + rnd() * 50},${26 + rnd() * 18})`
        g.lineWidth = 4.2
        g.beginPath()
        g.moveTo(0, y)
        g.quadraticCurveTo(s * len * 0.5, y - 12, s * len, y + 22 + rnd() * 10)
        g.stroke()
      }
    }
    g.strokeStyle = '#6b6a34'
    g.lineWidth = 5
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -size * 0.95); g.stroke()
  } else {
    for (let i = 0; i < 95; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * size * 0.4, l = 17 + rnd() * 17
      g.save()
      g.translate(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r)
      g.rotate(a + rnd() * 1.6 - 0.8)
      const k = 0.65 + rnd() * 0.6
      g.fillStyle = `rgb(${62 * k},${92 * k},${32 * k})`
      g.beginPath(); g.ellipse(0, 0, l, l * 0.36, 0, 0, Math.PI * 2); g.fill()
      g.strokeStyle = `rgba(150,170,90,.35)`
      g.lineWidth = 1.2
      g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke()
      g.restore()
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Leaf cards on the skin of a few overlapping globes; normals point outwards so the crown shades as one mass. */
export function crown(seed: number, cards: number) {
  const rnd = random(seed), blobs = Array.from({ length: 6 }, (_, i) => ({
    c: i ? new THREE.Vector3((rnd() - 0.5) * 0.62, 0.62 + rnd() * 0.27, (rnd() - 0.5) * 0.62) : new THREE.Vector3(0, 0.74, 0), r: i ? 0.15 + rnd() * 0.08 : 0.25,
  }))
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], sway: number[] = [], idx: number[] = []
  const q = new THREE.Quaternion(), e = new THREE.Vector3(), center = new THREE.Vector3(0, 0.62, 0)
  for (let i = 0; i < cards; i++) {
    const b = blobs[i % blobs.length], u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u)
    const n = new THREE.Vector3(Math.cos(a) * s, Math.max(u, -0.55), Math.sin(a) * s).normalize()
    const p = b.c.clone().addScaledVector(n, b.r * (0.72 + rnd() * 0.36)), w = 0.105 + rnd() * 0.05
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.3)).normalize())
    const base = pos.length / 3, out = p.clone().sub(center).normalize().lerp(n, 0.4).normalize(), ph = rnd() * 6
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      e.set(x * w, y * w, 0).applyQuaternion(q).add(p)
      pos.push(e.x, e.y, e.z); nor.push(out.x, out.y, out.z); uv.push(x / 2 + 0.5, y / 2 + 0.5); sway.push(ph)
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  return cardGeometry(pos, nor, uv, sway, idx)
}

export function palmCrown(seed: number) {
  const rnd = random(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], sway: number[] = [], idx: number[] = []
  for (let k = 0; k < 17; k++) {
    const a = k * 2.399 + rnd() * 0.3, lift = 0.95 - (k / 17) * 1.35, len = 0.34 + rnd() * 0.06, dx = Math.cos(a), dz = Math.sin(a), ph = rnd() * 6
    for (let i = 0; i <= 5; i++) {
      const t = i / 5, r = t * len, y = 0.93 + Math.sin(lift) * r * 0.9 - t * t * 0.2, w = 0.085
      for (const s of [-1, 1]) {
        pos.push(dx * r - dz * s * w, y - Math.abs(s) * 0.02 * t, dz * r + dx * s * w)
        nor.push(dx * 0.3, 0.92, dz * 0.3); uv.push(s / 2 + 0.5, t); sway.push(ph)
      }
      if (i) { const b = pos.length / 3 - 4; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3) }
    }
  }
  return cardGeometry(pos, nor, uv, sway, idx)
}

function cardGeometry(pos: number[], nor: number[], uv: number[], sway: number[], idx: number[]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1))
  g.setIndex(idx)
  return g
}

/** A cheap lumpy crown for the thousands of trees seen from far away. */
function farCrown(seed: number) {
  const rnd = random(seed), parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 3; i++) {
    const g = new THREE.IcosahedronGeometry(i ? 0.24 : 0.31, i ? 0 : 1), p = g.attributes.position
    for (let k = 0; k < p.count; k++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, k), n = 1 + 0.26 * Math.sin(v.x * 23 + seed) * Math.cos(v.z * 19 + i) + 0.12 * Math.sin(v.y * 31)
      p.setXYZ(k, v.x * n, v.y * n * 0.86, v.z * n)
    }
    g.computeVertexNormals()
    g.translate(i ? (rnd() - 0.5) * 0.5 : 0, 0.66 + (i ? rnd() * 0.14 - 0.05 : 0), i ? (rnd() - 0.5) * 0.5 : 0)
    parts.push(g)
  }
  const trunk = new THREE.CylinderGeometry(0.02, 0.035, 0.5, 5, 1, true).translate(0, 0.25, 0).toNonIndexed()
  return mergeGeometries([...parts, trunk])
}

const LEAF = {
  vertexHead: 'attribute float aSway;',
  vertex: `{ float k = max(position.y - .25, 0.); float t = uTime * 1.35 + aSway + instanceMatrix[3].x * .13;
    transformed.x += sin(t) * .012 * k; transformed.z += cos(t * .83 + 1.) * .010 * k; transformed.y += sin(t * 2.1) * .004 * k; }`,
}

interface Tree { x: number; z: number; palm: boolean; size: number }

export class Trees {
  readonly group = new THREE.Group()
  private trees: Tree[] = []
  private near: THREE.InstancedMesh[] = []
  private trunks: THREE.InstancedMesh[] = []
  private farShape = farCrown(5)
  private farMaterial: THREE.Material
  private far: THREE.InstancedMesh[] = []

  constructor(data: CityData, blocked: (x: number, z: number) => boolean, maxNear = 1500) {
    const t = data.trees
    for (let i = 0; i < t.length; i += 4) {
      const x = t[i] / 10, z = -t[i + 1] / 10
      if (!blocked(x, z)) this.trees.push({ x, z, palm: t[i + 2] === 1, size: t[i + 3] / 10 })
    }
    const leaf = (palm: boolean) => {
      const map = leafTexture(palm)
      const m = extend(new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, envMapIntensity: 0.35 }), {
        ...LEAF,
        color: 'diffuseColor.rgb *= .82 + .5 * hash1(floor(vWp.xz * .11)); wn = normalize(vWn); upward = max(wn.y, 0.);',
        // Leaves pass light: the side away from the sun glows a little instead of going black.
        bump: 'normal = normalize((viewMatrix * vec4(normalize(vWn), 0.)).xyz);',
        glow: 'totalEmissiveRadiance *= vec3(.62, .5, .42); totalEmissiveRadiance += diffuseColor.rgb * vec3(.9, 1., .35) * pow(max(dot(normalize(vWp - cameraPosition), uSunDir), 0.), 3.) * .5 * step(.03, uSunDir.y);',
      })
      const depth = depthTwin(LEAF)
      depth.map = map
      depth.alphaTest = 0.42
      depth.side = THREE.DoubleSide
      return { m, depth }
    }
    const broad = leaf(false), palm = leaf(true)
    const bark = extend(new THREE.MeshStandardMaterial({ color: 0x5c4a3a, roughness: 1 }), {})
    const shapes: [THREE.BufferGeometry, typeof broad, number][] = [[crown(1, 330), broad, maxNear], [crown(2, 330), broad, maxNear], [palmCrown(6), palm, 500]]
    for (const [g, mat, n] of shapes) {
      const mesh = new THREE.InstancedMesh(g, mat.m, n)
      mesh.customDepthMaterial = mat.depth
      const trunk = new THREE.InstancedMesh(mat === palm ? new THREE.CylinderGeometry(0.014, 0.022, 0.94, 7).translate(0, 0.47, 0) : branches(), bark, n)
      this.near.push(mesh)
      this.trunks.push(trunk)
    }
    this.farMaterial = extend(new THREE.MeshStandardMaterial({ color: 0x4a6a2c, roughness: 0.95, envMapIntensity: 0.3 }), {
      color: 'diffuseColor.rgb *= (.55 + .6 * hash1(floor(vWp.xz * .11))) * (.7 + .6 * vnoise(vWp.xz * 1.9 + vWp.y * 2.3)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.14,.12,.05), .25 * hash1(floor(vWp.xz * .07 + 5.)));',
    })
    for (const m of [...this.near, ...this.trunks]) {
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      this.group.add(m)
    }
  }

  /** Give full leaves to the trees closest to a camera path; the rest stay simple. */
  focus(path: THREE.Vector3[], reach: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), counts = [0, 0, 0], tiles = new Map<string, THREE.Matrix4[]>()
    const score = (t: Tree) => Math.min(...path.map((p) => Math.hypot(p.x - t.x, p.z - t.z)))
    const ranked = this.trees.map((t) => ({ t, d: score(t) })).sort((a, b) => a.d - b.d)
    for (const { t, d } of ranked) {
      const spin = (t.x * 7.3 + t.z * 3.1) % 6.283, h = t.palm ? t.size * 1.25 + 2 : t.size, w = t.palm ? h * 0.95 : t.size * (0.9 + (Math.abs(t.x * 13.7) % 1) * 0.35)
      m.compose(new THREE.Vector3(t.x, 0, t.z), q.setFromAxisAngle(UP, spin), new THREE.Vector3(w, h, w))
      const k = t.palm ? 2 : Math.abs(Math.floor(t.x)) % 2
      // A tree the camera would fly into is left out of the scene.
      if (path.some((p) => p.y < h * 1.1 && Math.hypot(p.x - t.x, p.z - t.z) < 2.2 + w * 0.42)) continue
      if (d < reach && counts[k] < this.near[k].instanceMatrix.count) {
        this.near[k].setMatrixAt(counts[k], m)
        this.trunks[k].setMatrixAt(counts[k]++, m)
      } else {
        const key = `${Math.floor(t.x / 480)},${Math.floor(t.z / 480)}`
        if (!tiles.has(key)) tiles.set(key, [])
        tiles.get(key)?.push(m.clone())
      }
    }
    this.near.forEach((mesh, i) => {
      mesh.count = this.trunks[i].count = counts[i]
      mesh.instanceMatrix.needsUpdate = this.trunks[i].instanceMatrix.needsUpdate = true
    })
    for (const old of this.far) { this.group.remove(old); old.dispose() }
    this.far = [...tiles.values()].map((list) => {
      const mesh = new THREE.InstancedMesh(this.farShape, this.farMaterial, list.length)
      list.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
      mesh.castShadow = mesh.receiveShadow = true
      this.group.add(mesh)
      return mesh
    })
  }
}

export function branches() {
  const rnd = random(9), parts = [new THREE.CylinderGeometry(0.02, 0.034, 0.46, 7).translate(0, 0.23, 0)]
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + rnd() * 0.5, lean = 0.5 + rnd() * 0.35, len = 0.3 + rnd() * 0.12
    parts.push(new THREE.CylinderGeometry(0.006, 0.014, len, 5).translate(0, len / 2, 0).rotateZ(lean).rotateY(a).translate(0, 0.4 + rnd() * 0.05, 0))
  }
  return mergeGeometries(parts)
}

const lampTone = new THREE.Color(1, 0.72, 0.42), coolTone = new THREE.Color(0.86, 0.92, 1)

/** Lamp spots for the light map: position, reach and colour of every street lamp. */
export function lampSpots(data: CityData) {
  const spots: { x: number; z: number; r: number; c: THREE.Color }[] = [], l = data.lamps
  for (let i = 0; i < l.length; i += 6) {
    const cls = l[i + 5], big = cls <= 2, arm = big ? 2.2 : 0.8
    if (l[i + 2] > 30) continue
    spots.push({
      x: l[i] / 10 + l[i + 3] / 100 * arm, z: -l[i + 1] / 10 - l[i + 4] / 100 * arm, r: big ? 24 : cls === 3 ? 18 : 13,
      c: (big ? coolTone : lampTone).clone().multiplyScalar(big ? 2.7 : cls === 3 ? 2.5 : 1.9),
    })
  }
  return spots
}

/** Lamp posts near the camera and a glowing point for every lamp in the city. */
export function buildLamps(data: CityData, near: (x: number, z: number) => boolean) {
  const l = data.lamps, posts: THREE.Matrix4[] = [], small: THREE.Matrix4[] = [], dots: number[] = [], tints: number[] = []
  const q = new THREE.Quaternion()
  for (let i = 0; i < l.length; i += 6) {
    const x = l[i] / 10, z = -l[i + 1] / 10, y = l[i + 2] / 10, dx = l[i + 3] / 100, dz = -l[i + 4] / 100, big = l[i + 5] <= 2, h = big ? 9 : 5.4
    const tone = big ? coolTone : lampTone
    dots.push(x + dx * (big ? 2.2 : 0.8), y + h - 0.12, z + dz * (big ? 2.2 : 0.8))
    tints.push(tone.r, tone.g, tone.b)
    if (!near(x, z)) continue
    ;(big ? posts : small).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(UP, Math.atan2(dx, dz)).clone(), new THREE.Vector3(1, 1, 1)))
  }
  const metal = extend(new THREE.MeshStandardMaterial({ color: 0x8a8f92, roughness: 0.5, metalness: 0.6 }), {
    glow: 'totalEmissiveRadiance += vec3(9., 7.6, 5.6) * uLamp * step(.985, vHead);', vertexHead: 'attribute float aHead; varying float vHead;', vertex: 'vHead = aHead;', head: 'varying float vHead;',
  })
  const post = (h: number, arm: number) => {
    const tag = (g: THREE.BufferGeometry, v: number) => g.setAttribute('aHead', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(v), 1))
    return mergeGeometries([
      tag(new THREE.CylinderGeometry(0.06, 0.11, h, 7).translate(0, h / 2, 0), 0),
      tag(new THREE.CylinderGeometry(0.04, 0.05, arm, 6).rotateX(Math.PI / 2).translate(0, h, arm / 2), 0),
      tag(new THREE.BoxGeometry(0.28, 0.1, 0.7).translate(0, h + 0.02, arm), 0),
      tag(new THREE.BoxGeometry(0.24, 0.04, 0.6).translate(0, h - 0.05, arm), 1),
    ])
  }
  const group = new THREE.Group()
  for (const [list, g] of [[posts, post(9, 2.2)], [small, post(5.4, 0.8)]] as const) {
    const mesh = new THREE.InstancedMesh(g, metal, list.length)
    list.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.castShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
  }
  group.add(lightPoints(dots, tints, U.uLamp, 26))
  return group
}

/** Points of light that keep a believable size at any distance. */
export function lightPoints(pos: number[], tint: number[], power: { value: number }, size: number) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...U, power, size: { value: size } },
    vertexShader: `attribute vec3 tint; varying vec3 c; uniform float power, size, uMirror; uniform vec2 uHaze;
      void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; float d = max(-p.z, 1.);
        gl_PointSize = clamp(size * 34. / d, 1.6, 22.); c = tint * power * min(1., 30. / d + .16) * exp(-uHaze.x * .7 * d); if(power < .01 || d < 5.) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: 'varying vec3 c; void main(){ vec2 q = gl_PointCoord - .5; float a = max(0., 1. - dot(q, q) * 4.); gl_FragColor = vec4(c * a * a * 3.2, 1.); }',
  }))
  points.frustumCulled = false
  points.renderOrder = 20
  return points
}

/** Thin tubes for wires. A real wire is thinner than a pixel, so it is widened with distance and faded instead. */
function wires(runs: THREE.Vector3[][], sag: (span: number) => number, width: number, color: number) {
  const pos: number[] = [], other: number[] = [], s: number[] = [], idx: number[] = []
  for (const run of runs) for (let i = 1; i < run.length; i++) {
    const a = run[i - 1], b = run[i], span = a.distanceTo(b), n = Math.min(24, Math.max(6, Math.round(span / 9))), drop = sag(span)
    const at = (t: number) => a.clone().lerp(b, t).add(new THREE.Vector3(0, -4 * drop * t * (1 - t), 0))
    for (let k = 0; k <= n; k++) {
      const p = at(k / n), q = at((k + 1) / n), base = pos.length / 3
      for (const v of [-1, 1]) { pos.push(p.x, p.y, p.z); other.push(q.x, q.y, q.z); s.push(v) }
      if (k) idx.push(base - 2, base - 1, base, base, base - 1, base + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('next', new THREE.Float32BufferAttribute(other, 3))
  g.setAttribute('s', new THREE.Float32BufferAttribute(s, 1))
  g.setIndex(idx)
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...U, width: { value: width }, color: { value: new THREE.Color(color) } },
    vertexShader: `attribute vec3 next; attribute float s; uniform float width; varying float a; varying vec3 w;
      void main(){ vec4 p = modelViewMatrix * vec4(position, 1.), q = modelViewMatrix * vec4(next, 1.);
        vec2 d = normalize(q.xy * p.z - p.xy * q.z + vec2(1e-5)); float px = max(-p.z, .1) * .00055; float half_ = max(width, px); a = clamp(width / px, .0, 1.);
        w = position; p.xy += vec2(-d.y, d.x) * s * half_; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 color, uHazeColor; uniform vec2 uHaze; varying float a; varying vec3 w;
      void main(){ float d = length(w - cameraPosition); gl_FragColor = vec4(mix(color, uHazeColor, 1. - exp(-uHaze.x * d)), a * .92); }`,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = 10
  return mesh
}

/** Lattice pylons and their lines, wooden street poles with tangled cables, and radio masts. */
export function buildWires(data: CityData, near: (x: number, z: number) => boolean) {
  const group = new THREE.Group(), steel = extend(new THREE.MeshStandardMaterial({ color: 0x7d8488, roughness: 0.6, metalness: 0.5 }), {})
  const beams: THREE.Matrix4[] = [], high: THREE.Vector3[][] = [], low: THREE.Vector3[][] = []
  const beam = (a: THREE.Vector3, b: THREE.Vector3, w: number) => {
    const d = b.clone().sub(a), l = d.length()
    beams.push(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(w, l, w)))
  }
  const lattice = (x: number, z: number, h: number, base: number, top: number, turn: number, w: number) => {
    const n = Math.round(h / (base * 1.1 + 1.5)), corner = (t: number, k: number) => {
      const r = (base + (top - base) * Math.min(1, t * 1.25)) / 2, a = turn + Math.PI / 4 + k * Math.PI / 2
      return new THREE.Vector3(x + Math.cos(a) * r * 1.414, h * t, z + Math.sin(a) * r * 1.414)
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      beam(corner(i / n, k), corner((i + 1) / n, k), w)
      beam(corner(i / n, k), corner((i + 1) / n, (k + 1) % 4), w * 0.55)
      beam(corner((i + 1) / n, k), corner((i + 1) / n, (k + 1) % 4), w * 0.55)
    }
  }
  const done = new Set<string>()
  for (const row of data.pylons) {
    const pts = readPoints(row, 0, 2), lines: THREE.Vector3[][] = Array.from({ length: 7 }, () => [])
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], turn = Math.atan2(b.z - a.z, b.x - a.x), nx = -Math.sin(turn), nz = Math.cos(turn), key = `${Math.round(p.x)},${Math.round(p.z)}`
      if (!done.has(key) && Math.hypot(p.x, p.z) < 2600) {
        lattice(p.x, p.z, 42, 6.4, 1.5, turn, 0.2)
        for (const y of [27, 32.5, 38]) beam(new THREE.Vector3(p.x - nx * 5.6, y, p.z - nz * 5.6), new THREE.Vector3(p.x + nx * 5.6, y, p.z + nz * 5.6), 0.32)
      }
      done.add(key)
      ;[[27, 1], [32.5, 1], [38, 1], [27, -1], [32.5, -1], [38, -1]].forEach(([y, s], k) => lines[k].push(new THREE.Vector3(p.x + nx * 5.4 * s, y - 1.6, p.z + nz * 5.4 * s)))
      lines[6].push(new THREE.Vector3(p.x, 42, p.z))
    })
    high.push(...lines)
  }
  const m = data.masts
  for (let i = 0; i < m.length; i += 3) if (m[i + 2] > 200) lattice(m[i] / 10, -m[i + 1] / 10, m[i + 2] / 10, 2.6, 1, 0.3, 0.14)

  const poles: THREE.Matrix4[] = [], rnd = random(21)
  for (const row of data.poles) {
    const pts = readPoints(row, 0, 2).filter((p) => near(p.x, p.z))
    if (pts.length < 2) continue
    pts.forEach((p) => poles.push(new THREE.Matrix4().makeTranslation(p.x, 0, p.z)))
    for (let k = 0; k < 7; k++) low.push(pts.map((p) => new THREE.Vector3(p.x + (rnd() - 0.5) * 0.5, 7.4 - k * 0.24 - rnd() * 0.25, p.z + (rnd() - 0.5) * 0.5)))
  }
  const post = mergeGeometries([new THREE.CylinderGeometry(0.09, 0.14, 8, 7).translate(0, 4, 0), new THREE.BoxGeometry(1.3, 0.1, 0.1).translate(0, 7.5, 0), new THREE.BoxGeometry(0.5, 0.7, 0.35).translate(0.2, 6.2, 0)])
  const lattices = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steel, beams.length)
  beams.forEach((b, i) => lattices.setMatrixAt(i, b))
  const street = new THREE.InstancedMesh(post, extend(new THREE.MeshStandardMaterial({ color: 0x77736b, roughness: 0.9 }), {}), poles.length)
  poles.forEach((p, i) => street.setMatrixAt(i, p))
  for (const o of [lattices, street]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; group.add(o) }
  group.add(wires(high, (s) => s * s * 0.00009 + 0.6, 0.022, 0x23272a), wires(low, (s) => 0.35 + s * 0.012, 0.012, 0x0d0d0e))
  return group
}
