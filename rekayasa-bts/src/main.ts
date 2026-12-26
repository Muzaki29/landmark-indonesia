import { DAYS, jakarta, statusAt, type Lang } from './event'
import { body, fromHash, give, seatBar, tabs, timeline, toHash, type State } from './panel'
import type { City } from './scene'
import { whole, type CatId, type Section } from './seats'
import { T, TABS, atHour, clock, statusText, type Tab } from './text'

const $ = <T extends HTMLElement>(id: string) => {
  const e = document.getElementById(id)
  if (!e) throw new Error(`#${id} is missing`)
  return e as T
}
const canvas = $<HTMLCanvasElement>('peta'), panel = $('panel'), content = $('isi'), bar = $('tab'), grip = $('pegangan'), toast = $('kabar'), time = $('waktu'), tools = $('alat'), tip = $('dukung'), seat = $('kursi')

// Private windows may refuse to store anything; a choice then lasts for this visit.
const recall = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const store = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* see above */ } }
function firstLanguage(): Lang {
  if (/^\/en\b/.test(location.pathname)) return 'en'
  const saved = recall('bahasa')
  if (saved === 'id' || saved === 'en') return saved
  return /^(id|ms|jv|su)\b/i.test(navigator.language) ? 'id' : 'en'
}
const state: State = { lang: firstLanguage(), ...fromHash(location.hash) }
let city: City | null = null, broken = false

/** On a concert day the map opens at the present hour, otherwise when the roads are managed. */
function hourNow() {
  const { day, hour } = jakarta(new Date()), before = jakarta(new Date(Date.now() - 24 * 3600e3)).day
  if (hour <= 1 && (DAYS as readonly string[]).includes(before)) return hour + 24
  return (DAYS as readonly string[]).includes(day) && hour >= 5 ? Math.min(25, hour) : null
}
let hour = Math.round((hourNow() ?? 19.25) * 4) / 4

/** Short message over the map; `stay` keeps it until the next one. */
function say(text: string, stay = false) {
  toast.textContent = text
  toast.hidden = !text
  window.clearTimeout(Number(toast.dataset.timer))
  if (!stay) toast.dataset.timer = String(window.setTimeout(() => { toast.hidden = true }, 3800))
}

function drawTime() {
  $('jam').textContent = clock(hour)
  $('berlaku').textContent = atHour(hour, state.lang)
  const range = $<HTMLInputElement>('geser')
  range.value = String(hour)
  range.setAttribute('aria-valuetext', `${clock(hour)}. ${atHour(hour, state.lang)}`)
}
let waiting = 0
function setHour(h: number) {
  hour = h
  drawTime()
  // Light for a new hour costs a full picture, so a fast drag is thinned out.
  if (!waiting) waiting = window.setTimeout(() => { waiting = 0; city?.setHour(hour) }, 60)
}

function drawShell() {
  const l = state.lang
  document.documentElement.lang = l
  document.title = l === 'id' ? 'Rekayasa lalu lintas konser BTS di GBK: peta 3D, CAT tiket, parkir, shuttle' : 'BTS at GBK Jakarta: 3D traffic map, ticket categories, parking, shuttle'
  $('judul').textContent = T.title[l]
  $('pendek').textContent = T.short[l]
  $('tanggal').textContent = T.dates[l]
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === l)))
  canvas.setAttribute('role', 'img')
  time.innerHTML = timeline(l)
  $('kini').hidden = hourNow() === null
  $('kini').onclick = () => setHour(Math.round((hourNow() ?? 19.25) * 4) / 4)
  $<HTMLInputElement>('geser').oninput = (e) => setHour(Number((e.target as HTMLInputElement).value))
  bar.setAttribute('aria-label', T.panel[l])
  tools.innerHTML = [
    ['pulang', T.reset[l], '<ellipse cx="12" cy="12" rx="9.5" ry="6.5"/><ellipse cx="12" cy="12" rx="4.6" ry="2.6"/>'],
    ['lokasi', T.locate[l], '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'],
    ['bagikan', T.share[l], '<path d="M12 15V3M7.5 7 12 2.8 16.5 7M5 12v8h14v-8"/>'],
  ].map(([id, name, d]) => `<button type="button" id="${id}" aria-label="${name}" title="${name}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg></button>`).join('')
  $('pulang').onclick = () => city?.home()
  drawSeat()
  $('lokasi').onclick = locate
  $('bagikan').onclick = () => void share()
  tip.innerHTML = give(l)
  $('nanti').onclick = later
  drawStatus()
  drawTime()
}

