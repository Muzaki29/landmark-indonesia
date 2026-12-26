import * as THREE from 'three'
import { facingUp } from '../../film/src/engine/city'
import { extend } from '../../film/src/engine/shared'
import type { Pack } from './data'
import { BOWL } from './bowl'

/** Car parks, courts, pitches and squares, painted flat on the ground with their own markings. */
export function buildAreas(pack: Pack) {
  const s = pack.shorts('areas'), unit = pack.info.unit, pos: number[] = [], uv: number[] = [], kind: number[] = [], idx: number[] = []
  const add = (ring: THREE.Vector2[], code: number) => {
    // Local axes along the longest side, origin in the middle, plus the half size for the markings.
    let u = new THREE.Vector2(1, 0), best = 0
    ring.forEach((p, i) => { const d = ring[(i + 1) % ring.length].clone().sub(p); if (d.length() > best) { best = d.length(); u = d.normalize() } })
    const a = ring.map((p) => p.x * u.x + p.y * u.y), b = ring.map((p) => p.y * u.x - p.x * u.y)
    const ca = (Math.min(...a) + Math.max(...a)) / 2, cb = (Math.min(...b) + Math.max(...b)) / 2, ha = Math.max(...a) - ca, hb = Math.max(...b) - cb, base = pos.length / 3
    ring.forEach((p, i) => { pos.push(p.x, 0.05, p.y); uv.push(a[i] - ca, b[i] - cb, ha, hb); kind.push(code) })
    for (const t of facingUp(ring)) idx.push(base + t[0], base + t[1], base + t[2])
  }
  // The paved ring where people run around the main stadium.
  const steps = 96
  for (let i = 0; i <= steps; i++) {
    const t = i / steps * Math.PI * 2
    for (const k of [0.97, 1.12]) { const x = BOWL.x + Math.cos(t) * BOWL.ax * k, z = BOWL.z + Math.sin(t) * BOWL.az * k; pos.push(x, 0.05, z); uv.push(x, z, 999, 999); kind.push(7) }
    if (i) { const b = i * 2; idx.push(b - 2, b - 1, b, b, b - 1, b + 1) }
  }
  for (let i = 0; i < s.length;) {
    const code = s[i], n = s[i + 1], ring: THREE.Vector2[] = []
    i += 2
    for (let k = 0; k < n; k++, i += 2) ring.push(new THREE.Vector2(s[i] * unit, s[i + 1] * unit))
    add(ring, code)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 4))
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1))
  g.setIndex(idx)
  const material = extend(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.6 }), {
    vertexHead: 'attribute vec4 aUv; attribute float aKind; varying vec4 vA; varying float vK;', normal: 'objectNormal = vec3(0., 1., 0.);', vertex: 'vA = aUv; vK = aKind;',
    head: `varying vec4 vA; varying float vK; float shine = 0.;
      float stroke(float d, float half_, float px){ return (1. - smoothstep(half_, half_ + px, abs(d))) * min(1., half_ * 2.2 / px); }`,
    color: /* glsl */ `
      wn = vec3(0., 1., 0.); upward = 1.;
      float k = floor(vK + .5), px = max(fwidth(vA.x), fwidth(vA.y)) + 1e-4, n = fbm(vWp.xz * .3), f = fbm(vWp.xz * 1.9); vec2 p = vA.xy, h = vA.zw, a = abs(p); vec3 c; float line = 0.;
      float rim = min(h.x - a.x, h.y - a.y);
      if(k < 1.5){
        c = vec3(.085) * (.75 + .5 * n + .2 * f);
        // Bays in double rows with a driving lane between them.
        float row = mod(p.y + h.y, 16.), in_ = step(row, 10.4); line = max(stroke(mod(p.x, 2.5) - 1.25, .06, px) * in_, stroke(row - 5.2, .06, px)) * .8;
      } else if(k < 2.5){
        c = mod(floor(vWp.x * .013) + floor(vWp.z * .017), 2.) < .5 ? vec3(.055,.16,.105) : vec3(.06,.12,.24); vec3 out_ = vec3(.24,.085,.06);
        vec2 q = vec2(mod(p.x + 18.3, 36.6) - 18.3, mod(p.y + 8.6, 17.2) - 8.6); if(h.x < 18.) q = p; vec2 b = abs(q);
        float inside = step(b.x, 11.9) * step(b.y, 5.5); c = mix(out_, c, inside) * (.85 + .25 * n);
        line = max(max(stroke(b.y - 5.45, .05, px) * step(b.x, 11.9), stroke(b.x - 11.85, .05, px) * step(b.y, 5.5)), max(stroke(b.y - 4.1, .05, px) * step(b.x, 11.9), stroke(b.x - 6.4, .05, px) * step(b.y, 4.1)));
      } else if(k < 3.5){
        c = mod(floor(vWp.x * .021) + floor(vWp.z * .019), 3.) < 1. ? vec3(.23,.085,.055) : vec3(.06,.13,.21); c *= .85 + .3 * n;
        line = max(stroke(rim - .7, .05, px), max(stroke(a.x, .05, px), stroke(length(p) - 1.8, .05, px)));
      } else if(k < 4.5){
        c = mix(vec3(.060,.135,.035), vec3(.088,.178,.048), step(.5, fract(p.x / 11.))) * (.75 + .5 * n);
        vec2 m = min(h - 2.5, vec2(52.5, 34.)); line = max(max(stroke(a.x - m.x, .07, px) * step(a.y, m.y), stroke(a.y - m.y, .07, px) * step(a.x, m.x)), max(stroke(p.x, .07, px) * step(a.y, m.y), stroke(length(p) - 9.15, .07, px)));
        line = max(line, max(stroke(a.x - m.x + 16.5, .07, px) * step(a.y, 20.15), stroke(a.y - 20.15, .07, px) * step(m.x - 16.5, a.x) * step(a.x, m.x)));
      } else if(k < 5.5){
        vec2 m = min(h - 3., vec2(45.7, 27.5)); c = a.x < m.x && a.y < m.y ? vec3(.045,.13,.27) : vec3(.05,.15,.075); c *= .9 + .2 * n;
        line = max(max(stroke(a.x - m.x, .08, px) * step(a.y, m.y), stroke(a.y - m.y, .08, px) * step(a.x, m.x)), max(stroke(p.x, .06, px) * step(a.y, m.y), stroke(a.x - 22.9, .06, px) * step(a.y, m.y)));
      } else if(k < 6.5){
        vec2 q = p + h * .55; float d = length(q); c = vec3(.075,.155,.04) * (.75 + .5 * n);
        float dirt = max(step(d, 30.) - step(max(abs(q.x + q.y), abs(q.x - q.y)) * .7071, 13.), 0.); c = mix(c, vec3(.33,.19,.11) * (.8 + .4 * n), dirt);
      } else if(k < 7.5){
        vec2 q = vWp.xz / .6, j = abs(fract(q) - .5); float e = max(fwidth(q.x), fwidth(q.y));
        c = vec3(.30,.285,.265) * (.72 + .45 * n + .15 * f) * (1. - .25 * smoothstep(.42, .5, max(j.x, j.y)) * (1. - smoothstep(.2, .7, e)));
      } else { c = vec3(.03,.22,.30); shine = 1.; }
      diffuseColor.rgb = mix(c, vec3(.62), line * .85);`,
    bump: 'normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);',
    rough: 'roughnessFactor = mix(roughnessFactor, .3, shine);',
  })
  material.depthWrite = false
  const mesh = new THREE.Mesh(g, material)
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.renderOrder = -8.4
  mesh.name = 'lapangan'
  return mesh
}
