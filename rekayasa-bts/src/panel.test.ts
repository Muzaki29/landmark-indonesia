import { describe, expect, it } from 'vitest'
import { DROPOFF, PARKING, ROUTES, SEGMENTS, SOURCES } from './event'
import { AREAS, GUIDE, SAWERIA, body, fromHash, give, placeOf, ranges, routeLink, seatBar, tabs, toHash, type State } from './panel'
import { CATS, SECTIONS } from './seats'
import { HOSTS, SPOTS } from './spots'
import { TABS, atHour, clock, statusText } from './text'

const at = (more: Partial<State> = {}): State => ({ tab: 'tiket', lang: 'id', ...more })

describe('links that open one view', () => {
  it('survives a round trip for every kind of choice', () => {
    const views: State[] = [
      ...TABS.map((tab) => at({ tab })), at({ ticket: { cat: 'cat2' } }), at({ ticket: { cat: 'cat3', zone: 9 } }),
      ...SECTIONS.map((section) => at({ ticket: { cat: 'vip', section } })), at({ ticket: { cat: 'floor', section: 'C' }, seat: true }), at({ ticket: { cat: 'cat2', zone: 12 }, seat: true }), ...SPOTS.map((x) => at({ tab: 'gbk', item: x.id })), ...PARKING.map((p) => at({ tab: 'parkir', item: p.id })), ...ROUTES.map((r) => at({ tab: 'jalan', item: r.id })),
    ]
    for (const v of views) expect({ ...at(), ...fromHash(toHash(v)) }).toEqual(v)
  })

  it('falls back to the ticket tab for anything it does not know', () => {
    expect(fromHash('')).toEqual({ tab: 'tiket' })
    expect(fromHash('#<img src=x>')).toEqual({ tab: 'tiket' })
    expect(fromHash('#tiket/cat1/13')).toEqual({ tab: 'tiket', ticket: { cat: 'cat1' } })
    expect(fromHash('#parkir/tidak-ada')).toEqual({ tab: 'parkir' })
  })

  it('opens a view from a seat even when the link leaves out which one', () => {
    expect(fromHash('#tiket/kursi')).toEqual({ tab: 'tiket', seat: true, ticket: { cat: 'cat1', zone: 1 } })
    expect(fromHash('#tiket/vip/kursi')).toEqual({ tab: 'tiket', seat: true, ticket: { cat: 'vip', section: 'A' } })
    expect(fromHash('#parkir/kursi')).toEqual({ tab: 'parkir' })
  })
})

