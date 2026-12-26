import * as THREE from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'
import { U } from '../../film/src/engine/shared'
import { BOWL, TIER, middle, onBowl, outline, seatOf, standHeight, toStage, turnOf, type Seat } from './bowl'
import { DAY, everyone, type Everyone } from './crowd'
import { loadPlan, type Flat, type Plan } from './data'
import { DROPOFF, PARKING, ROUTES, SEGMENTS, type Lang } from './event'
import { Gaze } from './gaze'
import { ROOM } from './glow'
import { Inside } from './inside'
import { Labels, type Mark } from './labels'
import { fullAt, houseAt, lookAt, screenAt, showAt } from './looks'
import { Overlay } from './overlay'
import { CATS, DOORS, PLAZAS, RING, SECTIONS, plazasFor, whole, zoneAngle, type Plaza, type Ticket } from './seats'
import { SPOTS } from './spots'
import { CAT_INDEX, CHOICE } from './stadium'
import { T, type Tab } from './text'
import { Viewer, type Tier } from './viewer'
import { buildOutside, buildWorld, type World } from './world'

export interface View { tab: Tab; lang: Lang; item?: string; ticket?: Ticket; seat?: boolean }

const TIERS: Record<Tier['name'], Tier> = {
  tinggi: { name: 'tinggi', pixels: 3.2, msaa: 4, shadow: 4096, refine: 36 },
  sedang: { name: 'sedang', pixels: 1.4, msaa: 2, shadow: 2048, refine: 16 },
  ringan: { name: 'ringan', pixels: 0.8, msaa: 0, shadow: 1024, refine: 10 },
}
function guessTier(): Tier {
  const asked = new URLSearchParams(location.search).get('mutu') as Tier['name'] | null
  if (asked && Object.keys(TIERS).includes(asked)) return TIERS[asked]
  // Laptops usually hand a page to the chip inside the processor, which is no faster than a phone.
  const probe = document.createElement('canvas').getContext('webgl'), info = probe?.getExtension('WEBGL_debug_renderer_info')
  const chip = String(probe && info ? probe.getParameter(info.UNMASKED_RENDERER_WEBGL) : '')
  probe?.getExtension('WEBGL_lose_context')?.loseContext()
  const modest = /intel|uhd|iris|swiftshader|llvmpipe|basic render|radeon\(tm\) (graphics|vega)/i.test(chip)
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8, touch = matchMedia('(pointer: coarse)').matches
  return memory <= 3 ? TIERS.ringan : touch || modest || Math.min(screen.width, screen.height) < 700 ? TIERS.sedang : TIERS.tinggi
}

const sign = (cls: string, text: string, name = '') => `<span class="sign ${cls}">${text}</span>${name ? `<em>${name}</em>` : ''}`
const deg = THREE.MathUtils.degToRad, still = matchMedia('(prefers-reduced-motion: reduce)')
/** Latitude and longitude as metres from the stadium: x east, z south. */
const ground = (lat: number, lon: number): [number, number] => [(lon - 106.8026) * 111320 * Math.cos(deg(-6.2186)), -(lat + 6.2186) * 110574]
/** Gates of the complex that lead to a plaza. */
const GATES = [...new Set(PLAZAS.flatMap((p) => p.gates.split(', ')))].map(Number)

interface Pose { pos: THREE.Vector3; target: THREE.Vector3; fov: number }
const NARROW = 36, WIDE = 56, LIMIT = 11000

/** How many figures stand around a seat, which share of the painted crowd is drawn, and how many light sticks. */
const CROWD: Record<Tier['name'], { close: number; share: number; above: number; seat: number }> = {
  tinggi: { close: 340, share: 1, above: 9000, seat: 42000 }, sedang: { close: 130, share: 1, above: 4500, seat: 18000 }, ringan: { close: 60, share: 0.6, above: 3000, seat: 8000 },
}
const ROOM_AREA = { centre: new THREE.Vector3(BOWL.x, 10, BOWL.z), reach: 172, pupil: 0.007 }

