import * as THREE from 'three'
import { facingUp } from '../../film/src/engine/city'
import { extend } from '../../film/src/engine/shared'
import { AISLE, BOWL, CHAIR, LEVEL, ROUND, ROWS, STAGE, STAIRS, TIER, ground, onBowl, outline } from './bowl'
import { ROOM, STAGE_LIGHT } from './glow'
import { CATS, SECTIONS, type CatId } from './seats'
import { buildStage } from './show'

/** `uCat` 1 paints the ticket categories; `uPick` is the chosen one: category, section, angle, half width. -1 means none. */
export const CHOICE = { uCat: { value: 0 }, uPick: { value: new THREE.Vector4(-1, -1, 0, 0) } }
export const CAT_INDEX = Object.fromEntries(CATS.map((c, i) => [c.id, i])) as Record<CatId, number>

class Shell {
  pos: number[] = []
  uv: number[] = []
  kin: number[] = []
  idx: number[] = []

  /** Sweep a cross-section of [k, height] points around the ellipse. */
  sweep(section: [number, number][], kind: number, steps = 192) {
    for (let j = 1; j < section.length; j++) {
      const [k0, y0] = section[j - 1], [k1, y1] = section[j], base = this.pos.length / 3
      for (let i = 0; i <= steps; i++) {
        const a = i / steps * Math.PI * 2
        this.pos.push(...onBowl(k0, a, y0), ...onBowl(k1, a, y1))
        this.uv.push(i / steps, k0, i / steps, k1)
        this.kin.push(kind, y0, kind, y1)
        if (i) { const b = base + i * 2; this.idx.push(b - 2, b, b - 1, b, b + 1, b - 1) }
      }
    }
  }

  floor(k: number, y: number, kind: number, steps = 96) {
    const c = this.pos.length / 3
    this.pos.push(BOWL.x, y, BOWL.z); this.uv.push(0, 0); this.kin.push(kind, y)
    for (let i = 0; i <= steps; i++) {
      const a = i / steps * Math.PI * 2
      this.pos.push(...onBowl(k, a, y)); this.uv.push(i / steps, k); this.kin.push(kind, y)
      if (i) this.idx.push(c, c + i + 1, c + i)
    }
  }

  /** A low block with its own outline, such as the stage or a group of chairs. */
  block(ring: THREE.Vector2[], y0: number, y1: number, kind: number) {
    const put = (x: number, y: number, z: number) => { this.pos.push(x, y, z); this.uv.push(0, 0); this.kin.push(kind, y); return this.pos.length / 3 - 1 }
    const top = ring.map((p) => put(p.x, y1, p.y))
    for (const t of facingUp(ring)) this.idx.push(top[t[0]], top[t[1]], top[t[2]])
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], a = put(p.x, y0, p.y), b = put(q.x, y0, q.y), c = put(q.x, y1, q.y), d = put(p.x, y1, p.y)
      this.idx.push(a, c, b, a, d, c)
    })
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.kin, 2))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    return g
  }
}

/** 10 to 13 are VIP A to D, 14 to 17 are Platinum Floor A to D. */
const PART = { Roof: 0, Under: 1, Wall: 2, Slab: 3, Seats: 4, Field: 5, Column: 6, Edge: 7, Stage: 8, Doors: 9, Section: 10 } as const

/** Steps of a stand, from the top row down to the front. */
function steps(stand: keyof typeof ROWS) {
  const [k0, y0, k1, y1] = TIER[stand], n = ROWS[stand], k = (i: number) => k0 + i / n * (k1 - k0), y = (i: number) => y0 + i / n * (y1 - y0), out: [number, number][] = [[k1, y1]]
  for (let i = n - 1; i >= 0; i--) out.push([k(i + 1), y(i)], [k(i), y(i)])
  return out
}

