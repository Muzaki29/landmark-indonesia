import * as THREE from 'three'
import { Face } from '../engine/kit'
import { random } from '../engine/shared'
import { PAINT } from './build'
import { CASTLE, inCastle } from './castle'
import type { Visitor } from './folk'
import type { Extra } from './forest'
import { leaves, shape, type P, type Works } from './gothic'
import type { Surfaces } from './surfaces'

const W = PAINT.white, V = THREE.Vector3

/** The road in front of the square is wide enough for parked coaches: half its width, its eastern kerb and the far edge of the walkway, on the map. */
export const ROAD = { half: 6.6, kerb: 528, walk: 533.4 }

/** Outline of the paved square: narrow at the door, as wide as the front at the road. */
const SQUARE: P[] = [[-32.6, -31], [-26, -20.5], [-20.9, -14.1], [-12, -5.7], [-9.2, -3.6], [-6, -3.1], [-1, -3.1], [-1, 3.1], [-6, 3.1], [-9.2, 3.9], [-15, 8.3], [-18.5, 13], [-25, 21], [-32.6, 31]]
/** Balustrade from its curled end near the door to the far corner of the wall, for the right half. */
const RAIL: P[] = [[-4.3, 2.9], [-5.1, 3.15], [-5.75, 3.9], [-6.05, 5.1], [-6.1, 7.5], [-5.9, 10.5], [-5.4, 13.5], [-4.2, 16.5], [-2.2, 19.6], [0.4, 22.6], [3.4, 25.8], [6.6, 29]]

