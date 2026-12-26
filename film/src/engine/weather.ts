import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { NOISE, U, random } from './shared'

/** Falling streaks in a box that travels with the camera, and small splashes on the ground. */
export class Rain {
  readonly group = new THREE.Group()
  /** areas under a roof, as x, z, half length, half width, turn, ceiling height */
  readonly shelter = { value: [new THREE.Vector4(1e5, 0, 1, 1), new THREE.Vector4(1e5, 0, 1, 1)] }
  readonly shelterTop = { value: [new THREE.Vector2(0, 0), new THREE.Vector2(0, 0)] }

  constructor(count = 15000) {
    const rnd = random(8), quad = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(count * 4)
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
    quad.setIndex([0, 1, 2, 0, 2, 3])
    for (let i = 0; i < seeds.length; i++) seeds[i] = rnd()
    quad.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
    quad.instanceCount = count
    const roof = 'uniform vec4 shelter[2]; uniform vec2 shelterTop[2]; bool dry(vec3 p){ for(int i=0;i<2;i++){ vec2 d = p.xz - shelter[i].xy; float c = cos(shelterTop[i].y), s = sin(shelterTop[i].y); vec2 q = vec2(d.x*c - d.y*s, d.x*s + d.y*c); if(abs(q.x) < shelter[i].z && abs(q.y) < shelter[i].w && p.y < shelterTop[i].x) return true; } return false; }'
    const uniforms = { ...U, shelter: this.shelter, shelterTop: this.shelterTop, light: { value: new THREE.Color(0.5, 0.55, 0.6) } }
    const streaks = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
      vertexShader: `attribute vec4 seed; uniform float uTime, uRain; varying float a; varying vec2 q; ${roof}
        void main(){ vec3 box = vec3(30., 20., 30.); float speed = 8.5 + seed.w * 2.5; vec3 wind = vec3(1.5, 0., .5);
          vec3 p = seed.xyz * box + vec3(wind.x * uTime, -speed * uTime, wind.z * uTime); vec3 c = cameraPosition; p = mod(p - c + box * .5, box) - box * .5 + c;
          vec3 dir = normalize(vec3(wind.x, -speed, wind.z)); float d = distance(p, c); float len = .30 + .24 * seed.w; vec3 across = normalize(cross(dir, p - c)); float w = max(.0016, d * .00042);
          vec3 v = p - dir * len * position.y + across * position.x * w; q = vec2(position.x, position.y);
          a = step(seed.w, uRain + .02) * uRain * smoothstep(.6, 2., d) * smoothstep(15., 6., d) * .34; if(p.y < 0. || dry(p)) a = 0.;
          gl_Position = a > 0. ? projectionMatrix * viewMatrix * vec4(v, 1.) : vec4(2., 2., 2., 1.); }`,
      fragmentShader: 'uniform vec3 light; uniform float uFlash; varying float a; varying vec2 q; void main(){ float s = (1. - q.x * q.x) * smoothstep(0., .3, q.y) * smoothstep(1., .5, q.y); gl_FragColor = vec4(light * (1. + uFlash * 4.), a * s); }',
    }))
    const drops = new THREE.InstancedBufferGeometry()
    drops.setAttribute('position', quad.attributes.position)
    drops.setIndex(quad.index)
    drops.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds.slice(0, 5200 * 4), 4))
    drops.instanceCount = 5200
    const splash = new THREE.Mesh(drops, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
      vertexShader: `attribute vec4 seed; uniform float uTime, uRain; varying float a; varying vec2 q; ${roof}
        float h(float n){ return fract(sin(n) * 43758.5453); }
        void main(){ float life = uTime * 5.5 + seed.w * 60.; float k = floor(life), t = fract(life); vec2 r = vec2(h(k * 1.7 + seed.x * 91.), h(k * 2.3 + seed.y * 57.)) * 44. - 22.;
          vec3 c = cameraPosition + vec3(viewMatrix[0][2], 0., viewMatrix[2][2]) * -15.; vec3 p = vec3(c.x + r.x, .13, c.z + r.y); vec3 right = vec3(viewMatrix[0][0], 0., viewMatrix[2][0]);
          float s = .02 + .055 * t; p += right * position.x * s + vec3(0., position.y * (.02 + .07 * sin(t * 3.14)), 0.); q = position.xy; a = uRain * (1. - t) * .5 * smoothstep(24., 10., distance(p, cameraPosition)); if(dry(p)) a = 0.;
          gl_Position = a > .004 ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.); }`,
      fragmentShader: 'uniform vec3 light; varying float a; varying vec2 q; void main(){ vec2 e = vec2(abs(q.x), q.y); float s = smoothstep(.22, .05, length((e - vec2(.62, .72)) * vec2(1., .8))) + smoothstep(.18, .04, length((e - vec2(.30, .45)) * vec2(1., .8))) * .8 + smoothstep(.34, .0, length((e - vec2(0., .12)) * vec2(.8, 1.6))) * .7; gl_FragColor = vec4(light * 1.15, a * s * .9); }',
    }))
    streaks.frustumCulled = splash.frustumCulled = false
    streaks.renderOrder = splash.renderOrder = 30
    this.group.add(streaks, splash)
    this.light = uniforms.light.value
  }

  readonly light: THREE.Color

  /** Keep a rectangle dry: centre, half size along and across, turn, and ceiling height. */
  cover(i: 0 | 1, x: number, z: number, along: number, across: number, turn: number, top: number) {
    this.shelter.value[i].set(x, z, along, across)
    this.shelterTop.value[i].set(top, turn)
  }
}