/** Pitch, running track and apron, in metres from the centre `q`; the long side runs north to south. */
const FIELD = /* glsl */ `
vec3 athletics(vec2 q, float grime){
  vec2 p = abs(q); vec2 r = max(p - vec2(8., 42.), 0.); float d = length(r) - 36.;
  vec3 grass = mix(vec3(.055,.125,.03), vec3(.085,.175,.045), step(.5, fract(q.y / 11.6))) * (.8 + .45 * grime);
  vec3 track = vec3(.30,.085,.055) * (.85 + .3 * grime); float lane = fract(d / 1.22), pl = fwidth(d / 1.22);
  track = mix(track, vec3(.62), (1. - smoothstep(.03, .06 + pl, min(lane, 1. - lane))) * (1. - smoothstep(.3, 1., pl)));
  vec3 c = d < 0. ? grass : d < 9.8 ? track : vec3(.28,.27,.26) * (.8 + .4 * grime);
  float px = max(fwidth(q.x), fwidth(q.y)); vec2 e = abs(p - vec2(34., 52.5)); float line = 0.;
  if(p.x < 34.2 && p.y < 52.7){
    line = max(1. - smoothstep(.08, .1 + px, e.x), 1. - smoothstep(.08, .1 + px, e.y));
    line = max(line, max(1. - smoothstep(.08, .1 + px, p.y), 1. - smoothstep(.08, .1 + px, abs(length(q) - 9.15))));
    if(p.y > 36.) line = max(line, 1. - smoothstep(.08, .1 + px, abs(p.x - 20.15))); if(p.x < 20.15) line = max(line, 1. - smoothstep(.08, .1 + px, abs(p.y - 36.)));
  }
  return mix(c, vec3(.7), line * .85 * min(1., .22 / px));
}`

/** Red carpet between the blocks of chairs, with a little pile and dust. */
const CARPET = 'vec3 carpet(vec2 p){ return mix(vec3(.36,.018,.016), vec3(.19,.014,.014), uShow * uSeat) * (.7 + .5 * vnoise(p * 6.)) * (.85 + .3 * fbm(p * .7)); }'