export class City {
  private controls: MapControls
  private gaze: Gaze
  private inside: Inside | null = null
  /** the seat on screen, or the one being flown to */
  private seat: Seat | null = null
  private seated = false
  private labels: Labels
  private clock = 0
  private last = 0
  private dirty = true
  private flight: { from: Pose; to: Pose; t: number; time: number } | null = null
  private view: View = { tab: 'tiket', lang: 'id' }
  private hour = 19.5
  private you: [number, number] | null = null
  private free = new DOMRect()
  private slow = 0
  private effort = 0
  private turn = false
  private outside: (() => void) | null = null

  private constructor(private viewer: Viewer, private world: World, private plan: Plan, private overlay: Overlay, private all: Everyone, labelRoot: HTMLElement, private onPick: (tab: Tab, item: string) => void) {
    this.labels = new Labels(labelRoot)
    const c = this.controls = new MapControls(viewer.camera, viewer.renderer.domElement)
    c.enableDamping = true
    c.dampingFactor = 0.14
    c.minDistance = 170
    c.maxDistance = 19000
    c.maxPolarAngle = 1.36
    c.zoomToCursor = true
    c.target = viewer.target
    c.addEventListener('start', () => { if (!this.seat) this.flight = null })
    this.gaze = new Gaze(viewer.camera, viewer.renderer.domElement, () => still.matches)
    viewer.overlay.add(overlay.group)
  }

  /** Pictures a second while only the arrows, vehicles and lights move. */
  private calm = matchMedia('(pointer: coarse)').matches ? 41 : 32

  static async open(canvas: HTMLCanvasElement, labelRoot: HTMLElement, base: string, onPick: (tab: Tab, item: string) => void) {
    const tier = guessTier(), viewer = new Viewer(canvas, tier)
    // Phones drop the picture when memory runs short. Everything is rebuilt from saved files, so loading again is the simplest cure.
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    canvas.addEventListener('webglcontextrestored', () => location.reload())
    viewer.resize(innerWidth, innerHeight, devicePixelRatio)
    viewer.pace = { tinggi: 1, sedang: 0.7, ringan: 0.55 }[tier.name]
    const [world, plan] = await Promise.all([buildWorld(viewer, base), loadPlan(`${base}/rencana.json`)])
    const all = everyone(), overlay = new Overlay(plan, world.roads, tier.name === 'tinggi' ? 700 : tier.name === 'sedang' ? 320 : 120, all, CROWD[tier.name])
    const city = new City(viewer, world, plan, overlay, all, labelRoot, onPick)
    viewer.setLook(lookAt(19.25))
    await viewer.warm()
    // Simple houses around the detailed square cost another 2 MB: at once on a desktop, on a phone only when that far land comes into view.
    const link = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection
    if (tier.name !== 'ringan' && !link?.saveData && !/2g|3g/.test(link?.effectiveType ?? '')) city.outside = () => { city.outside = null; void buildOutside(viewer, base, world).then(() => { city.dirty = true }).catch(() => undefined) }
    if (tier.name === 'tinggi') setTimeout(() => city.outside?.(), 1500)
    return city
  }

  start() {
    this.resize()
    requestAnimationFrame(this.tick)
  }

  resize() {
    const box = (q: string) => document.querySelector(q)?.getBoundingClientRect()
    const wide = innerWidth >= 900, panel = box('.panel'), time = box('.time'), status = box(this.view.seat ? '.seat' : '.status'), plate = box('.plate')
    const top = Math.max(wide ? 0 : plate?.bottom ?? 0, status?.height ? status.bottom : 0) + 6, left = wide ? (panel?.right ?? 0) + 8 : 4, bottom = (time?.height ? time.top : panel?.height ? panel.top : innerHeight) - 8
    // On a phone the round buttons stand beside the subject instead of over it.
    const right = wide ? innerWidth - 6 : (box('.tools')?.left ?? innerWidth) - 4
    this.free = new DOMRect(left, top, right - left, Math.max(80, bottom - top))
    this.viewer.resize(innerWidth, innerHeight, devicePixelRatio)
    // The middle of the picture is the middle of the part that panels leave free.
    this.viewer.shift.set(0.5 - (this.free.left + this.free.width / 2) / innerWidth, 0.5 - (this.free.top + this.free.height / 2) / innerHeight)
    if (this.seated) this.look()
    this.dirty = true
  }

