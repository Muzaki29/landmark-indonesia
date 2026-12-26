import { DROPOFF, GOING_HOME, HOURS, PARKING, ROUTES, SEGMENTS, SOURCES, TRANSIT, type Lang, type Route } from './event'
import guides from './jalur.json'
import { CATS, PLAZAS, RING, SCHEDULE, SECTIONS, SIDE, doorsOf, pitchDoor, plazasFor, whole, type Plaza, type Ticket } from './seats'
import { HOSTS, SPOTS, type Spot } from './spots'
import { T, TABS, clock, number, type Tab } from './text'

/** `seat`: the map shows the view from that ticket's seat. */
export interface State { tab: Tab; lang: Lang; item?: string; ticket?: Ticket; seat?: boolean }

const PLACE: Record<string, [number, number]> = {
  fx: [-6.2246, 106.80374], 'plaza-senayan': [-6.22557, 106.7996], stc: [-6.22783, 106.79877], 'senayan-city': [-6.22732, 106.79711], 'senayan-park': [-6.21252, 106.80422],
  sarinah: [-6.18769, 106.82376], 'wisma-nusantara': [-6.19392, 106.82379], uob: [-6.19898, 106.82235], 'city-tower': [-6.19915, 106.82364], 'thamrin-nine': [-6.19904, 106.82125],
  'wisma-bni': [-6.20357, 106.82031], 'mrt-dukuh-atas': [-6.2008, 106.82279], 'stasiun-sudirman': [-6.20241, 106.82345], 'bni-city': [-6.20159, 106.81972], 'grand-indonesia': [-6.19576, 106.82088],
  'menara-bca': [-6.19673, 106.82241], 'lot-17': [-6.22909, 106.80858], 'pacific-place': [-6.22478, 106.80985], 'asia-tower': [-6.21747, 106.81666],
  'layby-1': [-6.2185, 106.7986], koni: [-6.22192, 106.80046], 'pintu-4': [-6.22223, 106.80262], 'wisma-fajar': [-6.22218, 106.80145], 'wisma-serbaguna': [-6.22378, 106.80173],
  'gate-1': [-6.21858, 106.79874], 'gate-5': [-6.22342, 106.80384], 'gate-7': [-6.22187, 106.80878], 'gate-10': [-6.21371, 106.80267],
  ...Object.fromEntries(SPOTS.flatMap((s) => s.at.map((p, i) => [`${s.id}/${i}`, [p.lat, p.lon]]))),
}
export const placeOf = (id: string) => PLACE[id]
const maps = (id: string) => `https://www.google.com/maps/dir/?api=1&destination=${PLACE[id].join(',')}`

/** Parking grouped by how you finish the trip. */
export const AREAS = { senayan: [1, 2, 3, 4, 5], scbd: [18, 17, 19], dukuh: [14, 13, 12, 11, 10, 8, 9], hi: [16, 15, 7, 6] } as const

const go = (id: string, name: string, l: Lang) => `<a class="go" href="${maps(id)}" target="_blank" rel="noopener" aria-label="${T.directions[l]} ${name}, ${T.opensMaps[l]}">${T.go[l]}</a>`
const row = (id: string, mark: string, name: string, small: string, on: boolean) =>
  `<button type="button" class="row" data-item="${id}" aria-pressed="${on}">${mark}<span><b>${name}</b>${small ? `<small>${small}</small>` : ''}</span></button>`
const span = (cls: string, text = '') => `<span class="sign ${cls}" aria-hidden="true">${text}</span>`

/** Consecutive numbers as ranges: 1, 2, 3, 46 becomes 1–3, 46. */
export function ranges(list: number[]) {
  const out: string[] = []
  for (let i = 0; i < list.length;) {
    let j = i
    while (list[j + 1] === list[j] + 1) j++
    out.push(j > i ? `${list[i]}–${list[j]}` : String(list[i]))
    i = j + 1
  }
  return out.join(', ')
}

const PEOPLE = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 7.2a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Zm-5 6.3c0-2.8 2.2-4.8 5-4.8s5 2 5 4.8v.5H3v-.5Z"/></svg>'
const BUS = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 1h8a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1v1.5h-2V13H5v1.5H3V13a1 1 0 0 1-1-1V3a2 2 0 0 1 2-2Zm0 3v4h8V4H4Zm.8 7.4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm6.4 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"/></svg>'
const TICKET = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M1 4h14v2.6a1.5 1.5 0 0 0 0 2.8V12H1V9.4a1.5 1.5 0 0 0 0-2.8V4Zm8.4 1.2v1.2h1.2V5.2H9.4Zm0 2.2v1.2h1.2V7.4H9.4Zm0 2.2v1.2h1.2V9.6H9.4Z"/></svg>'
const PIN = '<svg viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd"><path d="M8 1a5 5 0 0 1 5 5c0 3.4-3.2 6.4-5 9-1.8-2.6-5-5.6-5-9a5 5 0 0 1 5-5Zm0 3.2a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8Z"/></svg>'
const ICON: Record<Tab, string> = { tiket: TICKET, gbk: PIN, umum: BUS, antar: PEOPLE, parkir: 'P', jalan: '' }

