import * as THREE from 'three'

export interface Mark {
  id: string
  kind: 'gate' | 'plaza' | 'ring' | 'p' | 'hex' | 'station' | 'stop' | 'road' | 'step' | 'end' | 'land' | 'cat' | 'zone' | 'door' | 'shut' | 'seat' | 'you'
  /** trusted markup built by this app, never text from outside */
  html: string
  at: [number, number, number]
  /** higher ones win when two would overlap */
  weight: number
  tone?: string
  /** farthest camera distance at which it is still shown */
  reach?: number
  /** its name comes last, where room is left once every sign has a place */
  shy?: boolean
  /** from afar, a single sign stands for all that share this */
  only?: string
  onPick?: () => void
}
interface Placed extends Mark { box: HTMLElement; w: number; h: number; on: boolean; left: boolean; bare: boolean; pos: THREE.Vector3 }
type Box = [left: number, top: number, right: number, bottom: number]
/** Camera distance from which `only` counts. */
const AFAR = 1500
/** Pixels a chosen sign may move aside when another one is close, so that none of its places stays hidden. */
const ASIDE = [[0, 0], [-16, 0], [16, 0], [0, 16], [0, -16]]
/** A sign without its name: 28 px and the outline. It may touch the next one. */
const alone = (x: number, y: number): Box => [x - 16.5, y - 15.5, x + 14.5, y + 15.5]
/** These start at their symbol instead of being centred. */
const BESIDE = new Set<Mark['kind']>(['p', 'hex', 'station', 'stop'])
/** These matter most, so they slide along the edge instead of disappearing when their place is just inside the view. */
const SLIDES = new Set<Mark['kind']>(['plaza', 'gate', 'end', 'seat', 'road'])

/** Signs that stand on the map. They are page elements, so they stay sharp and readable at any zoom. */
export class Labels {
  private marks: Placed[] = []
  private v = new THREE.Vector3()

  constructor(private root: HTMLElement) {}

  set(marks: Mark[]) {
    this.root.replaceChildren()
    this.marks = marks.map((m) => {
      const box = document.createElement('div')
      box.className = `mark m-${m.kind}${m.tone ? ` ${m.tone}` : ''}`
      const inner = document.createElement(m.onPick ? 'button' : 'div')
      inner.innerHTML = m.html
      // The panel offers the same choices as real list items, so markers stay out of the tab order.
      if (m.onPick) { inner.tabIndex = -1; inner.addEventListener('click', m.onPick) }
      box.append(inner)
      this.root.append(box)
      return { ...m, box, w: 0, h: 0, on: false, left: false, bare: false, pos: new THREE.Vector3(...m.at) }
    }).sort((a, b) => b.weight - a.weight)
    for (const m of this.marks) { const r = (m.box.firstElementChild as HTMLElement); m.w = r.offsetWidth; m.h = r.offsetHeight }
  }

  /** Put every sign where its place is on screen; `free` is the part of the window not covered by panels. */
  place(camera: THREE.PerspectiveCamera, width: number, height: number, free: DOMRect, distance: number) {
    const taken: Box[] = [], names: (() => void)[] = [], seen = new Set<string>()
    const clear = ([l, t, r, b]: Box, own?: Box) => l > free.left && r < free.right && t > free.top && b < free.bottom && !taken.some((o) => o !== own && l < o[2] && r > o[0] && t < o[3] && b > o[1])
    const flag = (m: Placed, key: 'on' | 'left' | 'bare', value: boolean) => { if (m[key] !== value) { m[key] = value; m.box.classList.toggle(key, value) } }
    const write = () => { for (const name of names.splice(0)) name() }
    let rank = 2
    for (const m of this.marks) {
      // Names follow the signs of their own rank: what is chosen, the rest, then fence letters and surroundings.
      const now = m.weight < 30 ? 0 : m.weight < 90 ? 1 : 2
      if (now !== rank) { write(); rank = now }
      const p = this.v.copy(m.pos).project(camera), up = m.kind === 'seat' ? m.h / 2 + 12 : 0
      let x = (p.x + 1) / 2 * width, y = (1 - p.y) / 2 * height
      if (SLIDES.has(m.kind) && x > free.left - 20 && x < free.right + 20 && y > free.top - 20 && y < free.bottom + 20) {
        x = Math.min(Math.max(x, free.left + m.w / 2 + 4), free.right - m.w / 2 - 4)
        y = Math.min(Math.max(y, free.top + up + m.h / 2 + 4), free.bottom - m.h / 2 - 4)
      }
      const [dx, dy] = (m.shy && rank === 2 && ASIDE.find(([i, j]) => clear(alone(x + i, y + j)))) || ASIDE[0]
      x += dx; y += dy
      const beside = BESIDE.has(m.kind)
      const box = (w: number, left: boolean): Box => { const l = (beside ? (left ? x - w + 15 : x - 15) : x - w / 2) - 3; return [l, y - up - m.h / 2 - 3, l + w + 6, y - up + m.h / 2 + 3] }
      const left = !m.shy && beside && m.w > 40 && x + m.w - 12 > free.right, own = m.shy ? alone(x, y) : box(m.w, left)
      const on = p.z < 1 && distance < (m.reach ?? Infinity) && !(m.only && distance > AFAR && seen.has(m.only)) && clear(own)
      if (on) {
        taken.push(own)
        if (m.only) seen.add(m.only)
        m.box.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
      }
      if (!m.shy) flag(m, 'left', left)
      else if (on) names.push(() => {
        const side = [false, true].find((l) => clear(box(m.w, l), own))
        flag(m, 'bare', side === undefined)
        if (side !== undefined) { flag(m, 'left', side); taken.push(box(m.w, side)) }
      })
      if (on !== m.on) m.box.style.visibility = on ? 'visible' : 'hidden'
      flag(m, 'on', on)
    }
    write()
  }
}
