import * as THREE from 'three'
import { random } from '../engine/shared'
import { AIR, L } from './light'

/** One nozzle. Angles are in radians, lengths in metres, speeds in metres per second. */
export interface Jet {
  pos: THREE.Vector3
  /** speed at full power; 13 reaches about 8 metres */
  speed: number
  /** leaning away from upright, towards the direction `way` (0 east, π/2 north) */
  lean?: number
  way?: number
  /** the nozzle swings by this angle in the direction of `way` */
  swing?: number
  /** swings per second, and where in the swing it starts, 0..1 */
  beat?: number
  phase?: number
  /** power falls to this share between bursts, and the number of bursts per second */
  low?: number
  pulse?: number
  /** how far drops stray from the stream, as a share of their speed */
  spread?: number
  drops?: number
  /** half width in metres of a puff of drops as it leaves the nozzle */
  size?: number
  /** share of the water that turns into fine spray and drifts away with the wind */
  mist?: number
  /** 1 for a foaming stream that sputters, near 0 for a smooth one */
  rough?: number
  /** colour of the lamp under the nozzle; nothing for plain water */
  lamp?: THREE.Color
}

const DRAG = 0.16

/**
 * Water that is thrown up as many small puffs of drops. Each starts at its own
 * moment, with the power and direction that its nozzle had right then, so
 * waves and bursts climb the way they do in a real fountain. All positions
 * follow from the time alone; frames can be drawn in any order.
 */