export const tabs = (s: State) => TABS.map((t) => `<button type="button" role="tab" id="tab-${t}" data-tab="${t}" aria-selected="${s.tab === t}" aria-controls="isi" tabindex="${s.tab === t ? 0 : -1}">${span(`s-${t}`, ICON[t])}${T.tabs[t][s.lang]}</button>`).join('')

function ticket(s: State) {
  const l = s.lang, t = s.ticket, cat = t && CATS.find((c) => c.id === t.cat), plazas = t ? plazasFor(t) : []
  const cats = CATS.map((c) => `<button type="button" data-cat="${c.id}" aria-pressed="${t?.cat === c.id}"><i style="background:${c.color}"></i>${c.name}</button>`).join('')
  let next = ''
  if (cat?.sections) next = `<h3 id="sec">${T.whichSection[l]}</h3><div class="pick four" role="group" aria-labelledby="sec">${SECTIONS.map((x) => `<button type="button" data-section="${x}" aria-pressed="${t?.section === x}">${x}<small>${SIDE[x][l]}</small></button>`).join('')}</div>`
  else if (cat) next = `<h3 id="sec">${T.whichZone[l]}</h3><div class="pick" role="group" aria-labelledby="sec">${Array.from({ length: 12 }, (_, i) => `<button type="button" data-zone="${i + 1}" aria-pressed="${t?.zone === i + 1}">${i + 1}</button>`).join('')}</div>`
  const facts = (p: Plaza) => {
    const out = [[T.gates[l], list(p.gates.split(', '), l)], [T.ring[l], RING.find((g) => g.plaza === p.id)?.id ?? '']]
    if (t?.section) out.push([T.pitch[l], pitchDoor(t.section)[l]])
    if (t?.zone) out.push([`${T.standDoors[l]} (${t.cat === 'cat2' || t.cat === 'cat3' ? T.floor4[l] : T.floor2[l]})`, ranges(doorsOf(t.zone, t.cat))])
    return out.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')
  }
  const way = plazas.map((p, i) => `<div class="way"><p>${i ? (l === 'id' ? 'Atau lewat' : 'Or through') : T.enter[l]}</p><strong>${p.name[l]}</strong><dl>${facts(p)}</dl><p class="reach">${p.reach[l]}</p><a href="${maps(p.place)}" target="_blank" rel="noopener">${T.directions[l]} ${T.gate[l]} ${p.gates.split(', ')[0]}</a></div>`).join('')
  const look = `<button type="button" class="open look" data-seat="${s.seat ? 'peta' : 'kursi'}">${s.seat ? T.seat.back[l] : cat ? T.seat.look[l] : T.seat.inside[l]}</button>${s.seat ? `<p class="note">${T.seat.note[l]} ${cite('video-stadion', l)}.</p>` : ''}`
  return `<div class="cats" role="group" aria-label="${T.category[l]}">${cats}</div>${cat ? `<p class="lead where">${cat.where[l]}</p>` : ''}${next}${look}${way}${way ? `<p class="small">${T.shut[l]}</p>` : ''}
    <h3>${T.schedule[l]}</h3><ul class="plan">${SCHEDULE.map((x) => `<li><time>${clock(x.at)}</time><span>${x.name[l]}</span></li>`).join('')}</ul>
    <p class="note">${T.redeem[l]}</p>`
}

function around(s: State) {
  const l = s.lang, line = (x: Spot) => {
    const on = s.item === x.id, many = x.at.length > 1
    const points = many ? `<ul class="streets">${x.at.map((p, i) => `<li><span>${p.name[l]}</span>${p.inside ? '' : go(`${x.id}/${i}`, p.name[l], l)}</li>`).join('')}</ul>` : ''
    const more = `<div class="detail"><p>${x.more[l]}</p>${x.at.every((p) => p.inside) ? `<p class="small">${T.behind[l]}</p>` : ''}${points}${x.cite.length ? `<p class="small">${T.from[l]} ${x.cite.map(([id, part]) => cite(id, l, part)).join('; ')}.</p>` : ''}</div>`
    return `<li>${row(x.id, span(`s-${x.host}`, x.icon), x.name[l], `${x.when[l]}<br>${x.where[l]}`, on)}${many || x.at[0].inside ? '' : go(`${x.id}/0`, x.name[l], l)}${on ? more : ''}</li>`
  }
  return HOSTS.map((h) => `<h3>${T.hosts[h][l]}</h3>${h === 'komunitas' ? `<p class="note">${T.fans[l]}</p>` : ''}<ul class="rows">${SPOTS.filter((x) => x.host === h).map(line).join('')}</ul>`).join('')
}