  setHour(hour: number) {
    this.hour = hour
    this.light()
  }

  private light() {
    const h = this.hour, look = lookAt(h)
    ROOM.uShow.value = showAt(h)
    ROOM.uScreen.value = screenAt(h)
    ROOM.uFull.value = fullAt(h)
    ROOM.uHouse.value = houseAt(h)
    DAY.value.set(...look.horizon).multiplyScalar(0.55).addScaledVector(new THREE.Vector3(...look.zenith), 0.25).multiplyScalar(look.sky)
    // Stage light makes the sky look darker than it does from above the city.
    this.viewer.setLook(this.seated ? { ...look, sky: look.sky * (1 - 0.5 * showAt(h)), contrast: look.contrast * 1.03, vignette: look.vignette * 0.8 } : look)
    this.cast()
    this.dirty = true
  }

  /** Which lines, lights and roofs are visible for the current tab and hour. */
  private cast() {
    const { tab, item, ticket } = this.view, seats = tab === 'tiket' && !this.seated
    CHOICE.uCat.value = seats ? 1 : 0
    if (this.world.stadium.roof.visible === seats) { this.world.stadium.roof.visible = !seats; this.viewer.refreshShadows() }
    const cat = ticket ? CAT_INDEX[ticket.cat] : -1, zone = ticket?.zone
    CHOICE.uPick.value.set(cat, ticket?.section ? SECTIONS.indexOf(ticket.section) : -1, zone ? zoneAngle(zone) : 0, zone ? 15 : 0)
    this.overlay.crowd.visible = !seats
    const managed = this.hour >= 19 && this.hour < 21.5
    for (const [id, b] of Object.entries(this.overlay.segments)) b.group.visible = tab === 'jalan' ? !item || item === id || !SEGMENTS.some((s) => s.id === item) : managed && !seats
    for (const [id, b] of Object.entries(this.overlay.routes)) b.group.visible = tab === 'jalan' && item === id
    this.overlay.shuttle.group.visible = tab === 'umum'
    const plazas = seats && ticket ? plazasFor(ticket) : []
    for (const [id, b] of Object.entries(this.overlay.walks)) b.group.visible = plazas.some((p) => id.startsWith(p.id))
  }

  show(view: View, fly = true) {
    const was = this.seat, seat = view.tab === 'tiket' && view.seat ? seatOf(whole(view.ticket)) : null
    this.view = view
    this.seat = seat
    if (seat) { if (!was || was.x !== seat.x || was.z !== seat.z) this.enter(seat); this.cast(); return }
    if (was) this.leave()
    this.cast()
    this.viewer.invalidate()
    this.labels.set(this.marks())
    this.dirty = true
    if (fly || was) this.fly(this.pose())
  }

  // ---- the view from a seat -----------------------------------------------------
  /** From a seat to the middle of the stage, rounded because the stage is an estimate. */
  metres(ticket: Ticket) { return Math.round(toStage(seatOf(ticket)) / 5) * 5 }
  /** Fly towards the seat, then change to the inside of the stadium behind a short fade. */
  private enter(seat: Seat) {
    const eye = new THREE.Vector3(seat.x, seat.y, seat.z), mine = () => this.seat === seat
    this.labels.set([])
    if (!this.inside) {
      const { close, share } = CROWD[this.viewer.tier.name]
      this.inside = new Inside(this.all, share, close)
      this.viewer.scene.add(this.inside.group)
    }
    const ready = this.viewer.warm(), from = this.seated || still.matches ? 0 : 900
    if (from) this.fly({ pos: eye.clone().add(new THREE.Vector3(0, 9, 0)), target: new THREE.Vector3(BOWL.x, 6, BOWL.z), fov: 50 }, from / 1000)
    void Promise.all([ready, new Promise((ok) => setTimeout(ok, from))]).then(() => { if (mine()) this.cut(() => { if (mine()) this.sit(seat) }) })
  }
  private sit(seat: Seat) {
    this.flight = null
    this.seated = true
    this.room(true)
    this.inside?.sit(seat)
    this.look()
    this.light()
    this.viewer.refreshShadows()
  }
  /** Face the stage. The same lens for every seat, so near and far can be compared. */
  private look() {
    if (!this.seat) return
    const s = this.seat, half = Math.max(Math.tan(deg(31)) / (this.free.width / innerHeight), Math.tan(deg(24)) / (this.free.height / innerHeight))
    this.gaze.face(new THREE.Vector3(s.x, s.y, s.z), new THREE.Vector3(BOWL.x, 9, BOWL.z), THREE.MathUtils.radToDeg(Math.atan(Math.min(half, 1))) * 2)
  }
  private leave() {
    this.canvas.classList.remove('blink')
    if (!this.seated) return
    this.seated = false
    this.room(false)
    this.light()
    this.viewer.refreshShadows()
  }
  private room(on: boolean) {
    ROOM.uSeat.value = on ? 1 : 0
    this.gaze.on = on
    this.controls.enabled = !on
    this.world.around.visible = !on
    if (this.inside) this.inside.group.visible = on
    this.overlay.seat(on)
    this.viewer.room = on ? ROOM_AREA : null
  }
  private get canvas() { return this.viewer.renderer.domElement }
  /** Hide the picture for a moment while `change` swaps what is on it. */
  private cut(change: () => void) {
    if (still.matches) { change(); return }
    this.canvas.classList.add('blink')
    setTimeout(() => { change(); requestAnimationFrame(() => requestAnimationFrame(() => this.canvas.classList.remove('blink'))) }, 190)
  }