const COLOR = /* glsl */ `
  float part = floor(vPart.x + .5), ang = vUv2.x, k = vUv2.y; vec3 c = vec3(.5); purple = 0.; warm = 0.; paintCat = 0.;
  float grime = fbm(vWp.xz * .21 + vWp.y * .3); float cat = -1., section = -1., theta = mod(180. - ang * 360., 360.);
  vec2 q = vWp.xz - vec2(${BOWL.x.toFixed(1)}, ${BOWL.z.toFixed(1)});
  if(part < .5){
    // Sheet-metal roof: fine seams, a heavier rib above every truss, and skylights near the opening.
    float seam = fract(ang * 768.), rib = fract(ang * 96.), px = fwidth(ang * 768.), ps = fwidth(ang * 96.);
    c = vec3(.52,.53,.53) * (.86 + .26 * grime);
    c *= 1. - .22 * (1. - smoothstep(.0, .16 + px, min(seam, 1. - seam))) * (1. - smoothstep(.3, .9, px));
    c *= 1. - .3 * (1. - smoothstep(.0, .035 + ps, min(rib, 1. - rib))) * (1. - smoothstep(.2, .8, ps));
    float hoop = fract(k * 26.); c *= 1. - .12 * (1. - smoothstep(0., .1, min(hoop, 1. - hoop)));
    float sky = step(.565, k) * step(k, .60) * step(.12, rib) * step(rib, .88); c = mix(c, vec3(.30,.36,.40), sky * .7);
    purple = .10 * smoothstep(.72, .52, k);
  } else if(part < 1.5){ c = vec3(.24) * (.8 + .4 * grime); float t = fract(ang * 96.); c *= 1. - .5 * (1. - smoothstep(0., .08, min(t, 1. - t))); purple = .55 * smoothstep(.95, .55, k); }
  else if(part < 2.5){
    // Set-back wall behind the columns: concourses with lit openings.
    float fl = fract(vWp.y / 6.2), bay = fract(ang * 192.); float open = step(.2, fl) * step(fl, .74) * step(.08, bay) * step(bay, .92);
    c = mix(vec3(.42,.40,.37), vec3(.05,.05,.055), open) * (.75 + .4 * grime); warm = open * .8;
  } else if(part < 3.5){ c = vec3(.46,.45,.42) * (.7 + .5 * grime); }
  else if(part < 4.5){
    // Concrete steps with rows of seats in red, white and grey, cut by stairs.
    bool rise = wn.y < .5; float r = k < .71 ? (k - ${TIER.lower[0]}) * ${(ROWS.lower / (TIER.lower[2] - TIER.lower[0])).toFixed(3)} : (k - ${TIER.upper[0]}) * ${(ROWS.upper / (TIER.upper[2] - TIER.upper[0])).toFixed(3)};
    float rows = floor(r - (rise ? .02 : 0.)), f = rise ? 1. : fract(r), px = fwidth(r), stair = abs(fract(ang * ${STAIRS[0]}.) - .5), mid = k < .71 ? ${TIER.lower[0]} + (rows + .5) * ${((TIER.lower[2] - TIER.lower[0]) / ROWS.lower).toFixed(6)} : ${TIER.upper[0].toFixed(2)} + (rows + .5) * ${((TIER.upper[2] - TIER.upper[0]) / ROWS.upper).toFixed(6)};
    // As many seats as rowSeats() in bowl.ts puts on this row.
    float n = floor(${(Math.PI * 2 * (BOWL.ax + BOWL.az + 3.2 / 0.46)).toFixed(3)} * mid - ${(Math.PI * 2 * 3.2 / 0.46).toFixed(3)}); float fine = 1. - smoothstep(.25, .8, px);
    float i = ang * n, h = hash1(vec2(floor(i), rows + (k < .71 ? 0. : 40.))); float wave = sin(ang * 50.3 + k * 38.) * .5 + .5;
    vec3 seat = h < .25 + .55 * wave ? vec3(.42,.035,.03) : h < .82 ? vec3(.60,.59,.57) : vec3(.20,.20,.21), stone = vec3(.36,.35,.33) * (.72 + .5 * grime);
    seat = mix(vec3(.40,.19,.18), seat, 1. - smoothstep(.4, 1.4, fwidth(i)));
    // Seen from close by, the gaps between seats and the walkway in front of each row appear.
    float gap = mix(1., step(.07, fract(i)) * step(fract(i), .93), 1. - smoothstep(.2, .6, fwidth(i))), pan = rise ? 1. : smoothstep(.30, .36, f);
    c = mix(stone, seat, mix(.8, pan * gap, fine));
    vec3 people = mix(vec3(.05,.045,.05), mix(vec3(.30,.16,.40), vec3(.42,.38,.40), hash1(vec2(floor(i), rows + 9.))), step(.45, h));
    c = mix(c, people, .72 * uFull * (1. - uSeat));
    // Next to the seat real chairs stand on bare steps; under a crowd it is dark.
    if(uSeat > .5){ c = mix(stone * (rise ? .8 : 1.), c, smoothstep(uNear - 1., uNear + 1., away(vWp))); c *= 1. - .55 * uFull; }
    cat = k < ${TIER.platinum} ? 2. : k < .71 ? 3. : k < ${TIER.cat2} ? 4. : 5.;
    float walk = 1. - smoothstep(${(STAIRS[1] - 0.008).toFixed(3)}, ${STAIRS[1].toFixed(3)}, stair), shadeRow = 1. - .35 * fine * (rise ? 1. : 0.);
    // Two smaller steps per row on the stairs, with a pale edge.
    vec3 way = vec3(.46,.45,.42) * (.75 + .45 * grime) * (rise ? .7 : 1.); way = mix(way, vec3(.72,.66,.30), (1. - smoothstep(.05, .08, abs(fract(f * 2.) - .04))) * (1. - smoothstep(.04, .2, px)) * .7);
    c *= shadeRow; c = mix(c, way, walk);
    purple = .85; paintCat = mix(1., .82 + .18 * shadeRow, fine) * mix(1., .72, walk);
    float edge = max(fwidth(k), .0006), zone = abs(fract(theta / 30. + .5) - .5) * 30., pz = fwidth(ang * 360.);
    paintLine = max(1. - smoothstep(edge, edge * 2., min(abs(k - ${TIER.platinum}), abs(k - ${TIER.cat2}))), (1. - smoothstep(.12 + pz, .16 + pz * 2., zone)) * .8);
  } else if(part < 5.5){
    c = athletics(q, grime);
    // Protective floor under the stage and the chairs.
    float cover = 1. - smoothstep(-.4, .4, max(abs(q.y) / 76. , max(abs(q.x) / 54., length(q / vec2(66., 84.)))) * 40. - 40.);
    vec2 tile = abs(fract(q / 2.4) - .5); c = mix(c, vec3(.115,.12,.13) * (.75 + .45 * grime) * (1. - .3 * smoothstep(.46, .5, max(tile.x, tile.y)) * (1. - smoothstep(.2, .7, fwidth(q.x / 2.4)))), cover);
    c = mix(c, carpet(vWp.xz), cover); purple = .10;
  } else if(part < 6.5){ c = vec3(.60,.58,.54) * (.7 + .5 * grime) * (.8 + .2 * smoothstep(0., 9., vWp.y)); purple = .12 * smoothstep(2., 26., vWp.y); }
  else if(part < 7.5){ c = vec3(.66,.66,.65) * (.85 + .3 * grime); purple = .30; }
  else if(part < 8.5){
    // Black stage in the round: a disc with thin rings of light, and dark red runways to the corners of the pitch.
    vec2 g = abs(fract(q / 1.5) - .5); float seam = smoothstep(.46, .5, max(g.x, g.y)) * (1. - smoothstep(.2, .7, fwidth(q.x / 1.5))), far = length(q);
    c = vec3(.022,.022,.026) * (1. + .9 * seam); stage = smoothstep(2.35, 2.4, vWp.y) * step(.5, wn.y); purple = 0.;
    vec2 p = abs(q); float side = dot(p - vec2(25.2, 36.6), normalize(vec2(-19.9, 14.2))), run = dot(p, normalize(vec2(14.2, 19.9)));
    if(stage > .5 && far > ${ROUND}.2) c = mix(c, carpet(vWp.xz) * .5, (1. - smoothstep(1.5, 1.62, abs(side))) * step(24., run));
  } else if(part < 9.5){
    // Between the stands: doors to the concourse, with light behind them.
    float bay = abs(fract(ang * 48.) - .5) * 15.4, up = vWp.y - 13.6; c = vec3(.40,.39,.37) * (.65 + .5 * grime); c = mix(c, vec3(.34,.04,.035), step(2.3, up));
    float open = (1. - smoothstep(1.15, 1.2, bay)) * step(up, 2.2); c = mix(c, vec3(.05,.045,.04), open); warm = open * .7; purple = .1;
  } else {
    float id = part - 10.; cat = id < 3.5 ? 0. : 1.; section = mod(id, 4.);
    // Chairs in rows that face the stage.
    bool ns = section == 1. || section == 3.; float across = ns ? q.y : q.x, along = ns ? q.x : q.y; vec2 seat = vec2(along / ${CHAIR[0]}, across / ${CHAIR[1]}), w = fwidth(seat);
    float near = 1. - smoothstep(.3, .9, max(w.x, w.y)); vec2 f = fract(seat); float chair = step(.12, f.x) * step(f.x, .88) * step(.18, f.y) * step(f.y, .72);
    float h = hash1(floor(seat)); vec3 person = h < .3 ? vec3(.05,.045,.05) : h < .7 ? vec3(.26,.15,.36) : vec3(.42,.38,.40);
    vec3 one = mix(vec3(.085,.085,.095), person, .8 * uFull); float aisle = step(${AISLE[1]}., mod(floor(seat.x), ${AISLE[0]}.));
    vec3 deck = vec3(.115,.12,.13) * (.75 + .45 * grime); float solid = uSeat > .5 ? smoothstep(uNear - 1., uNear + 1., away(vWp)) : 1.;
    c = mix(deck, one, mix(.52, chair, near) * solid); if(uSeat > .5) c *= 1. - .4 * uFull; c = mix(c, carpet(vWp.xz), aisle); purple = .5; paintCat = mix(.88, .72 + .28 * chair, near) * (1. - .3 * aisle);
  }
  diffuseColor.rgb = c;
  if(uCat > 0. && cat >= 0.){
    float width = uPick.w, away = abs(mod(theta - uPick.z + 180., 360.) - 180.);
    bool any = uPick.x < -.5, mine = abs(cat - uPick.x) < .5 && (section < 0. ? width <= 0. || away <= width : uPick.y < -.5 || abs(section - uPick.y) < .5);
    vec3 tone = uTone[int(cat + .5)] * paintCat; tone = mix(tone, vec3(.9), paintLine * .75);
    chosen = !any && mine ? 1. : 0.; tone = any || mine ? tone : mix(vec3(dot(tone, vec3(.3,.6,.1))), tone, .35) * .38;
    diffuseColor.rgb = mix(c, tone, uCat); purple *= 1. - uCat; lifted = uCat * (any ? .55 : mine ? 1. : .14);
  }
  purple *= 1. - .8 * uCat;`