function transit(l: Lang) {
  return `<h3>${T.home[l]}</h3><ul class="rows">${GOING_HOME.map((g) => `<li><div class="row">${span(g.id === 'istora' || g.id === 'senayan' ? 's-parkir' : 's-umum', g.id === 'istora' || g.id === 'senayan' ? 'M' : BUS)}<span><b>${g.title[l]}</b><small>${g.body[l]}</small></span></div></li>`).join('')}</ul>
    <h3>${T.lines[l]}</h3><table class="lines"><tbody>${TRANSIT.map((x) => `<tr><td><span class="code ${x.kind}">${x.code}</span></td><td>${x.line}<small>${T.stop[l]} ${x.stop}</small></td><td>${x.hours === '24 jam' ? T.allDay[l] : x.hours}</td></tr>`).join('')}</tbody></table><p class="note">${T.later[l]}</p>`
}

function parking(s: State) {
  const l = s.lang
  return `${Object.entries(AREAS).map(([area, list]) => `<h3>${T.near[area as keyof typeof AREAS][l]}</h3>${area === 'dukuh' || area === 'hi' ? `<p class="lead">${T.byTrain[area][l]}</p>` : ''}<ul class="rows">${list.map((no) => {
    const p = PARKING[no - 1]
    return `<li>${row(p.id, span('s-parkir', 'P'), p.name, `${number(p.cars, l)} ${T.cars[l]}, ${number(p.motorbikes, l)} ${T.motorbikes[l]}`, s.item === p.id)}${go(p.id, p.name, l)}</li>`
  }).join('')}</ul>`).join('')}<p class="note stop">${T.access[l]} ${T.shoulder[l]}</p>`
}

type Turn = keyof typeof T.turns
interface Guide { km: number; steps: { street: string; metres: number; turn: Turn }[]; odd: string[]; via: number[][]; to: number[] }
/** Distances, turns and navigation points per route, written by tools/pack.py. */
export const GUIDE = guides as unknown as Record<string, Guide>
const far = (metres: number, l: Lang) => (metres >= 1000 ? `${(metres / 1000).toFixed(1).replace('.', l === 'id' ? ',' : '.')} km` : `${metres} m`)
const list = (names: string[], l: Lang) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')}${l === 'id' && names.length > 2 ? ',' : ''} ${l === 'id' ? 'dan' : 'and'} ${names[names.length - 1]}`)
/** The route in Google Maps, from its first street or, for `drive`, from wherever the driver is. */
export function routeLink(id: string, drive = false) {
  const { via: [start, ...middle], to } = GUIDE[id], stops = drive ? [start, ...middle] : middle
  return `https://www.google.com/maps/dir/?api=1${drive ? '' : `&origin=${start.join(',')}`}&destination=${to.join(',')}&waypoints=${stops.map((p) => p.join(',')).join('%7C')}&travelmode=driving&avoid=tolls${drive ? '&dir_action=navigate' : ''}`
}
const attr = (url: string) => url.replaceAll('&', '&amp;')
const ARROW: Record<Turn, string> = { mulai: '<circle cx="8" cy="8" r="3.4" fill="currentColor"/>', kiri: '<path d="M12.5 14V8.5a2 2 0 0 0-2-2H4M7 3 3.5 6.5 7 10"/>', kanan: '<path d="M3.5 14V8.5a2 2 0 0 1 2-2H12M9 3l3.5 3.5L9 10"/>', terus: '<path d="M8 14V3M4.5 6.5 8 3l3.5 3.5"/>', lalu: '<path d="M4 14v-2.5C4 8 11 8.5 11 5V3M7.5 6 11 2.5 14.5 6"/>' }

