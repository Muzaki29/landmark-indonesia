import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const Y = new THREE.Vector3(0, 1, 0)

/** Collects simple coloured solids and merges them per material, for hand-built landmarks. */
export class Kit {
  private parts = new Map<string, THREE.BufferGeometry[]>()

  add(material: string, geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, matrix?: THREE.Matrix4) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name)
    if (matrix) g.applyMatrix4(matrix)
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(a, 3))
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
    const list = this.parts.get(material) ?? []
    list.push(g)
    this.parts.set(material, list)
    return this
  }

  /** Box by centre and size, turned about the vertical axis. */
  box(material: string, color: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0) {
    return this.add(material, new THREE.BoxGeometry(w, h, d), color, new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z))
  }

  /** Round bar between two points. */
  rod(material: string, color: THREE.ColorRepresentation, a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 8) {
    const d = b.clone().sub(a), l = d.length()
    return this.add(material, new THREE.CylinderGeometry(r, r, l, sides), color,
      new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()), new THREE.Vector3(1, 1, 1)))
  }

  /** Vertical extrusion of an outline given as x, z. */
  prism(material: string, color: THREE.ColorRepresentation, ring: [number, number][], y0: number, y1: number) {
    const s = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)))
    return this.add(material, new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }), color, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, y0, 0))
  }

  build(materials: Record<string, THREE.Material>, depth?: THREE.Material) {
    const group = new THREE.Group()
    for (const [name, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[name])
      if (!materials[name]) throw new Error(`Kit material "${name}" is missing`)
      mesh.castShadow = mesh.receiveShadow = true
      if (depth) mesh.customDepthMaterial = depth
      mesh.name = name
      group.add(mesh)
    }
    this.parts.clear()
    return group
  }
}

/** One straight wall of a building: s runs along it, y up, `out` away from it. */
export class Face {
  readonly length: number
  readonly turn: number
  readonly dir: THREE.Vector3
  readonly normal: THREE.Vector3

  constructor(private kit: Kit, readonly a: THREE.Vector3, readonly b: THREE.Vector3) {
    const d = b.clone().sub(a).setY(0)
    this.length = d.length()
    this.dir = d.normalize()
    this.normal = new THREE.Vector3(-this.dir.z, 0, this.dir.x)
    this.turn = Math.atan2(-this.dir.z, this.dir.x)
  }

  at(s: number, y: number, out = 0) {
    return this.a.clone().addScaledVector(this.dir, s).addScaledVector(this.normal, out).setY(y)
  }

  panel(material: string, color: THREE.ColorRepresentation, s0: number, s1: number, y0: number, y1: number, out0: number, out1: number) {
    const c = this.at((s0 + s1) / 2, (y0 + y1) / 2, (out0 + out1) / 2)
    this.kit.box(material, color, c.x, c.y, c.z, s1 - s0, y1 - y0, out1 - out0, this.turn)
    return this
  }

  /** The same panel repeated evenly: `count` items of width `w` across s0..s1. */
  row(material: string, color: THREE.ColorRepresentation, s0: number, s1: number, count: number, w: number, y0: number, y1: number, out0: number, out1: number) {
    const step = (s1 - s0) / count
    for (let i = 0; i < count; i++) {
      const m = s0 + step * (i + 0.5)
      this.panel(material, color, m - w / 2, m + w / 2, y0, y1, out0, out1)
    }
    return this
  }
}

/** Average normals across shallow edges, so rounded panels do not look faceted. */
export function roundNormals(g: THREE.BufferGeometry, limit = 0.72) {
  const p = g.attributes.position, n = g.attributes.normal, map = new Map<string, number[]>()
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`
    map.set(k, [...(map.get(k) ?? []), i])
  }
  const src = Array.from({ length: n.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(n, i))
  for (const list of map.values()) for (const i of list) {
    const s = new THREE.Vector3()
    for (const j of list) if (src[i].dot(src[j]) > limit) s.add(src[j])
    s.normalize()
    n.setXYZ(i, s.x, s.y, s.z)
  }
}

/** Letters and pictures painted on a canvas. */
export function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) throw new Error('2D canvas is not available')
  draw(g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