const material = () => extend(new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.7 }), {
  vertexHead: 'attribute vec2 aPart; varying vec2 vPart, vUv2;', vertex: 'vPart = aPart; vUv2 = uv;',
  uniforms: { ...ROOM, ...CHOICE, uTone: { value: CATS.map((c) => new THREE.Color(c.color)) } },
  head: `varying vec2 vPart, vUv2; uniform float uCat; uniform vec4 uPick; uniform vec3 uTone[6]; float purple = 0., warm = 0., paintCat = 0., paintLine = 0., stage = 0., lifted = 0., chosen = 0.;\n${STAGE_LIGHT}\n${FIELD}\n${CARPET}`,
  color: COLOR,
  rough: 'roughnessFactor = part < .5 ? .42 : part > 7.5 && part < 8.5 ? .22 : .85;',
  glow: /* glsl */ `
    totalEmissiveRadiance += vec3(1., .74, .42) * warm * uWindows * .55;
    float wave = .75 + .25 * sin(ang * 18.85 + uTime * 1.3);
    totalEmissiveRadiance += vec3(.36, .10, .92) * purple * wave * uShow * uLamp * (part > 3.5 && part < 5.5 || part > 9.5 ? .30 : .8) * (1. - .93 * uSeat);
    totalEmissiveRadiance += diffuseColor.rgb * stageLight(vWp, wn) * (1. - uCat);
    if(stage > .5){
      float r = length(q), px = fwidth(r) + .02, a = min(abs(r - 6.6), min(abs(r - 12.2), abs(r - 17.6)));
      vec3 beam = r < 9. ? vec3(1.,.86,.80) : vec3(1.,.09,.07); totalEmissiveRadiance += beam * ((1. - smoothstep(.09, .09 + px, a)) * mix(3.4, 2.1, uSeat) + .30 * exp(-a * 1.5)) * step(r, 18.6) * uScreen * mix(.35, 1., uShow) * (1. - .85 * uCat);
    }
    totalEmissiveRadiance += diffuseColor.rgb * lifted * mix(.12, .8, uLamp);`,
  final: 'gl_FragColor.rgb = smoke(gl_FragColor.rgb, vWp);',
})