function detail(r: Route, l: Lang) {
  // The last street has no next one; what is left of the route is its length.
  const g = GUIDE[r.id], rest = g.km * 1000 - g.steps.reduce((sum, x) => sum + x.metres, 0)
  const steps = r.streets.map((x, i) => `<li><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${T.turns[g.steps[i].turn][l]}">${ARROW[g.steps[i].turn]}</svg><span>${x.replace('putar balik', T.uturn[l])}</span><small>${far(g.steps[i].metres || Math.round(rest / 100) * 100, l)}</small></li>`).join('')
  return `<div class="detail"><p class="sum"><b>${far(g.km * 1000, l)}</b> ${T.via[l]} ${r.streets.length} ${T.roadsCount[l]}</p><p class="src"><b>${T.source[l]}</b> ${cite('dishub-ig', l, `slide 4, ${l === 'id' ? 'jalur' : 'route'} ${r.id.toUpperCase()}`)}.</p><ol class="streets">${steps}</ol>
    <a class="open" href="${attr(routeLink(r.id))}" data-drive="${attr(routeLink(r.id, true))}" target="_blank" rel="noopener">${T.follow[l]}</a><p class="small">${T.followHint[l]}</p>
    ${r.managed ? `<p class="note">${T.managed[l]}</p>` : ''}<p class="note">${T.oddEvenHere[l]} ${list(g.odd, l)}.</p><p class="small">${T.counted[l]}</p></div>`
}

function roads(s: State) {
  const l = s.lang
  return `<h3>${T.managedRoads[l]}</h3><ul class="rows">${SEGMENTS.map((r) => `<li>${row(r.id, span('s-jalan'), r.name, r.part?.[l] ?? '', s.item === r.id)}</li>`).join('')}</ul>
    <p class="note stop">${T.access[l]} ${T.shoulder[l]}</p>
    <h3>${T.detours[l]}</h3><ul class="rows">${ROUTES.map((r) => `<li>${row(r.id, span('s-lain', r.id), `${r.from} ${l === 'id' ? 'ke' : 'to'} ${r.to}`, s.item === r.id ? '' : far(GUIDE[r.id].km * 1000, l), s.item === r.id)}${s.item === r.id ? detail(r, l) : ''}</li>`).join('')}</ul>
    <h3>${T.oddEven[l]}</h3><p class="note">${T.oddEvenRule[l]}</p><p class="small">${cite('dishub-ganjil', l)}, ${cite('medcom-ganjil', l)}.</p>`
}

const cite = (id: string, l: Lang, part = '') => {
  const x = SOURCES.find((y) => y.id === id)
  return x ? `<a href="${x.url[l]}" target="_blank" rel="noopener">${x.name[l]}</a>${part ? `, ${part}` : ''}` : ''
}
/** The official posts each tab rests on, named right under its heading. */
const CITED: Record<Tab, [id: string, slides?: string][]> = {
  tiket: [['ime-denah'], ['ime-jadwal']], gbk: [['ime-denah', 'slide 2–5']], umum: [['dishub-ig', 'slide 5, 8'], ['transjakarta']], antar: [['dishub-ig', 'slide 5'], ['dishub-antar']], parkir: [['dishub-ig', 'slide 6, 7']],
  jalan: [['dishub-situs'], ['dishub-ig', 'slide 2–4']],
}
const capital = (html: string) => html.replace(/>([a-z])(?!Me)/, (_, c: string) => `>${c.toUpperCase()}`)
export const SAWERIA = 'https://saweria.co/muzakiabdullah'

export function body(s: State) {
  const l = s.lang, dropoff = `<ul class="rows" style="margin-top:8px">${DROPOFF.map((d, i) => `<li>${row(d.id, span('s-antar', String(i + 1)), d.name, d.note?.[l] ?? '', s.item === d.id)}${go(d.id, d.name, l)}</li>`).join('')}</ul><p class="note stop">${T.access[l]}</p>`
  const inner = s.tab === 'tiket' ? ticket(s) : s.tab === 'gbk' ? around(s) : s.tab === 'umum' ? transit(l) : s.tab === 'antar' ? dropoff : s.tab === 'parkir' ? parking(s) : roads(s)
  const sources = (official: boolean) => `<ul>${SOURCES.filter((x) => x.official === official).map((x) => `<li>${capital(cite(x.id, l))}</li>`).join('')}</ul>`
  return `<h2>${T.heads[s.tab][l]}</h2><p class="lead">${T.intro[s.tab][l]}</p><p class="src"><b>${T.source[l]}</b> ${CITED[s.tab].map(([id, part]) => cite(id, l, part)).join('; ')}.</p>${inner}
    <p class="give"><span><b>${T.give.title[l]}.</b> ${T.give.ask[l]}</span><a href="${SAWERIA}" data-give target="_blank" rel="noopener" aria-label="${T.give.button[l]}">Saweria</a></p>
    <details><summary>${T.about[l]}</summary><p>${T.unofficial[l]}</p><p><b>${T.official[l]}</b></p>${sources(true)}<p><b>${T.media[l]}</b></p>${sources(false)}<p>${T.model[l]}</p>
    <p>${T.mapData[l]} © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>. ${T.made[l]} <a href="https://syahdulab.biz.id" target="_blank" rel="noopener">SyahduLab</a>.</p></details>`
}