/** Square, walkway, balustrade, flagpole, planting and visitors in front of the castle. Everything is in the castle's own frame. */
export function court(k: Works, people: Visitor[], extra: Extra[]) {
  const flat = (mat: string, color: THREE.Color, ring: P[], up: number) => k.add(mat, new THREE.ShapeGeometry(new THREE.Shape(ring.map(([d, z]) => new THREE.Vector2(d, -z)))).rotateX(-Math.PI / 2), color, new THREE.Matrix4().makeTranslation(0, up, 0))
  flat('square', new THREE.Color(1, 1, 1), SQUARE, 0.055)
  // The walkway follows the road, which does not turn with the castle.
  const edge = (x: number, north: number): P => { const dx = (x - CASTLE.x) / CASTLE.scale, dn = (north - CASTLE.north) / CASTLE.scale, c = Math.cos(CASTLE.turn), s = Math.sin(CASTLE.turn); return [dx * c + dn * s, dx * s - dn * c] }
  flat('walk', new THREE.Color(0.105, 0.108, 0.106), [edge(ROAD.kerb + 0.15, 98), edge(ROAD.walk, 98), edge(ROAD.walk, -8), edge(ROAD.kerb + 0.15, -8)], 0.075)
  // A strip of ribbed tiles for people who cannot see.
  for (let n = -7.5; n < 97.5; n += 0.42) { const [d, z] = edge(ROAD.kerb + 2.9, n); k.box('white', new THREE.Color(0.24, 0.245, 0.24), d, 0.079, z, 0.36, 0.014, 0.36, -CASTLE.turn) }

  const pierce = (w: number, h: number) => [leaves(3, Math.min(w, h) * 0.33, 0, h * 0.47)]
  for (const s of [-1, 1]) {
    // Even steps along the curve, so that every slab has the same width.
    const curve = new THREE.CatmullRomCurve3(RAIL.map(([d, z]) => new V(d, 0, z * s))), length = curve.getLength(), n = Math.round(length / 0.56), pts = curve.getSpacedPoints(n)
    if (s < 0) pts.reverse()
    for (let i = 0; i < n; i++) {
      const f = new Face(k, pts[i], pts[i + 1]), l = f.length, c = f.at(l / 2, 0.5, 0.02), rim = new THREE.Shape().absarc(0, 0, 0.225, 0, Math.PI * 2, false)
      rim.holes.push(new THREE.Path().absarc(0, 0, 0.185, 0, Math.PI * 2, true))
      k.pierced(f, 0, l, 0.18, 0.78, 0.03, 1, pierce, 0.1).plate('white', W, rim, 0.035, c.x, 0.46, c.z, f.turn)
      f.panel('white', W, -0.02, l + 0.02, 0, 0.2, -0.13, 0.08).panel('white', W, -0.02, l + 0.02, 0.77, 0.83, -0.12, 0.08).panel('white', W, -0.02, l + 0.02, 0.83, 0.9, -0.16, 0.12)
      if (i % 5 === 0 || i === n - 1) { const p = i === n - 1 && s > 0 ? pts[n] : pts[i]; k.box('white', W, p.x, 0.5, p.z, 0.27, 1, 0.27, f.turn).box('white', W, p.x, 1.03, p.z, 0.36, 0.09, 0.36, f.turn).box('white', W, p.x, 0.08, p.z, 0.34, 0.18, 0.34, f.turn) }
    }
    // Round clipped shrubs at both ends, and low planting at the foot of the wall.
    const plant = (type: number, d: number, z: number, height: number) => { const [x, north] = inCastle(d, z); extra.push({ type, x, north, base: CASTLE.ground - 0.03, height }) }
    const rnd = random(s < 0 ? 71 : 72)
    for (const [d, z, h] of [[-7.6, 4.9, 1.15], [-7.5, 6.5, 1.05], [-8.6, 5.8, 0.8]]) plant(7, d, z * s, h)
    for (let z = 6; z < 20; z += 0.8) if (rnd() < 0.75) plant(rnd() < 0.5 ? 9 : 8, z < 14 ? -0.35 - rnd() * 0.5 : (z - 14) * 0.6 - 0.4 - rnd() * 0.5, z * s, 0.3 + rnd() * 0.4)
  }
  // Two young trees on the left lawn; large old trees frame the front.
  const tree = (type: number, d: number, z: number, height: number) => { const [x, north] = inCastle(d, z); extra.push({ type, x, north, base: CASTLE.ground, height: height * CASTLE.scale }) }
  tree(6, -16.3, -11.6, 2.7)
  tree(6, -17.5, -15.6, 2.5)
  tree(0, -4.5, 24, 18.6)
  tree(1, -9, 31, 15)
  tree(1, -8, -30, 14)
  tree(2, 3, -34, 15)
  for (const z of [-24, -17, -4.4, 0.4, 5.2, 17, 24]) for (let i = 0; i < 9; i++) tree(8, -32.35 + (i % 2) * 0.12, z + (i - 4) * 0.3, 0.1 + (i * 7 % 5) * 0.012)

  // Flagpole on the left lawn, without a flag, as in the photograph.
  k.drum('steel', PAINT.steel, -6.6, -8.8, 0.1, 6.2, 0.055, 0.045, 12).drum('steel', PAINT.steel, -6.6, -8.8, 6.1, 10.2, 0.036, 0.022, 10).box('paving', PAINT.grey, -6.6, 0.08, -8.8, 0.7, 0.24, 0.7)

  // Families in front of the door.
  const c = Math.cos(CASTLE.turn), s = Math.sin(CASTLE.turn), spot = (d: number, z: number) => { const [x, north] = inCastle(d, z); return new V(x, CASTLE.ground + 0.06, -north) }
  const face = (d: number, z: number) => Math.atan2(d * c + z * s, -d * s + z * c)
  const stand = (d: number, z: number, td: number, tz: number, tall?: number) => people.push({ pos: spot(d, z), turn: face(td - d, tz - z), pose: 'stand', tall })
  const walk = (a: P, b: P, speed: number, from: number, tall?: number) => people.push({ pos: spot(...a), turn: 0, pose: 'walk', path: [spot(...a), spot(...b)], speed, from, tall })
  stand(-13.2, 2.3, 0, 0.5)
  stand(-13.6, 3.1, 0, 0.5, 0.68)
  stand(-13, 3.9, -13.6, 3.1)
  stand(-10.5, -2.2, -14, -1.2)
  stand(-11.6, -1.5, -10.5, -2.2, 0.72)
  walk([-29, -13], [-6, -1], 0.95, 6, 1)
  walk([-29.4, -12.2], [-6.4, -0.2], 0.95, 6, 0.66)
  walk([-8, 1.4], [-30, 14], 0.85, 4, 0.98)
  walk([-8.3, 0.6], [-30.3, 13.2], 0.85, 4, 0.75)
  stand(-3, 2.1, -9, 3)
}