export interface Stadium { group: THREE.Group; roof: THREE.Mesh }

export function buildStadium(): Stadium {
  const s = new Shell(), top = new Shell()
  // Roof: outer edge, rising to the ring truss, back under to the outer edge. It is its own piece, so it can be lifted off.
  top.sweep([[0.995, 28.6], [0.93, 32.4], [0.82, 35.6], [0.7, 37.4], [0.56, 38.2]], PART.Roof, 288)
  top.sweep([[0.56, 38.2], [0.54, 37.2], [0.54, 34.6]], PART.Edge)
  top.sweep([[0.54, 34.6], [0.7, 33], [0.86, 30], [0.995, 26.2]], PART.Under)
  top.sweep([[0.995, 26.2], [1, 27.4], [0.995, 28.6]], PART.Edge)
  // Outside: the wall, three open galleries and the plinth.
  s.sweep([[0.87, 27.5], [0.87, 0]], PART.Wall)
  for (const y of [6.4, 12.6, 18.8]) s.sweep([[0.865, y + 0.9], [0.935, y + 0.9], [0.935, y], [0.865, y]], PART.Slab)
  s.sweep([[0.87, 1.6], [0.99, 1.6], [1.0, 0]], PART.Slab)
  // Inside: upper stand, the walkway wall, lower stand, moat wall and floor.
  s.sweep([[0.87, 28.3], [0.86, 28.3], [0.86, 27.5]], PART.Slab)
  s.sweep(steps('upper'), PART.Seats)
  s.sweep([[0.72, 16.4], [0.72, 17.35], [0.7185, 17.35], [0.7185, 16.1], [0.72, 16.1]], PART.Slab)
  s.sweep([[0.72, 16.1], [0.72, 13.6]], PART.Doors)
  s.sweep([[0.72, 13.6], [0.7, 13.6]], PART.Slab)
  s.sweep(steps('lower'), PART.Seats)
  s.sweep([[0.545, 3.4], [0.545, 4.3], [0.5435, 4.3], [0.5435, 0.6]], PART.Slab)
  s.floor(0.5435, 0.6, PART.Field)
  SECTIONS.forEach((id, i) => { s.block(outline('vip', id), 0.6, LEVEL.pitch, PART.Section + i); s.block(outline('floor', id), 0.6, LEVEL.pitch, PART.Section + 4 + i) })
  s.block(ground(STAGE), 0.6, LEVEL.deck, PART.Stage)
  const disc = Array.from({ length: 72 }, (_, i) => new THREE.Vector2(BOWL.x + Math.cos(i / 72 * Math.PI * 2) * ROUND, BOWL.z + Math.sin(i / 72 * Math.PI * 2) * ROUND))
  s.block(disc, LEVEL.deck - 0.4, LEVEL.round, PART.Stage)

  const skin = material(), group = new THREE.Group(), shell = new THREE.Mesh(s.geometry(), skin), roof = new THREE.Mesh(top.geometry(), skin)
  for (const m of [shell, roof]) { m.castShadow = m.receiveShadow = true; group.add(m) }

  // Slanted columns that carry the roof, two metres thick at the foot.
  const n = 96, shape = new THREE.BoxGeometry(1, 1, 1), part = new Float32Array(shape.attributes.position.count * 2).map((_, i) => i % 2 ? 0 : PART.Column)
  shape.setAttribute('aPart', new THREE.BufferAttribute(part, 2))
  const columns = new THREE.InstancedMesh(shape, skin, n * 2), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < n; i++) for (const [j, k0, k1, y0, y1, w, d] of [[0, 0.905, 0.985, 1.6, 27, 0.9, 2.6], [1, 0.9, 0.875, 1.6, 26, 0.7, 1.4]]) {
    const a = (i + 0.5) / n * Math.PI * 2, p = new THREE.Vector3(...onBowl(k0, a, y0)), r = new THREE.Vector3(...onBowl(k1, a, y1)), dir = r.clone().sub(p), l = dir.length()
    const turn = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(Math.cos(a), Math.sin(a)))
    q.setFromUnitVectors(up, dir.normalize()).multiply(turn)
    columns.setMatrixAt(i * 2 + j, m.compose(p.add(r).multiplyScalar(0.5), q, new THREE.Vector3(w, l, d)))
  }
  columns.castShadow = columns.receiveShadow = true
  columns.frustumCulled = false
  group.add(columns, buildStage())
  group.name = 'stadion'
  return { group, roof }
}