/** "CAT 1, zona 4" or "VIP Package A". */
export const seatName = (t: Ticket, l: Lang) => `${CATS.find((c) => c.id === t.cat)?.name ?? ''}${t.section ? ` ${t.section}` : t.zone ? `, ${T.zone[l].toLowerCase()} ${t.zone}` : ''}`
/** Which seat the picture is taken from, and the way back. `metres` is known once the 3D map has loaded. */
export const seatBar = (s: State, metres?: number) => {
  const l = s.lang
  return `<p><b><span class="full">${T.seat.from[l]} </span>${seatName(whole(s.ticket), l)}</b>${metres ? `<small>±${metres} m ${T.seat.away[l]}</small>` : ''}</p><button type="button" data-seat="peta" aria-label="${T.seat.back[l]}"><span class="wide">${T.seat.back[l]}</span><span class="tight">${T.seat.map[l]}</span></button>`
}

/** The small card that asks for support; main.ts decides when it may appear. */
export const give = (l: Lang) => `<button type="button" id="nanti" aria-label="${T.give.close[l]}" title="${T.give.close[l]}"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9"/></svg></button>
  <strong>${T.give.title[l]}</strong><p class="ask">${T.give.ask[l]}</p><a class="open" href="${SAWERIA}" data-give target="_blank" rel="noopener">${T.give.button[l]}</a><p class="small"><span>saweria.co/muzakiabdullah.</span> ${T.give.whom[l]}</p>`

const left = (h: number) => `${((h - 5) / 20 * 100).toFixed(2)}%`
export const timeline = (l: Lang) => {
  const bar = (cls: string, [a, b]: readonly number[], name: string) => `<i class="${cls}" style="left:${left(a)};width:${((Math.min(b, 25) - a) / 20 * 100).toFixed(2)}%" title="${name}"></i>`
  return `<div class="time-head"><output id="jam" for="geser"></output><p id="berlaku"></p><button type="button" id="kini">${T.now[l]}</button></div>
    <div class="track">${bar('akses', HOURS.access, T.spans.access[l])}${bar('ruas', HOURS.roads, T.spans.roads[l])}${bar('shuttle', HOURS.shuttle, T.spans.shuttle[l])}
    <input id="geser" type="range" min="5" max="25" step="0.25" aria-label="${T.timeline[l]}">
    <div class="ticks" aria-hidden="true">${[5, 8, 11, 14, 17, 19, 22, 25].map((h) => `<span style="left:${left(h)}">${String(h % 24).padStart(2, '0')}</span>`).join('')}</div></div>`
}

/** `#tiket/cat1/4`, `#tiket/cat1/4/kursi`, `#parkir/fx`, `#jalan/a1` and so on, so any view can be shared. */
export function toHash(s: State) {
  const parts: string[] = [s.tab]
  if (s.tab === 'tiket' && s.ticket) { parts.push(s.ticket.cat); const x = s.ticket.section ?? s.ticket.zone; if (x) parts.push(String(x)) } else if (s.item) parts.push(s.item)
  if (s.tab === 'tiket' && s.seat) parts.push('kursi')
  return `#${parts.join('/')}`
}
export function fromHash(hash: string): Pick<State, 'tab' | 'item' | 'ticket' | 'seat'> {
  const [tab, ...rest] = hash.replace(/^#/, '').split('/'), [a, b] = rest
  if (!TABS.includes(tab as Tab)) return { tab: 'tiket' }
  if (tab === 'tiket') {
    const cat = CATS.find((c) => c.id === a), section = SECTIONS.find((x) => x === b), zone = Number(b), seat = rest[rest.length - 1] === 'kursi'
    const ticket = cat && { cat: cat.id, ...(cat.sections ? section && { section } : zone >= 1 && zone <= 12 && Number.isInteger(zone) && { zone }) }
    return seat ? { tab, ticket: whole(ticket), seat } : { tab, ...(ticket && { ticket }) }
  }
  const known = [...SPOTS.map((x) => x.id), ...PARKING.map((p) => p.id), ...DROPOFF.map((d) => d.id), ...SEGMENTS.map((x) => x.id), ...ROUTES.map((r) => r.id)]
  return { tab: tab as Tab, ...(known.includes(a) && { item: a }) }
}
export { PLAZAS }