function drawStatus() {
  const s = statusAt(new Date()), tomorrow = s.day === jakarta(new Date(Date.now() + 24 * 3600e3)).day
  $('status').textContent = statusText(s, tomorrow, state.lang)
}

function drawPanel(top = true) {
  const at = content.scrollTop
  bar.innerHTML = tabs(state)
  content.innerHTML = body(state)
  content.setAttribute('aria-labelledby', `tab-${state.tab}`)
  content.scrollTop = top ? 0 : at
  // A phone is driven with: there the route starts from where the driver is.
  if (matchMedia('(pointer: coarse)').matches) content.querySelectorAll<HTMLAnchorElement>('[data-drive]').forEach((a) => { a.href = a.dataset.drive ?? a.href })
  grip.setAttribute('aria-label', document.body.classList.contains('big') ? T.less[state.lang] : T.more[state.lang])
}

/** What belongs to the view from a seat: the bar with the way back, names of the controls, and a page that leaves more room for the picture. */
function drawSeat() {
  const l = state.lang, on = !!state.seat, reset = $('pulang'), name = on ? T.seat.face[l] : T.reset[l]
  if (document.body.classList.toggle('kursi', on) !== !seat.hidden) window.setTimeout(() => city?.resize(), 270)
  seat.hidden = !on
  if (on) seat.innerHTML = seatBar(state, city?.metres(whole(state.ticket)))
  canvas.setAttribute('aria-label', on ? T.seat.canvas[l] : T.mapHint[l])
  canvas.tabIndex = on ? 0 : -1
  reset.setAttribute('aria-label', name)
  reset.title = name
}
/** The view from a seat is about the show, so the clock moves there, and back afterwards. */
let before: number | null = null
function seatClock() {
  if (state.seat && before === null) { before = hour; if (hour < 19 || hour >= 22) setHour(19.5) }
  else if (!state.seat && before !== null) { setHour(before); before = null }
}
function sit(on: boolean) {
  if (on && !city) { say(broken ? T.failed[state.lang] : T.loading[state.lang]); return }
  // The back button of a phone then leads to the map instead of away from the page.
  if (on && !state.seat) history.pushState(null, '', location.href)
  state.seat = on || undefined
  if (on) { state.ticket = whole(state.ticket); sheet(false) }
  show(true)
  if (on) say(T.seat.hint[state.lang])
}

function show(top = false, fly = true) {
  drawPanel(top)
  drawSeat()
  seatClock()
  // Only the part after #: a link such as //name/x would otherwise be read as another site and stop the page.
  history.replaceState(null, '', toHash(state))
  city?.show({ tab: state.tab, lang: state.lang, item: state.item, ticket: state.ticket, seat: state.seat }, fly)
}
function pickTab(tab: Tab) {
  if (tab !== state.tab) { state.tab = tab; state.item = undefined; state.seat = undefined }
  show(true)
}
function pickItem(tab: Tab, item: string) {
  const again = state.tab === tab && state.item === item
  state.tab = tab
  state.seat = undefined
  state.item = again ? undefined : item
  show()
  content.querySelector('[data-item][aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
}
function sheet(big: boolean) {
  document.body.classList.toggle('big', big)
  grip.setAttribute('aria-expanded', String(big))
  grip.setAttribute('aria-label', big ? T.less[state.lang] : T.more[state.lang])
  window.setTimeout(() => city?.resize(), 270)
}

function locate() {
  if (!('geolocation' in navigator)) { say(T.noLocation[state.lang]); return }
  // The position stays on this device; it only moves the marker.
  navigator.geolocation.getCurrentPosition((p) => { if (city && !city.setYou(p.coords.latitude, p.coords.longitude)) say(T.far[state.lang]) }, () => say(T.noLocation[state.lang]), { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 })
}
async function share() {
  const data = { title: T.title[state.lang], url: location.href }
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share(data)
    else { await navigator.clipboard.writeText(data.url); say(T.copied[state.lang]) }
  } catch { /* closing the share menu is not a problem worth reporting */ }
}

// ---- support card: at most once a day, after the visitor has had time to find an answer, never on top of a tap ----
const PATIENCE = 20, today = () => jakarta(new Date()).day
let waited = 0, lastTouch = -Infinity
for (const type of ['pointerdown', 'keydown', 'wheel'] as const) addEventListener(type, () => { lastTouch = performance.now() }, { capture: true, passive: true })
function later() {
  tip.hidden = true
  if (recall('dukung') !== 'sudah') store('dukung', today())
}
if (![today(), 'sudah'].includes(recall('dukung') ?? '')) {
  const timer = window.setInterval(() => {
    if (document.hidden || document.body.classList.contains('big')) return
    if (++waited < PATIENCE || performance.now() - lastTouch < 2500) return
    window.clearInterval(timer)
    tip.hidden = false
  }, 1000)
}
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!tip.hidden) later(); else if (state.seat) sit(false) })
addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-give]')) { store('dukung', 'sudah'); tip.hidden = true } })