  setYou(lat: number, lon: number) {
    const s = this.plan.places.stadion, [x, z] = ground(lat, lon)
    if (Math.hypot(x - s[0], z - s[1]) > 9000) return false
    this.you = [x, z]
    this.labels.set(this.marks())
    this.fly(this.fit([[x, z]], 450, 42, this.azimuth()))
    return true
  }

  home() { if (this.seated) { this.look(); this.dirty = true } else this.fly(this.pose()) }

  // ---- signs ------------------------------------------------------------------
  private marks(): Mark[] {
    const { tab, lang, item, ticket } = this.view, out: Mark[] = [], P = this.plan.places
    const put = (kind: Mark['kind'], id: string, html: string, at: [number, number, number], weight: number, more: Partial<Mark> = {}) => out.push({ id, kind, html, at, weight, ...more })
    const place = (id: string, y = 4): [number, number, number] => [P[id][0], y, P[id][1]]
    const gate = (n: number, weight = 40) => put('gate', `gate-${n}`, `${T.gate[lang]} ${n}`, place(`gate-${n}`), weight, { reach: 4200 })
    const ring = (theta: number, k: number, y: number) => onBowl(k, turnOf(theta), y)
    const plaza = (p: Plaza, weight: number, close = false) => {
      const g = RING.find((r) => r.plaza === p.id), [x, z] = ground(...p.at)
      put('plaza', p.id, `${p.name.id}<b>${g?.id}</b>`, close && g ? ring(g.angle, 1.4, 4) : [x, 4, z], weight, { reach: 4500 })
    }
    const fence = (weight: (plaza?: string) => number) => { for (const g of RING) put(g.plaza ? 'ring' : 'shut', g.id, g.plaza ? g.id : `${sign('s-jalan', '')}${g.id}`, ring(g.angle, 1.3, 4), weight(g.plaza), { reach: 2000 }) }
    const land = (name: string, x: number, z: number, y = 30, reach = 5200) => put('land', name, name, [x, y, z], 5, { reach })

    if (tab !== 'tiket') land(T.stadium[lang], 1, -2, 44, 9000)
    land('Stadion Madya', -336, -143, 14, 2600); land('Indonesia Arena', -229, -417, 42, 3200); land('Istora', 349, 192, 14, 2600); land('JCC', 529, -462, 14, 3200)
    land('Semanggi', 1185, 235, 14, 9000); land('Bundaran HI', 2266, -2611, 14); land('Blok M', -494, 2860, 14, 12000); land('Dukuh Atas', 2180, -1900, 14, 9000); land('Slipi', -560, -2900, 14, 12000); land('SCBD', 640, 950, 160, 5200)

    if (tab === 'tiket') {
      const mid = (a: number, b: number) => (a + b) / 2, [l0, , l1] = TIER.lower, [u0, , u1] = TIER.upper
      const rows = { tribune: mid(l0, TIER.platinum), cat1: mid(TIER.platinum, l1), cat2: mid(u0, TIER.cat2), cat3: mid(TIER.cat2, u1) }
      const chosen = ticket && (ticket.section || ticket.zone)
      for (const c of CATS) {
        if (c.id === 'vip' || c.id === 'floor') for (const s of SECTIONS) { const m = middle(outline(c.id, s)); put('cat', c.id + s, `${c.id === 'vip' ? 'VIP' : 'Floor'} ${s}`, [m.x, 3, m.y], c.id === 'vip' ? 62 : 58, { reach: 1500 }) }
        else {
          // Neighbouring rings are labelled left and right of the middle, so no name pushes out another.
          const off = c.id === 'cat1' || c.id === 'cat3' ? -18 : 18
          for (const theta of [off, 180 + off]) put('cat', c.id + theta, c.name, ring(theta, rows[c.id], standHeight(rows[c.id]) + 1), 60 - Object.keys(rows).indexOf(c.id), { reach: 1500 })
        }
      }
      for (let z = 1; z <= 12; z++) put('zone', `z${z}`, String(z), ring(zoneAngle(z), 1.05, 26), 50, { reach: 1700 })
      put('door', 'merah', lang === 'id' ? 'Pintu Merah' : 'Red Door', ring(DOORS.merah, 1.2, 6), ticket?.section && 'AD'.includes(ticket.section) ? 90 : 45, { reach: 1500 })
      put('door', 'biru', lang === 'id' ? 'Pintu Biru' : 'Blue Door', ring(DOORS.biru, 1.22, 6), ticket?.section && 'BC'.includes(ticket.section) ? 90 : 45, { reach: 1500, tone: 'blue' })
      put('door', 'kuning', `${sign('s-jalan', '')}${lang === 'id' ? 'Pintu Kuning' : 'Yellow Door'}`, ring(DOORS.kuning, 1.22, 6), 32, { reach: 1500, tone: 'yellow' })
      const mine = ticket ? plazasFor(ticket) : []
      // Until a ticket is chosen the view is close, so the names stand at the fence and not on the avenues.
      for (const p of PLAZAS) plaza(p, mine.includes(p) ? 95 : 55, !mine.length)
      fence((id) => (mine.some((p) => p.id === id) ? 91 : 28))
      for (const n of GATES) gate(n, mine.some((p) => p.gates.split(', ').includes(String(n))) ? 92 : 30)
      put('gate', 'tukar', `${T.redeemHere[lang]}: Basketball Hall`, [-438, 16, -382], 48, { reach: 3200 })
      if (ticket && chosen) {
        const name = `${CATS[CAT_INDEX[ticket.cat]].name}${ticket.section ? ` ${ticket.section}` : `, ${T.zone[lang].toLowerCase()} ${ticket.zone}`}`
        if (ticket.section) { const m = middle(outline(ticket.cat as 'vip' | 'floor', ticket.section)); put('seat', 'kursi', name, [m.x, 3, m.y], 100) }
        else if (ticket.zone) { const k = rows[ticket.cat as keyof typeof rows]; put('seat', 'kursi', name, ring(zoneAngle(ticket.zone), k, standHeight(k) + 1), 100) }
      }
    }
    if (tab === 'gbk') {
      const chosen = SPOTS.find((s) => s.id === item), named = chosen?.at.map((p) => p.name.id) ?? []
      for (const p of PLAZAS) if (!named.includes(p.name.id)) plaza(p, 35)
      fence(() => 24)
      for (const n of GATES) if (!named.includes(`${T.gate.id} ${n}`)) gate(n, 30)
      SPOTS.forEach((s, i) => s.at.forEach((p, k) => {
        const on = s === chosen, [x, z] = ground(p.lat, p.lon), name = p.icon || (on && s.at.length > 1) ? p.name : s.name
        // From afar what has several places is shown once, at the first of them with room. What no source but a fan map
        // knows gives way to the plazas and gates.
        const weight = on ? 110 - k : s.cite.length ? (k ? 50 : 80) - i : 29
        put('p', `${s.id}-${k}`, sign(`s-${s.host}`, p.icon ?? s.icon, name[lang]), [x, 8, z], weight, { shy: true, only: on ? undefined : s.id, onPick: () => this.onPick('gbk', s.id) })
      }))
    }
    if (tab === 'umum') {
      for (const [id, name, w] of [['istora', 'MRT Istora Mandiri', 90], ['senayan', 'MRT Senayan Mastercard', 88], ['palmerah', 'KRL Palmerah', 80], ['manggarai', 'LRT Manggarai', 60]] as const) put('station', id, sign('', id === 'palmerah' ? 'K' : id === 'manggarai' ? 'L' : 'M', name), place(id), w)
      put('stop', 'halte', sign('s-umum', 'T', 'Senayan Bank Jakarta'), place('halte-senayan'), 84, { reach: 5000 })
      put('stop', 'gbk2', sign('s-umum', 'T', 'Gelora Bung Karno 2'), place('halte-gbk-2'), 70, { reach: 1800 })
      for (const n of [5, 7, 10]) gate(n, 86)
    }
    if (tab === 'antar') {
      DROPOFF.forEach((d, i) => put('hex', d.id, sign('s-antar', String(i + 1), d.name), place(d.id), item === d.id ? 100 : 80 - i, { onPick: () => this.onPick('antar', d.id) }))
      for (const n of [1, 2, 3, 5, 6, 7, 10]) gate(n)
    }
    if (tab === 'parkir') {
      for (const p of PARKING) {
        put('p', p.id, sign('s-parkir', 'P', p.name), place(p.id, 8), item === p.id ? 100 : 60 - p.no, { reach: item === p.id ? undefined : 5200, onPick: () => this.onPick('parkir', p.id) })
        put('p', `${p.id}-kecil`, sign('s-parkir', 'P'), place(p.id, 8), 20, { onPick: () => this.onPick('parkir', p.id) })
      }
      put('station', 'istora', sign('', 'M', 'Istora Mandiri'), place('istora'), 30, { reach: 6000 })
    }
    if (tab === 'jalan') {
      const route = ROUTES.find((r) => r.id === item)
      const spots: Record<string, [number, number]> = { 'gerbang-pemuda': [120, -575], 'asia-afrika': [-466, -230], 'pintu-satu': [-40, 440], sudirman: [420, 590], 'gatot-subroto': [960, -120] }
      for (const s of SEGMENTS) {
        const near = this.plan.segments[s.id].flatMap((r) => triples(r.line)).reduce((a, b) => (dist(b, spots[s.id]) < dist(a, spots[s.id]) ? b : a))
        put('road', s.id, s.name, [near[0], near[2] + 3, near[1]], item === s.id ? 100 : route ? 40 : 80, { reach: 7000 })
      }
      if (route) {
        const r = this.plan.routes[route.id], line = triples(r.line), a = line[0], b = line[line.length - 1]
        put('end', 'dari', route.from, [a[0], 6, a[1]], 99)
        put('end', 'ke', route.to, [b[0], 6, b[1]], 98)
        r.labels.forEach(([name, x, z], i) => put('step', `s${i}`, name, [x, 6, z], 70 - i))
      }
    }
    if (this.you) put('you', 'anda', `<span aria-label="${T.you[lang]}"></span>`, [this.you[0], 3, this.you[1]], 120)
    return out
  }