/** Stadion Madya next door: an open track with a white-roofed stand on each long side. */
export function buildMadya() {
  const group = new THREE.Group(), cx = -336, cz = -143
  const land = new THREE.Mesh(new THREE.PlaneGeometry(126, 226).rotateX(-Math.PI / 2).translate(cx, 0.06, cz), extend(new THREE.MeshStandardMaterial({ roughness: 0.9 }), {
    head: FIELD, color: `diffuseColor.rgb = athletics(vWp.xz - vec2(${cx.toFixed(1)}, ${cz.toFixed(1)}), fbm(vWp.xz * .21));`,
  }))
  land.receiveShadow = true
  land.renderOrder = -6.5
  ;(land.material as THREE.Material).depthWrite = false
  const white = extend(new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), {
    color: 'float rib = abs(fract(vWp.z / 3.4) - .5), pr = fwidth(vWp.z / 3.4); diffuseColor.rgb = vec3(.74,.745,.75) * (.86 + .2 * fbm(vWp.xz * .3)) * (1. - .22 * smoothstep(.44 - pr, .5, rib) * (1. - smoothstep(.3, 1., pr)));',
  }), seats = extend(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), {
    color: 'float row = vWp.y / .45; diffuseColor.rgb = mix(vec3(.50,.49,.47), vec3(.26,.27,.29), step(.55, fract(row)) * (1. - smoothstep(.3, 1., fwidth(row)))) * (.8 + .3 * fbm(vWp.xz * .4));',
  })
  // Each stand: seats rising away from the track, a back wall and a canopy leaning over the front.
  for (const [front, back] of [[-391, -421], [-280, -257]]) {
    const z0 = -60, z1 = -226, ramp = new THREE.BufferGeometry()
    const strip = (rows: [number, number][]) => { const p: number[] = []; for (let i = 1; i < rows.length; i++) { const [a, ya] = rows[i - 1], [b, yb] = rows[i]; p.push(a, ya, z0, b, yb, z0, b, yb, z1, a, ya, z0, b, yb, z1, a, ya, z1) } return p }
    ramp.setAttribute('position', new THREE.Float32BufferAttribute(strip([[front, 0], [front, 1.6], [back, 10.5], [back, 0]]), 3))
    ramp.computeVertexNormals()
    const roof = new THREE.BufferGeometry(), over = front + (front - back) * 0.12
    roof.setAttribute('position', new THREE.Float32BufferAttribute(strip([[over, 17.2], [back, 14.4], [back, 13.8], [over, 16.6], [over, 17.2]]), 3))
    roof.computeVertexNormals()
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 1, 0.9), white, 26), m = new THREE.Matrix4()
    for (let i = 0; i < 26; i++) { const row = i % 2, x = row ? back : (front + back) / 2, h = row ? 14 : 15.6; m.makeScale(1, h, 1).setPosition(x, h / 2, z0 + (z1 - z0) * (Math.floor(i / 2) + 0.5) / 13); posts.setMatrixAt(i, m) }
    for (const o of [new THREE.Mesh(ramp, seats), new THREE.Mesh(roof, white), posts]) { o.castShadow = o.receiveShadow = true; group.add(o) }
  }
  group.add(land)
  group.name = 'madya'
  return group
}