describe('panel', () => {
  it('lists every official item in both languages and never leaves a gap in the text', () => {
    for (const lang of ['id', 'en'] as const) {
      for (const tab of TABS) expect(body(at({ tab, lang }))).not.toMatch(/undefined|NaN|\[object/)
      expect(tabs(at({ lang }))).not.toContain('undefined')
      for (const p of PARKING) expect(body(at({ tab: 'parkir', lang }))).toContain(p.name)
      for (const d of DROPOFF) expect(body(at({ tab: 'antar', lang }))).toContain(d.name)
      for (const s of SEGMENTS) expect(body(at({ tab: 'jalan', lang }))).toContain(s.name)
    }
  })

  it('groups all 19 parking sites once, each with a position for directions', () => {
    const all = Object.values(AREAS).flat()
    expect([...all].sort((a, b) => a - b)).toEqual(PARKING.map((p) => p.no))
    for (const x of [...PARKING, ...DROPOFF]) {
      const [lat, lon] = placeOf(x.id)
      expect(lat).toBeGreaterThan(-6.24); expect(lat).toBeLessThan(-6.18)
      expect(lon).toBeGreaterThan(106.79); expect(lon).toBeLessThan(106.83)
    }
  })

  it('names an official source under the heading of every tab, in both languages', () => {
    for (const lang of ['id', 'en'] as const) for (const tab of TABS) {
      const line = body(at({ tab, lang })).match(/<p class="src">.*?<\/p>/)?.[0] ?? '', links = [...line.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
      expect(links.length).toBeGreaterThan(0)
      for (const url of links) expect(SOURCES.find((x) => x.url[lang] === url)?.official).toBe(true)
    }
    expect(body(at({ tab: 'jalan' }))).toContain('https://dishub.jakarta.go.id/')
  })

  it('tells who gets the support money', () => {
    expect(SAWERIA).toBe('https://saweria.co/muzakiabdullah')
    for (const tab of TABS) expect(body(at({ tab }))).toContain(`href="${SAWERIA}" data-give`)
    expect(give('id')).toContain('bukan Dishub, GBK, promotor, atau BTS')
    expect(give('en')).toContain('not to Dishub')
  })

  it('offers the view from every category, and says it is an estimate', () => {
    for (const lang of ['id', 'en'] as const) for (const c of CATS) {
      const ticket = c.sections ? { cat: c.id, section: 'B' as const } : { cat: c.id, zone: 7 }
      expect(body(at({ lang, ticket }))).toContain('data-seat="kursi"')
      const html = body(at({ lang, ticket, seat: true })), bar = seatBar(at({ lang, ticket, seat: true }), 95)
      expect(html).toContain(lang === 'id' ? 'Pandangan ini perkiraan' : 'This view is an estimate')
      expect(html).toContain('https://www.instagram.com/reel/DXZVHC3D1Fs/')
      expect(html + bar).not.toMatch(/undefined|NaN|\[object/)
      expect(bar).toContain(c.name); expect(bar).toContain('95 m'); expect(bar).toContain('data-seat="peta"')
    }
  })

  it('answers a ticket with its plaza, gates and stand doors', () => {
    const html = body(at({ ticket: { cat: 'cat1', zone: 4 } }))
    expect(html).toContain('Plaza Tenggara')
    expect(html).toContain('<dd>5 dan 6</dd>')
    expect(html).toContain('<dt>Gate stadion</dt><dd>D</dd>')
    expect(html).toContain('12–15')
    expect(body(at({ ticket: { cat: 'vip', section: 'C' } }))).toContain('Pintu Biru')
    expect(ranges([1, 2, 3, 46])).toBe('1–3, 46')
    expect(body(at({ ticket: { cat: 'cat2', zone: 12 } }))).toContain('<dd>1, 2, dan 11</dd>')
    expect(body(at({ ticket: { cat: 'cat2', zone: 9 }, lang: 'en' }))).toContain('<dd>10, 9 and 11</dd>')
  })
})

describe('places inside GBK', () => {
  it('lists each one with its days, and opens on what to know', () => {
    for (const lang of ['id', 'en'] as const) for (const x of SPOTS) {
      const shut = body(at({ tab: 'gbk', lang })), open = body(at({ tab: 'gbk', lang, item: x.id }))
      expect(shut).toContain(`<b>${x.name[lang]}</b><small>${x.when[lang]}<br>${x.where[lang]}</small>`)
      expect(shut).not.toContain(x.more[lang])
      expect(open).toContain(x.more[lang])
      if (x.at.length > 1) for (const p of x.at) expect(open).toContain(p.name[lang])
      expect(open).not.toMatch(/undefined|NaN|\[object/)
    }
  })

  it('puts all of them within the complex', () => {
    for (const p of SPOTS.flatMap((x) => x.at)) {
      // Jl. Asia Afrika to Gatot Subroto, Gerbang Pemuda to Sudirman.
      expect(p.lon).toBeGreaterThan(106.798); expect(p.lon).toBeLessThan(106.809)
      expect(p.lat).toBeGreaterThan(-6.224); expect(p.lat).toBeLessThan(-6.2125)
    }
  })

  it('never passes a fan project off as official', () => {
    const official = (id: string) => SOURCES.find((x) => x.id === id)?.official
    for (const x of SPOTS) {
      for (const [id] of x.cite) expect(official(id), `${x.id}: ${id}`).toBeDefined()
      expect(x.cite.some(([id]) => official(id)), x.id).toBe(x.host === 'promotor')
    }
    const html = body(at({ tab: 'gbk' })), heads = HOSTS.map((h) => html.indexOf({ promotor: 'Dari promotor', pemerintah: 'Program pemerintah', komunitas: 'Dibuat penggemar, bukan promotor' }[h]))
    expect(heads.every((n) => n > 0)).toBe(true)
    for (const x of SPOTS) { const n = html.indexOf(`data-item="${x.id}"`), k = HOSTS.indexOf(x.host); expect(n).toBeGreaterThan(heads[k]); if (heads[k + 1]) expect(n).toBeLessThan(heads[k + 1]) }
    // A place known from one fan map only says so.
    for (const x of SPOTS) if (!x.cite.length) expect(x.more.id).toContain('hanya ada di peta penggemar')
  })

  it('gives directions only to what can be reached from the street', () => {
    const links = (item?: string) => [...body(at({ tab: 'gbk', item })).matchAll(/class="go" href="[^"]+destination=([-\d.,]+)"/g)].map((m) => m[1])
    const open = SPOTS.filter((x) => x.at.length === 1 && !x.at[0].inside)
    expect(links()).toEqual(open.map((x) => `${x.at[0].lat},${x.at[0].lon}`))
    expect(links('army-zone')).toEqual(links())
    expect(body(at({ tab: 'gbk', item: 'army-zone' }))).toContain('Masuk dulu lewat plaza di tiket Anda')
    expect(links('handbanner')).toHaveLength(open.length + 6)
    expect(links('salat')).toHaveLength(open.length + 1)
  })
})

describe('detours', () => {
  it('follows the streets Dishub listed, in the same order', () => {
    // tools/pack.py jalur writes these again after a change in event.ts.
    for (const r of ROUTES) expect(GUIDE[r.id].steps.map((s) => s.street)).toEqual(r.streets.map((s) => s.replace(' (putar balik)', '')))
  })

  it('has distances that add up', () => {
    for (const r of ROUTES) {
      const { km, steps } = GUIDE[r.id], sum = steps.reduce((a, s) => a + s.metres, 0) / 1000
      // What the listed distances leave over is the last street.
      expect(km - sum).toBeGreaterThan(0.1); expect(km - sum).toBeLessThan(3)
      expect(steps.slice(0, -1).every((s) => s.metres > 100)).toBe(true)
    }
  })

  it('opens in Google Maps with no more stops than a phone accepts', () => {
    for (const r of ROUTES) for (const drive of [false, true]) {
      const q = new URL(routeLink(r.id, drive)).searchParams, points = [q.get('origin'), ...(q.get('waypoints') ?? '').split('|'), q.get('destination')].filter((p) => p !== null)
      expect(q.get('waypoints')?.split('|').length).toBeLessThanOrEqual(3)
      expect(q.has('origin')).toBe(!drive)
      expect(q.get('avoid')).toBe('tolls')
      for (const p of points) { const [lat, lon] = p.split(',').map(Number); expect(lat).toBeGreaterThan(-6.26); expect(lat).toBeLessThan(-6.16); expect(lon).toBeGreaterThan(106.77); expect(lon).toBeLessThan(106.88) }
    }
  })

  it('shows distance, streets, odd-even roads and the source once opened', () => {
    const html = body(at({ tab: 'jalan', item: 'a1' }))
    expect(html).toContain('<b>7,9 km</b> lewat 10 ruas jalan')
    expect(html).toContain('Panglima Polim, Gatot Subroto, dan S. Parman')
    expect(html).toContain('slide 4, jalur A1')
    expect(body(at({ tab: 'jalan', item: 'a1', lang: 'en' }))).toContain('<b>7.9 km</b> along 10 roads')
    expect(html).not.toMatch(/&(?!amp;)/)
  })
})

describe('words about time', () => {
  it('writes hours after midnight as clock times', () => {
    expect([clock(5), clock(19.25), clock(25)]).toEqual(['05.00', '19.15', '01.00'])
  })
  it('names what applies at an hour', () => {
    expect(atHour(12, 'id')).toBe('Akses kendaraan ke GBK dibatasi.')
    expect(atHour(20, 'en')).toBe('Five roads managed, vehicle access to GBK restricted, shuttle buses running.')
    expect(atHour(23, 'id')).toBe('Bus shuttle jalan.')
  })
  it('keeps the status line short enough for one line on a phone', () => {
    for (const state of ['before', 'open', 'access', 'roads', 'late', 'gap', 'done'] as const) for (const lang of ['id', 'en'] as const)
      expect(statusText({ state, day: '2026-12-26' }, true, lang).length).toBeLessThanOrEqual(50)
  })
})
