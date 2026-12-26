import type { Text } from './event'

/**
 * Where each ticket sits and which way it goes in, from the promoter's own maps:
 * "SEAT MAP & PRICE" (22 May 2026) and "GBK SPORT COMPLEX MAP", "HOLDING AREA",
 * "RING ROAD", "2nd FLOOR" and "4th FLOOR" (iMe Indonesia, 23 December 2026).
 * On those maps the west side of the stadium is drawn at the top.
 */
export type CatId = 'vip' | 'floor' | 'tribune' | 'cat1' | 'cat2' | 'cat3'
export interface Cat { id: CatId; name: string; color: string; where: Text; sections: boolean }
export const CATS: Cat[] = [
  { id: 'vip', name: 'VIP Package', color: '#9a82cf', sections: true, where: { id: 'Di lapangan, paling dekat panggung.', en: 'On the pitch, closest to the stage.' } },
  { id: 'floor', name: 'Platinum Floor', color: '#f7b3bb', sections: true, where: { id: 'Di lapangan, di belakang VIP.', en: 'On the pitch, behind VIP.' } },
  { id: 'tribune', name: 'Platinum Tribune', color: '#fbc9ce', sections: false, where: { id: 'Tribun lantai 2, baris bawah.', en: '2nd-floor stand, lower rows.' } },
  { id: 'cat1', name: 'CAT 1', color: '#f58084', sections: false, where: { id: 'Tribun lantai 2, baris atas.', en: '2nd-floor stand, upper rows.' } },
  { id: 'cat2', name: 'CAT 2', color: '#ee1d4d', sections: false, where: { id: 'Tribun lantai 4, baris bawah.', en: '4th-floor stand, lower rows.' } },
  { id: 'cat3', name: 'CAT 3', color: '#a3182a', sections: false, where: { id: 'Tribun lantai 4, baris paling atas.', en: '4th-floor stand, top rows.' } },
]
export const SECTIONS = ['A', 'B', 'C', 'D'] as const
export type Section = (typeof SECTIONS)[number]
/** Side of the stadium each section lies on. */
export const SIDE: Record<Section, Text> = { A: { id: 'sisi barat', en: 'west side' }, B: { id: 'sisi utara', en: 'north side' }, C: { id: 'sisi timur', en: 'east side' }, D: { id: 'sisi selatan', en: 'south side' } }

/**
 * `gates`: gates of the GBK complex with a dashed route to this plaza on the promoter's map, nearest first.
 * `at`: latitude and longitude of the middle of the avenue that leads from there to the stadium.
 */
export interface Plaza { id: string; name: Text; at: [lat: number, lon: number]; gates: string; vip: Section[]; floor: Section[]; zones: number[]; reach: Text; place: string }
export const PLAZAS: Plaza[] = [
  {
    id: 'barat', name: { id: 'Plaza Barat', en: 'Plaza Barat (west)' }, at: [-6.21861, 106.79997], gates: '1, 2, 11', vip: ['B', 'C'], floor: ['B', 'C'], zones: [11, 12, 1, 2], place: 'gate-1',
    reach: { id: 'Transjakarta 8N, turun di Istora Senayan. Dari MRT Senayan Mastercard jalan kaki sekitar 1,8 km.', en: 'Transjakarta 8N to the Istora Senayan stop. From Senayan Mastercard MRT it is a walk of about 1.8 km.' },
  },
  {
    id: 'tenggara', name: { id: 'Plaza Tenggara', en: 'Plaza Tenggara (southeast)' }, at: [-6.22138, 106.80466], gates: '5, 6', vip: ['A', 'D'], floor: [], zones: [2, 3, 4, 5], place: 'gate-5',
    reach: { id: 'Transjakarta, turun di Halte Senayan Bank Jakarta. MRT terdekat Senayan Mastercard.', en: 'Transjakarta to the Senayan Bank Jakarta stop. Nearest MRT is Senayan Mastercard.' },
  },
  {
    id: 'timur', name: { id: 'Plaza Timur', en: 'Plaza Timur (east)' }, at: [-6.21859, 106.80554], gates: '7, 9', vip: [], floor: ['A', 'D'], zones: [5, 6, 7, 8], place: 'gate-7',
    reach: { id: 'MRT, turun di Istora Mandiri. Bus shuttle juga berhenti di Pintu 7.', en: 'MRT to Istora Mandiri. The shuttle bus also stops at Gate 7.' },
  },
  {
    id: 'utara', name: { id: 'Plaza Utara', en: 'Plaza Utara (north)' }, at: [-6.21615, 106.80273], gates: '10, 9, 11', vip: [], floor: ['B', 'C'], zones: [8, 9, 10, 11], place: 'gate-10',
    reach: { id: 'Transjakarta 1B, 1F, atau 8N, turun di Taman Ria. Bus shuttle juga berhenti di Pintu 10.', en: 'Transjakarta 1B, 1F or 8N to the Taman Ria stop. The shuttle bus also stops at Gate 10.' },
  },
]

