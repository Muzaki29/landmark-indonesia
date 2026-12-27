import * as THREE from 'three'
import { AIR, L } from './light'

/** A lamp with nothing but its light: the post, if one is near the camera, is modelled elsewhere. */
export interface Lamp {
  x: number
  north: number
  /** height of the ground below it, and of the lamp above that */
  ground: number
  up: number
  /** light on a surface at one metre, in colour. A street lamp has about 8, a garden bollard about 0.5. */
  power: THREE.Color
  /** share of that light which leaves towards the viewer; 0 when the lamp is modelled elsewhere */
  seen?: number
  /** size of the glowing part in metres */
  size?: number
}

/** Colours of lamplight, each with brightness 1. */
export const LAMP_TONE = {
  /** old sodium street lamps, warm white, neutral white and the cold white of cheap LED lamps */
  sodium: new THREE.Color(1.9, 0.83, 0.12), warm: new THREE.Color(1.42, 0.94, 0.42), neutral: new THREE.Color(1.16, 0.98, 0.76), cold: new THREE.Color(0.9, 1.01, 1.2),
}

/** Every builder adds its lamps here. */
export const LAMPS: Lamp[] = []
export const lamp = (x: number, north: number, ground: number, up: number, tone: THREE.Color, power: number, seen = 0, size = 0.25) => { LAMPS.push({ x, north, ground, up, power: tone.clone().multiplyScalar(power), seen, size }) }

/**
 * Light of many lamps. Their pools of light on the ground are painted once,
 * from above, into one picture that every surface reads. What stands higher
 * than a lamp gets less of it.
 */
export class LampField {
  readonly heads: THREE.Mesh
  private target = new THREE.WebGLRenderTarget(2048, 2048, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  private key = ''
  private pixel = { value: 0.001 }

  constructor(private renderer: THREE.WebGLRenderer, readonly lamps: Lamp[]) {
    const n = lamps.length, at = new Float32Array(n * 4), power = new Float32Array(n * 4), size = new Float32Array(n), corners = new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)
    lamps.forEach((l, i) => { at.set([l.x, l.ground, -l.north, l.up], i * 4); power.set([l.power.r, l.power.g, l.power.b, l.seen ?? 0], i * 4); size[i] = l.size ?? 0.25 })
    const shape = () => {
      const g = new THREE.InstancedBufferGeometry()
      g.setAttribute('position', corners)
      g.setIndex([0, 1, 2, 0, 2, 3])
      g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aPower', new THREE.InstancedBufferAttribute(power, 4)); g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1))
      g.instanceCount = n
      return g
    }
    const light = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const
    const pools = new THREE.Mesh(shape(), new THREE.ShaderMaterial({
      ...light, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, side: THREE.DoubleSide, uniforms: { uLampBox: L.uLampBox },
      vertexShader: `attribute vec4 aAt, aPower; uniform vec4 uLampBox; varying vec2 vD; varying vec4 vP; varying vec3 vG;
        void main(){ float reach = clamp(aAt.w * 9., 5., 48.); vD = position.xy * reach; vP = vec4(aPower.rgb, aAt.w); vG = vec3(aAt.y, reach, 0.);
          vec2 uv = (vec2(aAt.x, aAt.z) + vD - uLampBox.xy) * uLampBox.zw; gl_Position = vec4(uv * 2. - 1., 0., 1.); }`,
      fragmentShader: `varying vec2 vD; varying vec4 vP; varying vec3 vG;
        void main(){ float d2 = dot(vD, vD), h = max(vP.w, .35), edge = clamp(1. - d2 / (vG.y * vG.y), 0., 1.); vec3 e = vP.rgb * h / pow(h * h + d2, 1.5) * edge * edge; gl_FragColor = vec4(e, dot(e, vec3(1.)) * vG.x); }`,
    }))
    pools.frustumCulled = false
    this.scene.add(pools)

    // A lamp smaller than a pixel keeps its light: it is drawn one pixel wide and that much dimmer.
    this.heads = new THREE.Mesh(shape(), new THREE.ShaderMaterial({
      ...light, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { ...L, uPixel: this.pixel },
      vertexShader: `attribute vec4 aAt, aPower; attribute float aSize; uniform float uPixel; varying vec2 vQ; varying vec3 vWp, vC;
        void main(){ vWp = vec3(aAt.x, aAt.y + aAt.w, aAt.z); vec4 c = viewMatrix * vec4(vWp, 1.); float px = -c.z * uPixel, r = max(aSize * .5, px * .75);
          vQ = position.xy; vC = aPower.rgb * aPower.w / (r * r * 3.1416); c.xy += position.xy * r * step(.001, aPower.w); c.z += .3; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform float uLamps, uMirror, uMirrorLevel; varying vec2 vQ; varying vec3 vWp, vC; ${AIR}
        void main(){ float r = dot(vQ, vQ); if(r > 1. || (uMirror > .5 && vWp.y < uMirrorLevel)) discard; vec3 far = throughAir(vec3(0.), vWp); gl_FragColor = vec4(max(throughAir(vC * uLamps * smoothstep(1., .5, r), vWp) - far, 0.), 1.); }`,
    }))
    this.heads.frustumCulled = false
    this.heads.renderOrder = 6
  }

  /** Paints the pools of light in a square of `span` metres; called again for the same square it does nothing. */
  aim([x, north, span]: [number, number, number], fov: number, height: number) {
    this.pixel.value = 2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2) / height
    this.heads.visible = L.uLamps.value > 0
    const key = L.uLamps.value > 0 ? `${x},${north},${span}` : ''
    if (!key || key === this.key) return
    this.key = key
    L.uLampBox.value.set(x - span / 2, -north - span / 2, 1 / span, 1 / span)
    const r = this.renderer
    r.setRenderTarget(this.target)
    r.setClearColor(0, 0)
    r.clear()
    r.render(this.scene, this.camera)
    r.setRenderTarget(null)
    L.uLampMap.value = this.target.texture
  }
}