/** Paving of the square: overlapping fans of pink brick with maroon rims, laid in rings. */
export function courtMaterials(s: Surfaces) {
  const o = `vec2(${CASTLE.x.toFixed(3)}, ${(-CASTLE.north).toFixed(3)})`, c = Math.cos(CASTLE.turn).toFixed(5), n = Math.sin(CASTLE.turn).toFixed(5)
  return {
    steel: s.plain(0.35, 0.7),
    walk: s.material('granite', { size: 1.5, macro: 0.5, rough: 0.85, shine: 0.7 }),
    square: s.plain(0.42, 0, {
      shine: '1.',
      head: `
        float gSquare;
        /** Thin dark line at whole numbers of v; it fades out where it would be thinner than a pixel. */
        float seam(float v, float half_){ float w = fwidth(v), d = abs(fract(v - .5) - .5); return (1. - smoothstep(half_, half_ + w, d)) * clamp(1.4 - w * 2.2, 0., 1.); }`,
      color: `
        vec2 w0 = (vWp.xz - ${o}) / ${CASTLE.scale.toFixed(4)}, q = vec2(w0.x * ${c} - w0.y * ${n}, w0.x * ${n} + w0.y * ${c});
        const float RAD = 5.2, ROW = 3.5, GAP = 9.2;
        float far = 9., turn = 0., rimmed = 1.;
        for(int j = 4; j >= 0; j--){
          float r0 = floor((q.x + 34.) / ROW) - float(j), dz = r0 * ROW - 34., sh = mod(r0, 2.) * .5, i = floor(q.y / GAP - sh + .5);
          vec2 e = vec2(q.x - dz, q.y - (i + sh) * GAP); float l = length(e);
          if(far > 8. && l < RAD){ far = l; turn = atan(e.y, e.x); }
        }
        if(far > 8.) far = RAD - .5;
        rimmed = smoothstep(-.02, .02, far - RAD + 1.45);
        bool lane = q.x > -11.2 && abs(q.y) < 3.2;
        vec3 pink = vec3(.3, .2, .192), red = vec3(.1, .046, .042);
        float ringNo = floor(far / .2), per = floor(max(ringNo, 1.) * 11.4) / 6.2831853, tone = hash1(vec2(ringNo, floor(turn * per + ringNo * .5)));
        float joint = max(seam(far / .2, .022), seam(turn * per + ringNo * .5, .03) * .7);
        vec3 paveCol = mix(pink, red, rimmed);
        if(lane){
          // The path to the door is dark, with pale stepped crosses and a pale border.
          vec2 g = vec2(q.x / 2.2, q.y / 2.15), f = abs(fract(g) - .5), b = floor(f * 9.);
          float cross_ = step(b.x + b.y, 2.) + step(3., b.x) * step(b.y, .5) * .0;
          paveCol = mix(red, pink * 1.25, clamp(cross_, 0., 1.)); paveCol = mix(paveCol, pink, step(2.75, abs(q.y)));
          joint = max(seam(q.x / .2, .022), seam(q.y / .2, .022)); tone = hash1(floor(q / .2));
        }
        float wear = fbm(vWp.xz * .55), grime = fbm(vWp.xz * 2.6 + 7.);
        diffuseColor.rgb = paveCol * (.82 + .36 * tone) * (.72 + .55 * wear);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .042, .037), joint * .5);
        diffuseColor.rgb *= 1. - .35 * smoothstep(.5, .8, grime);
        gSquare = joint;`,
      rough: 'roughnessFactor = mix(.3, .62, smoothstep(.3, .75, fbm(vWp.xz * .8 + 3.))) + gSquare * .3;',
    }),
  }
}

/** Is a spot part of the castle or its square, where no wild plants grow? */
export function onCourt(x: number, north: number) {
  const dx = x - CASTLE.x, dn = north - CASTLE.north, d = dx * Math.cos(CASTLE.turn) + dn * Math.sin(CASTLE.turn), z = Math.abs(dx * Math.sin(CASTLE.turn) - dn * Math.cos(CASTLE.turn))
  return d > -48 && d < 40 && z < (d < -28 ? 60 : 30)
}
/** Round hall behind the castle: pale walls under a wide grey cone with a gilded tip. */
export function hall(k: Works) {
  const d = 56.5, z = -13.8
  const slate = new THREE.Color(0.12, 0.118, 0.122)
  // Standing seams run from the tip to the eaves.
  for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, p = (r: number, h: number) => new V(d + Math.sin(a) * r, h, z + Math.cos(a) * r); k.rod('paving', slate, p(19.1, 4.6), p(9.5, 7.03), 0.045, 4).rod('paving', slate, p(9.5, 7.03), p(2.2, 8.93), 0.045, 4) }
  k.drum('pale', PAINT.pale, d, z, 0, 4.6, 17, 17, 48).lathe('paving', slate, d, z, 4.4, [[17.2, -0.1], [19.2, 0], [19.1, 0.18], [9.5, 2.6], [2.2, 4.5], [2, 4.8]], 48)
  k.lathe('gold', PAINT.ochre, d, z, 9.15, [[2.1, 0], [2, 0.24], [0.9, 0.7], [0.8, 0.9], [1.05, 1.2], [0.35, 1.7], [0.05, 2.7]], 20)
  k.plate('pale', PAINT.pale, shape([[-1, 0], [1, 0], [1, 1], [-1, 1]]), 0.1, d - 17, 0, z, -Math.PI / 2)
}