/** Brightness of a lightning strike that starts at `t = 0`: a flash, a gap, then a longer flicker. */
export function lightning(t: number) {
  if (t < 0 || t > 0.9) return 0
  const pulse = (at: number, fade: number, power: number) => t < at ? 0 : power * Math.exp(-(t - at) / fade)
  return Math.min(1.6, pulse(0, 0.045, 1) + pulse(0.13, 0.06, 1.3) + pulse(0.24, 0.13, 0.8))
}

/** One jagged bolt with side branches, drawn as a bright ribbon that always faces the camera. */
export function bolt(from: THREE.Vector3, to: THREE.Vector3, seed: number) {
  const rnd = random(seed), pos: number[] = [], next: number[] = [], s: number[] = [], w: number[] = [], idx: number[] = []
  const draw = (a: THREE.Vector3, b: THREE.Vector3, width: number, depth: number) => {
    let line = [a, b]
    for (let k = 0; k < 6; k++) line = line.flatMap((p, i) => {
      if (!i) return [p]
      const o = line[i - 1], l = o.distanceTo(p) * 0.17
      return [o.clone().lerp(p, 0.5).add(new THREE.Vector3((rnd() - 0.5) * l * 2, (rnd() - 0.5) * l, (rnd() - 0.5) * l * 2)), p]
    })
    line.forEach((p, i) => {
      const n = line[Math.min(line.length - 1, i + 1)], base = pos.length / 3, taper = width * (depth ? 1 - i / line.length : 1)
      for (const v of [-1, 1]) { pos.push(p.x, p.y, p.z); next.push(n.x, n.y, n.z); s.push(v); w.push(taper) }
      if (i) idx.push(base - 2, base - 1, base, base, base - 1, base + 1)
      if (depth < 2 && i > 6 && i < line.length - 8 && rnd() < (depth ? 0.03 : 0.09)) {
        const l = a.distanceTo(b) * (0.14 + rnd() * 0.2)
        draw(p, p.clone().add(new THREE.Vector3((rnd() - 0.5) * l * 1.7, -l * (0.4 + rnd() * 0.5), (rnd() - 0.5) * l * 1.7)), width * 0.45, depth + 1)
      }
    })
  }
  draw(from, to, 1.5, 0)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('next', new THREE.Float32BufferAttribute(next, 3))
  g.setAttribute('s', new THREE.Float32BufferAttribute(s, 1))
  g.setAttribute('w', new THREE.Float32BufferAttribute(w, 1))
  g.setIndex(idx)
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U },
    vertexShader: `attribute vec3 next; attribute float s, w; varying float e; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.), q = modelViewMatrix * vec4(next, 1.); vec2 d = normalize(q.xy * p.z - p.xy * q.z + vec2(1e-4)); p.xy += vec2(-d.y, d.x) * s * w; e = s; gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'uniform float uFlash; varying float e; void main(){ float c = 1. - abs(e); gl_FragColor = vec4(vec3(.72, .8, 1.) * uFlash * (c * c * 60. + 2. * c), 1.); }',
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = 25
  return mesh
}

/**
 * Real volume of cloud between two heights, marched through on the graphics
 * card. It replaces the plain averaging pass, because it needs the depth of
 * the finished sub-frame to know which clouds are in front of the city.
 */
export class Clouds {
  readonly pass: FullScreenQuad
  readonly uniforms = {
    t: { value: null as THREE.Texture | null }, depth: { value: null as THREE.Texture | null }, k: { value: 1 }, sub: { value: 0 },
    unproject: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() },
    /** bottom, top, cover 0..1, density per metre */
    layer: { value: new THREE.Vector4(330, 470, 0.5, 0.02) }, sunLight: { value: new THREE.Color() }, skyLight: { value: new THREE.Color() },
    uSunDir: U.uSunDir, uHazeColor: U.uHazeColor, uHazeSun: U.uHazeSun, uTime: U.uTime,
  }

  constructor() {
    this.pass = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D t, depth; uniform float k, sub, uTime; uniform mat4 unproject; uniform vec3 eye, uSunDir, sunLight, skyLight, uHazeColor, uHazeSun; uniform vec4 layer;
        ${NOISE}
        float h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y), mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
        float dens(vec3 p, bool fine){
          float h = (p.y - layer.x) / (layer.y - layer.x); if(h < 0. || h > 1.) return 0.;
          vec3 q = p * .0052 + vec3(uTime * .010, 0., uTime * .004);
          float big = fbm(q.xz * .55); float shape = n3(q) * .55 + n3(q * 2.1 + 5.) * .28 + (fine ? n3(q * 4.6 + 9.) * .15 + n3(q * 10.3) * .075 : .11);
          float c = layer.z + (big - .5) * .85; float profile = smoothstep(0., .16, h) * smoothstep(1., .35, h);
          return max(0., shape * profile * 1.32 - (1. - c)) * 3.2;
        }
        void main(){
          vec3 col = min(max(texture2D(t, vUv).rgb, 0.), vec3(48.));
          float z = texture2D(depth, vUv).r; vec4 far = unproject * vec4(vUv * 2. - 1., max(z, 1e-7), 1.); vec3 hit = far.xyz / far.w;
          vec4 ray = unproject * vec4(vUv * 2. - 1., .5, 1.); vec3 rd = normalize(ray.xyz / ray.w - eye);
          float wall = z <= 0. ? 1e6 : distance(hit, eye);
          float a = (layer.x - eye.y) / rd.y, b = (layer.y - eye.y) / rd.y; float t0 = max(0., min(a, b)), t1 = min(min(max(a, b), wall), 5200.);
          if(eye.y > layer.x && eye.y < layer.y) t0 = 0.;
          if(t1 > t0){
            const int N = 34; float jitter = fract(h3(vec3(gl_FragCoord.xy, sub)) + sub * .618); float s = max(dot(rd, uSunDir), 0.);
            float phase = .55 + 1.9 * pow(s, 6.) + .5 * pow(s, 24.); float through = 1.; vec3 glow = vec3(0.); float span = t1 - t0;
            for(int i = 0; i < N; i++){
              // Steps grow with distance: detail where the camera is, reach where it is not.
              float u0 = (float(i) + jitter) / float(N), d = t0 + span * u0 * u0, step_ = span * 2. * u0 / float(N);
              vec3 p = eye + rd * d; float m = dens(p, d < 900.); if(m <= .002) continue;
              float shade = dens(p + uSunDir * 26., false) + dens(p + uSunDir * 70., false) * 1.5; float h = (p.y - layer.x) / (layer.y - layer.x);
              vec3 light = sunLight * phase * exp(-shade * 2.1) * (1. - exp(-m * 5.)) + skyLight * (.45 + .75 * h);
              float haze = 1. - exp(-d * .00032); light = mix(light, mix(uHazeColor, uHazeSun, .75 * pow(s, 5.)), haze);
              float gone = exp(-m * layer.w * step_); glow += through * (1. - gone) * light; through *= gone; if(through < .01) break;
            }
            col = col * through + glow;
          }
          gl_FragColor = vec4(col * k, k);
        }`,
    }))
  }

  aim(camera: THREE.PerspectiveCamera, sub: number) {
    this.uniforms.unproject.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
    this.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld)
    this.uniforms.sub.value = sub
  }
}