document.querySelector('.lang')?.addEventListener('click', (e) => {
  const l = (e.target as HTMLElement).closest<HTMLElement>('[data-lang]')?.dataset.lang as Lang | undefined
  if (!l || l === state.lang) return
  state.lang = l
  store('bahasa', l)
  drawShell()
  show(false, false)
})
bar.addEventListener('click', (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab | undefined; if (t) pickTab(t) })
bar.addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
  if (!step) return
  e.preventDefault()
  pickTab(TABS[(TABS.indexOf(state.tab) + step + TABS.length) % TABS.length])
  document.getElementById(`tab-${state.tab}`)?.focus()
})
content.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button'), d = b?.dataset
  if (!d) return
  if (d.item) pickItem(state.tab, d.item)
  else if (d.seat) sit(d.seat === 'kursi')
  else if (d.cat) {
    const cat = d.cat as CatId, floor = cat === 'vip' || cat === 'floor', old = state.ticket
    state.ticket = old?.cat === cat && !state.seat ? undefined : { cat, ...(floor ? old?.section && { section: old.section } : old?.zone && { zone: old.zone }) }
    if (state.seat) state.ticket = whole(state.ticket)
    show()
  } else if (d.section && state.ticket) { state.ticket = { cat: state.ticket.cat, section: d.section as Section }; show(); if (!state.seat) reveal() }
  else if (d.zone && state.ticket) { state.ticket = { cat: state.ticket.cat, zone: Number(d.zone) }; show(); if (!state.seat) reveal() }
  else return
  // Keyboard users stay on the control they used, which was just drawn again.
  const [key, value] = Object.entries(d)[0]
  content.querySelector<HTMLElement>(key === 'seat' ? '[data-seat]' : `[data-${key}="${value}"]`)?.focus({ preventScroll: true })
})
seat.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-seat]')) { sit(false); content.querySelector<HTMLElement>('[data-seat]')?.focus({ preventScroll: true }) } })
const reveal = () => content.querySelector('.way')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
grip.addEventListener('click', () => sheet(!document.body.classList.contains('big')))
let dragFrom = 0
grip.addEventListener('pointerdown', (e) => { dragFrom = e.clientY; grip.setPointerCapture(e.pointerId) })
grip.addEventListener('pointerup', (e) => { const d = e.clientY - dragFrom; if (Math.abs(d) > 24) sheet(d < 0) })
addEventListener('hashchange', () => {
  const next = fromHash(location.hash), kept = state.seat && next.tab === 'tiket' && !next.seat ? state.ticket : undefined
  // Going back from a seat keeps the ticket that was chosen there.
  Object.assign(state, { item: undefined, ticket: undefined, seat: undefined }, next, kept && { ticket: kept })
  show(true)
})
let sizing = 0
addEventListener('resize', () => { window.clearTimeout(sizing); sizing = window.setTimeout(() => city?.resize(), 160) })
window.setInterval(drawStatus, 30000)

drawShell()
drawPanel()

// A shared link opens on its answer, not at the top of the list.
if (state.seat) seatClock()
else if (state.ticket?.zone || state.ticket?.section) requestAnimationFrame(reveal)
else if (state.item) requestAnimationFrame(() => content.querySelector('[data-item][aria-pressed="true"]')?.scrollIntoView({ block: 'center' }))

async function open3d() {
  say(T.loading[state.lang], true)
  const { City } = await import('./scene')
  city = await City.open(canvas, $('penanda'), '/data', pickItem)
  city.start()
  drawSeat()
  city.show({ tab: state.tab, lang: state.lang, item: state.item, ticket: state.ticket, seat: state.seat })
  city.setHour(hour)
  requestAnimationFrame(() => requestAnimationFrame(() => { canvas.classList.add('ready'); say('') }))
  return city
}
declare global { interface Window { peta: Promise<City | null> } }
window.peta = open3d().catch((e: unknown) => { console.error(e); broken = true; if (state.seat) { state.seat = undefined; show() } say(T.failed[state.lang]); return null })
void panel

// Around a full stadium the network is slow or gone. Once opened, the page keeps working without it.
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => undefined) })