export function buildJets(jets: Jet[], level: number, seed = 5) {
  const rnd = random(seed), n = jets.reduce((a, j) => a + (j.drops ?? 4000), 0)
  const from = new Float32Array(n * 3), aim = new Float32Array(n * 4), beat = new Float32Array(n * 4), drop = new Float32Array(n * 4), more = new Float32Array(n * 4), lamp = new Float32Array(n * 4)
  // Rounder than evenly spread: most drops stay in the core of the stream.
  const bell = () => (rnd() + rnd() + rnd() - 1.5) / 0.75
  let i = 0
  for (const j of jets) {
    const rise = j.speed / 9.81, spread = j.spread ?? 0.03, mist = j.mist ?? 0.16
    for (let d = 0; d < (j.drops ?? 4000); d++, i++) {
      const kind = rnd(), fine = kind < mist, stray = !fine && kind < mist + 0.24
      // Fine spray leaves the stream near its top and then sinks slowly.
      const leave = fine ? rise * (0.35 + rnd() * 1.1) : 0
      j.pos.toArray(from, i * 3)
      aim.set([j.speed * (1 + bell() * 0.022), j.lean ?? 0, j.way ?? 0, j.swing ?? 0], i * 4)
      beat.set([j.beat ?? 0, j.phase ?? 0, j.low ?? 1, j.pulse ?? 0], i * 4)
      const wide = spread * (stray ? 2.2 : fine ? 1.6 : 1)
      drop.set([rnd(), bell() * wide, bell() * wide, (j.size ?? 0.05) * (0.6 + rnd() * 0.9) * (fine ? 3.4 : stray ? 0.6 : 1)], i * 4)
      more.set([fine ? leave + 1.6 + rnd() * 2.4 : rise * 2.15, fine ? 0.05 : stray ? 0.6 : 1, rnd(), leave], i * 4)
      ;(j.lamp ?? new THREE.Color(0, 0, 0)).toArray(lamp, i * 4)
      lamp[i * 4 + 3] = j.rough ?? 1
    }
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const add = (name: string, data: Float32Array, size: number) => g.setAttribute(name, new THREE.InstancedBufferAttribute(data, size))
  add('aFrom', from, 3); add('aAim', aim, 4); add('aBeat', beat, 4); add('aDrop', drop, 4); add('aMore', more, 4); add('aLamp', lamp, 4)
  g.instanceCount = n

  const own = { uAlpha: { value: 0.34 }, uLevel: { value: level }, uFade: { value: 7 }, uWind: { value: new THREE.Vector3(-0.9, 0, 0.25) } }
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...L, ...own },
    vertexShader: `attribute vec3 aFrom; attribute vec4 aAim, aBeat, aDrop, aMore, aLamp; uniform float uTime, uLevel; uniform vec3 uWind; varying vec2 vQ; varying vec3 vWp, vLamp; varying float vA;
      float h1(float x){ return fract(sin(x * 91.345) * 47453.5453); }
      /** Smooth wobble between -.5 and .5. */
      float wobble(float t, float s){ float i = floor(t), f = fract(t); return mix(h1(i + s), h1(i + 1. + s), f * f * (3. - 2. * f)) - .5; }
      void main(){
        float life = aMore.x, age = fract(uTime / life + aDrop.x) * life, born = uTime - age, leave = aMore.w, own = aBeat.y * 57.3 + aFrom.x * .73 + aFrom.z * 1.31;
        // What the nozzle did when this water left it; air in the pipe makes it come in puffs.
        float swing = aAim.y + aAim.w * sin(6.2831853 * (born * aBeat.x + aBeat.y));
        float power = mix(1., aBeat.z, .5 + .5 * sin(6.2831853 * (born * aBeat.w + aBeat.y * 1.7))) * (1. + aLamp.w * (.1 * wobble(born * 9., own) + .05 * wobble(born * 23., own + 9.)));
        vec3 side = vec3(cos(aAim.z), 0., -sin(aAim.z)), across = vec3(-side.z, 0., side.x);
        vec3 v = (vec3(0., cos(swing), 0.) + side * (sin(swing) + aDrop.y + aLamp.w * .03 * wobble(born * 7., own + 31.)) + across * (aDrop.z + aLamp.w * .03 * wobble(born * 7., own + 67.))) * aAim.x * power;
        float fly = leave > 0. ? min(age, leave) : age, late = age - fly, e = exp(-${DRAG.toFixed(2)} * fly), f = (1. - e) / ${DRAG.toFixed(2)};
        vec3 p = aFrom + v * f, speed = v * e - vec3(0., 9.81 * f, 0.); p.y -= 9.81 * (fly - f) / ${DRAG.toFixed(2)};
        if(late > 0.){ vec3 drift = uWind * (.5 + aMore.z) + vec3(.5 * wobble(born * .9, own), -.7 - 1.1 * aMore.z, .5 * wobble(born * .9, own + 5.)); p += drift * late + speed * .16 * (1. - exp(-late * 6.)); speed = mix(drift, speed, exp(-late * 6.)); }
        // The stream is solid at the nozzle and breaks into ever wider spray.
        float open = smoothstep(0., 1.5, age), wide = aDrop.w * (.5 + 1.7 * open) * (leave > 0. ? .4 + late * 1.1 : 1.), thin = mix(1.5, .3, open) * aMore.y * (leave > 0. ? smoothstep(0., .25, late) * (1. - smoothstep(life - 1.4, life, age)) : 1.);
        vec4 c = viewMatrix * vec4(p, 1.); vec2 run = (viewMatrix * vec4(speed, 0.)).xy; float pace = length(run); run = pace > .001 ? run / pace : vec2(0., 1.);
        // Within the time the shutter is open the water draws a short line.
        float len = wide + pace * .009; vec2 o = run * position.y * len + vec2(-run.y, run.x) * position.x * wide;
        vA = p.y < uLevel ? 0. : thin * wide / len; vQ = position.xy; vLamp = aLamp.rgb;
        c.xy += o * step(1e-4, vA);
        vWp = p + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * o.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * o.y;
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: `uniform vec3 uFill, uSunLight, uSunDir; uniform float uLamps, uAlpha, uLevel, uFade, uMirror; varying vec2 vQ; varying vec3 vWp, vLamp; varying float vA;
      ${AIR}
      void main(){
        float r = dot(vQ, vQ); if(r > 1. || vA <= 0. || (uMirror > .5 && vWp.y < uLevel)) discard;
        float a = min(uAlpha * vA, .95) * (1. - r) * (1. - r); vec3 d = normalize(vWp - cameraPosition);
        // Drops scatter the whole sky, and most of all the part of it that stands behind them.
        vec3 sky = uFill / .16 * .62 + texture2D(uSkySoft, skyUv(normalize(vec3(d.x, abs(d.y) + .08, d.z)))).rgb * .3;
        float c = dot(d, uSunDir); vec3 sun = uSunLight * (.055 + .5 * pow(max(c, 0.), 24.));
        vec3 light = sky + sun + vLamp * uLamps * (.16 + .84 * exp(-max(vWp.y - uLevel, 0.) / uFade));
        gl_FragColor = vec4(throughAir(light, vWp) * a, a);
      }`,
  })
  const mesh = new THREE.Mesh(g, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return { mesh, set: own }
}