/**
 * Gates in the fence around the ring road, by angle (see zoneAngle). The promoter's map leads the four plazas in and
 * puts a no-entry sign on the other four. Its own letters A to D are sponsor booths, so the gate letters
 * come from a fan map of 26 December, whose gates lie at the same angles.
 */
export const RING: { id: string; angle: number; plaza?: string }[] = [
  { id: 'A', angle: 0, plaza: 'barat' }, { id: 'B', angle: 49 }, { id: 'C', angle: 90 }, { id: 'D', angle: 128, plaza: 'tenggara' },
  { id: 'E', angle: 180, plaza: 'timur' }, { id: 'F', angle: 232 }, { id: 'G', angle: 270, plaza: 'utara' }, { id: 'H', angle: 307 },
]

/** Tickets on the pitch use one of two doors in the ring road; a third, the yellow one, is not for the audience. */
export const DOORS = { merah: 90, biru: 240, kuning: 300 } as const
export const pitchDoor = (s: Section): Text => (s === 'A' || s === 'D' ? { id: 'Pintu Merah', en: 'Red Door (Pintu Merah)' } : { id: 'Pintu Biru', en: 'Blue Door (Pintu Biru)' })

export interface Ticket { cat: CatId; section?: Section; zone?: number }
/** The same ticket with a section or zone filled in, so that it names one place to look from. */
export function whole(t?: Ticket): Ticket {
  const cat = CATS.find((c) => c.id === t?.cat) ?? CATS[3]
  return cat.sections ? { cat: cat.id, section: t?.section ?? 'A' } : { cat: cat.id, zone: t?.zone ?? 1 }
}
export function plazasFor(t: Ticket): Plaza[] {
  const { cat, section, zone } = t
  if (cat === 'vip') return section ? PLAZAS.filter((p) => p.vip.includes(section)) : []
  if (cat === 'floor') return section ? PLAZAS.filter((p) => p.floor.includes(section)) : []
  return zone ? PLAZAS.filter((p) => p.zones.includes(zone)) : []
}

/** Degrees around the stadium from the middle of the west side, going south first, as zones and doors are numbered. */
export const zoneAngle = (zone: number) => 15 + 30 * (zone - 1)
/** Doors in the stands: 1 to 46 on the second floor, 47 to 94 on the fourth. */
export const doorAngle = (door: number) => 3.75 + 7.5 * (door <= 46 ? door : door - 47)
export const zoneOfDoor = (door: number) => Math.floor(doorAngle(door) / 30) + 1
/** Doors that open into a zone, for one of the stands. */
export const doorsOf = (zone: number, cat: CatId) => {
  const upper = cat === 'cat2' || cat === 'cat3', [first, last] = upper ? [47, 94] : [1, 46]
  return Array.from({ length: last - first + 1 }, (_, i) => first + i).filter((d) => zoneOfDoor(d) === zone)
}

/** Official times of every concert day. */
export const SCHEDULE: { at: number; name: Text }[] = [
  { at: 11, name: { id: 'Gerbang area dan penjualan merchandise dibuka', en: 'Venue gates and merchandise booths open' } },
  { at: 15, name: { id: 'Pintu VIP dibuka untuk sound check', en: 'VIP doors open for the sound check' } },
  { at: 16, name: { id: 'Sound check mulai', en: 'Sound check starts' } },
  { at: 16.5, name: { id: 'Pintu umum dibuka', en: 'General doors open' } },
  { at: 19, name: { id: 'Konser mulai', en: 'Show starts' } },
]