  // ---- camera -----------------------------------------------------------------
  private azimuth() {
    const d = this.viewer.camera.position.clone().sub(this.viewer.target)
    return THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z))
  }

  /** Camera that shows all points, `margin` metres around them included, inside the free part of the screen. */
  private fit(points: [number, number][], margin: number, tilt: number, azimuth: number, fov = NARROW): Pose {
    const a = deg(azimuth), t = deg(tilt), right = [Math.cos(a), -Math.sin(a)], up = [-Math.sin(a), -Math.cos(a)]
    const u = points.map(([x, z]) => x * right[0] + z * right[1]), v = points.map(([x, z]) => x * up[0] + z * up[1])
    const cu = (Math.min(...u) + Math.max(...u)) / 2, cv = (Math.min(...v) + Math.max(...v)) / 2, ru = Math.max(...u) - cu + margin, rv = (Math.max(...v) - cv + margin) * Math.cos(t)
    const half = Math.tan(deg(fov / 2)), high = half * this.free.height / innerHeight, wide = half * (innerWidth / innerHeight) * this.free.width / innerWidth
    const d = Math.max(ru / wide, rv / high) * 1.06 + rv * Math.tan(t) * 0.5
    // A long route on a small screen is shown with a wider lens, or it would lie in the haze.
    if (d > LIMIT && fov === NARROW) return this.fit(points, margin, tilt, azimuth, WIDE)
    const target = new THREE.Vector3(cu * right[0] + cv * up[0], 0, cu * right[1] + cv * up[1]), dir = new THREE.Vector3(Math.sin(a) * Math.sin(t), Math.cos(t), Math.cos(a) * Math.sin(t))
    // Perspective pulls the near side outwards, so the first estimate is corrected against the real projection.
    const eye = this.viewer.camera.clone(), p = new THREE.Vector3(), corners = points.flatMap(([x, z]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => [x + (i * right[0] + j * up[0]) * margin, z + (i * right[1] + j * up[1]) * margin]))
    let far = Math.min(18500, d)
    eye.fov = fov
    eye.near = 5
    eye.setViewOffset(innerWidth, innerHeight, this.viewer.shift.x * innerWidth, this.viewer.shift.y * innerHeight, innerWidth, innerHeight)
    for (let k = 0; k < 6; k++) {
      eye.position.copy(target).addScaledVector(dir, far)
      eye.lookAt(target)
      eye.updateMatrixWorld()
      const seen = corners.map(([x, z]) => { p.set(x, 0, z).project(eye); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight] })
      const xs = seen.map((s) => s[0]), ys = seen.map((s) => s[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
      const metre = far * 2 * half / innerHeight, dx = (x0 + x1) / 2 - this.free.left - this.free.width / 2, dy = (y0 + y1) / 2 - this.free.top - this.free.height / 2
      target.x += (dx * right[0] - dy * up[0] / Math.cos(t)) * metre
      target.z += (dx * right[1] - dy * up[1] / Math.cos(t)) * metre
      far = Math.min(18500, far * Math.max((x1 - x0) / this.free.width, (y1 - y0) / this.free.height))
    }
    return { target, pos: target.clone().addScaledVector(dir, far), fov }
  }

  private pose(): Pose {
    const { tab, item, ticket } = this.view, P = this.plan.places, at = (id: string): [number, number] => [P[id][0], P[id][1]]
    const wide = innerWidth >= 900
    if (tab === 'tiket') {
      const gates = ticket ? plazasFor(ticket).flatMap((p) => p.gates.split(', ')).map((n) => at(`gate-${n}`)) : []
      // West at the top, exactly as on the promoter's seat map.
      return gates.length ? this.fit([...gates, [-120, -150], [120, 150]], 60, 30, 90) : this.fit([[-176, -2], [178, -2], [1, -206], [1, 202]], wide ? 34 : 44, 22, 90)
    }
    if (tab === 'gbk') {
      // North at the top, as on the maps of GBK that people share.
      const spot = SPOTS.find((s) => s.id === item), all = (spot ? spot.at : SPOTS.map((s) => s.at[0])).map((p) => ground(p.lat, p.lon))
      return spot && all.length < 2 ? this.fit(all, 230, 44, 0) : this.fit(all, 100, 38, 0)
    }
    if (tab === 'umum') return this.fit([at('gate-10'), at('istora'), at('senayan'), at('halte-senayan'), [-470, 300]], 160, 46, 20)
    if (tab === 'antar') return item ? this.fit([at(item)], 230, 50, 20) : this.fit([...DROPOFF.map((d) => at(d.id)), at('gate-5')], 150, 48, 15)
    if (tab === 'parkir') return item ? this.fit([at(item)], 360, 52, 25) : this.fit(['fx', 'stc', 'senayan-city', 'senayan-park', 'lot-17', 'pacific-place'].map(at), 260, 40, 12)
    const route = ROUTES.find((r) => r.id === item), segment = item && this.plan.segments[item]
    if (route) return this.fit(triples(this.plan.routes[route.id].line).map(([x, z]) => [x, z]), wide ? 380 : 260, 26, 0)
    if (segment) return this.fit(segment.flatMap((r) => triples(r.line)).map(([x, z]) => [x, z]), 160, 44, 15)
    return this.fit(Object.values(this.plan.segments).flat().flatMap((r) => triples(r.line)).map(([x, z]) => [x, z]), 160, 40, 12)
  }

  private fly(to: Pose, time?: number) {
    const from = { pos: this.viewer.camera.position.clone(), target: this.viewer.target.clone(), fov: this.viewer.camera.fov }
    if (still.matches || from.pos.lengthSq() < 1) { this.flight = null; this.put(to); return }
    this.flight = { from, to, t: 0, time: time ?? THREE.MathUtils.clamp(from.pos.distanceTo(to.pos) / 1800, 0.7, 1.7) }
  }
  private lens(fov: number) {
    if (this.viewer.camera.fov === fov) return
    this.viewer.camera.fov = fov
    this.viewer.camera.updateProjectionMatrix()
  }
  private put(p: Pose) {
    this.lens(p.fov)
    this.viewer.camera.position.copy(p.pos)
    this.viewer.target.copy(p.target)
    this.controls.update()
    this.dirty = true
  }

  private tick = (now: number) => {
    requestAnimationFrame(this.tick)
    if (document.hidden) { this.last = now; return }
    const gap = now - this.last, resting = !this.dirty && !this.flight && this.viewer.settled
    // At rest only the arrows, vehicles and lights move; thirty pictures a second are plenty for them.
    if (resting && gap < (still.matches ? 400 : this.calm)) { if (this.seated ? !this.gaze.update(gap / 1000) : this.seat || !this.controls.update()) return }
    // Where refining takes long, every second turn goes to the page itself, so the panel keeps scrolling smoothly.
    this.turn = !this.turn
    const refine = this.effort < 40 || this.turn
    this.last = now
    const dt = Math.min(0.1, gap / 1000), v = this.viewer
    let moving = this.dirty
    if (this.flight) {
      const f = this.flight
      f.t = Math.min(1, f.t + dt / f.time)
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2
      v.camera.position.lerpVectors(f.from.pos, f.to.pos, e)
      v.target.lerpVectors(f.from.target, f.to.target, e)
      this.lens(f.from.fov + (f.to.fov - f.from.fov) * e)
      if (f.t >= 1) this.flight = null
      moving = true
    }
    if (this.seated) { if (this.gaze.update(dt)) moving = true }
    // On the way into the stadium the camera goes lower and closer than the map allows.
    else if (this.seat) v.camera.lookAt(v.target)
    else {
      if (this.controls.update()) moving = true
      v.target.set(THREE.MathUtils.clamp(v.target.x, -4200, 8200), 0, THREE.MathUtils.clamp(v.target.z, -7200, 4600))
    }
    if (this.outside && !this.flight && (v.camera.position.y > 3600 || Math.abs(v.target.x) > 2600 || Math.abs(v.target.z) > 2600)) this.outside()
    if (!still.matches) this.clock += dt
    U.uTime.value = this.clock
    this.overlay.update(this.clock, v.camera.position.distanceTo(v.target), v.height)
    if (moving) for (const h of this.world.houses) h.thin(v.camera.position, v.tier.name === 'tinggi' ? 2600 : 1300)
    v.draw(moving, refine)
    if (!moving && !resting && refine) this.effort = this.effort * 0.7 + gap * 0.3
    if (moving) {
      // Drop resolution while moving when frames come too slowly, and raise it again when there is room.
      this.slow = this.slow * 0.8 + gap * 0.2
      if (this.slow > 45) v.pace = Math.max(0.36, v.pace - 0.05); else if (this.slow < 22) v.pace = Math.min(1, v.pace + 0.03)
      this.labels.place(v.camera, innerWidth, innerHeight, this.free, v.camera.position.distanceTo(v.target))
    }
    this.dirty = false
  }
}

const triples = (l: Flat) => Array.from({ length: l.length / 3 }, (_, i) => [l[i * 3], l[i * 3 + 1], l[i * 3 + 2]] as [number, number, number])
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])