/** Indonesia Arena and its podium, from their mapped outlines. */
export function buildArena(ringXZ: [number, number][], podium: [number, number][]) {
  const group = new THREE.Group()
  const ring = ringXZ.map(([x, z]) => new THREE.Vector2(x, z)), c = ring.reduce((s, p) => s.addScaledVector(p, 1 / ring.length), new THREE.Vector2())
  // Smooth the mapped corners into the rounded plan of the real hall.
  const curve = new THREE.SplineCurve([...ring, ring[0]]), pts = curve.getPoints(160).slice(0, -1)
  const pos: number[] = [], uv: number[] = [], part: number[] = [], idx: number[] = []
  const levels: [number, number, number][] = [[0.93, 5, 0], [0.985, 12, 0], [1, 20, 0], [0.985, 27, 0], [0.94, 31, 0], [0.9, 32, 1], [0.6, 35.5, 1], [0.3, 37, 1], [0, 37.4, 1]]
  levels.forEach(([k, y, roof], j) => {
    pts.forEach((p, i) => { pos.push(c.x + (p.x - c.x) * k, y, c.y + (p.y - c.y) * k); uv.push(i / pts.length, k); part.push(roof, y) })
    if (!j) return
    const n = pts.length, b = j * n
    for (let i = 0; i < n; i++) { const e = (i + 1) % n; idx.push(b - n + i, b + i, b - n + e, b - n + e, b + i, b + e) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const skin = extend(new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.9 }), {
    vertexHead: 'attribute vec2 aPart; varying vec2 vPart, vUv2;', vertex: 'vPart = aPart; vUv2 = uv;', head: 'varying vec2 vPart, vUv2; float slot = 0.;',
    color: /* glsl */ `
      float fin = fract(vUv2.x * 150.), px = fwidth(vUv2.x * 150.);
      if(vPart.x > .5){ float seam = fract(vWp.x / 3.2); diffuseColor.rgb = vec3(.50,.52,.53) * (.86 + .24 * fbm(vWp.xz * .1)) * (1. - .12 * step(.94, seam)); }
      else { slot = mix(.45, smoothstep(.42, .5, fin) * (1. - smoothstep(.92, 1., fin)), 1. - smoothstep(.3, 1., px)); float lean = fract(vUv2.x * 18. + vPart.y * .03); diffuseColor.rgb = mix(mix(vec3(.62,.64,.66), vec3(.42,.50,.58), step(.5, lean)), vec3(.06,.08,.10), slot); }`,
    glow: 'totalEmissiveRadiance += vec3(.75, .85, 1.) * slot * uWindows * .35;',
  })
  const hall = new THREE.Mesh(g, skin), shape = new THREE.Shape(podium.map(([x, z]) => new THREE.Vector2(x, -z)))
  const base = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: false }).rotateX(-Math.PI / 2), extend(new THREE.MeshStandardMaterial({ color: 0x9b9890, roughness: 0.9 }), { color: 'diffuseColor.rgb *= .8 + .35 * fbm(vWp.xz * .3 + vWp.y);' }))
  for (const m of [hall, base]) { m.castShadow = m.receiveShadow = true; group.add(m) }
  group.name = 'arena'
  return group
}
