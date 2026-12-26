import type { Text } from './event'
import { PLAZAS } from './seats'

/**
 * What else is inside GBK on the concert days: where, when and who says so.
 *
 * The promoter's points are read from its own maps (iMe Indonesia, 23 December 2026, slides 3 to 5), whose
 * stadium has the true proportions. The fans' points are places in OpenStreetMap. Where that has none
 * (Jejak Arirang, the bus stops, the car parks, Into Tae Sun, Purple Village) they are measured on a fan map of
 * 26 December against known gates and fields, which is good to about 30 metres.
 */
export const HOSTS = ['promotor', 'pemerintah', 'komunitas'] as const
export type Host = (typeof HOSTS)[number]
/** `inside`: behind the ticket check, where directions from the street would lead to a closed fence. */
export interface Point { name: Text; lat: number; lon: number; inside?: boolean; icon?: string }
export interface Spot { id: string; host: Host; icon: string; name: Text; when: Text; where: Text; more: Text; cite: [id: string, part?: string][]; at: Point[] }

const t = (id: string, en = id): Text => ({ id, en })
const glyph = (d: string) => `<svg viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd"><path d="${d}"/></svg>`
const point = (name: Text, lat: number, lon: number, more: Partial<Point> = {}): Point => ({ name, lat, lon, ...more })
const inside = true, SHOW = t('Hari konser', 'Concert days')

export const SPOTS: Spot[] = [
  {
    id: 'army-zone', host: 'promotor', name: t('ARMY Zone'),
    icon: glyph('M2 6h12v2.4H2V6Zm.9 3.3h4.3V14H2.9V9.3Zm5.9 0h4.3V14H8.8V9.3ZM8 5.4C6.7 2 3.6 2 3.9 4 4 4.9 5.5 5.4 8 5.4Zm0 0C9.3 2 12.4 2 12.1 4 12 4.9 10.5 5.4 8 5.4Z'),
    when: t('26, 27, 29 Desember, 11.00–17.00', '26, 27, 29 December, 11.00–17.00'),
    where: t('Lapangan Madya, lewat jembatan tangga dari ring road', 'Lapangan Madya, over the stair bridge from the ring road'),
    more: t('Untuk anggota ARMY Membership. Bawa gelang tiket hari itu dan QR keanggotaan yang dibuka langsung di aplikasi Weverse; tangkapan layar ditolak. Satu kali kunjungan sehari. Simpan kartu anggota secara offline sebelum berangkat, untuk berjaga-jaga kalau internet di GBK terganggu.', 'For ARMY Membership holders. Bring that day’s ticket wristband and your membership QR, opened live in the Weverse app; screenshots are refused. One visit a day. Save the membership card offline before you leave, in case the network at GBK fails.'),
    cite: [['ime-denah', 'slide 3, 4'], ['army-zone']],
    at: [point(t('ARMY Zone'), -6.21691, 106.80068, { inside })],
  },
  {
    id: 'merchandise', host: 'promotor', name: t('Merchandise resmi', 'Official merchandise'),
    icon: glyph('M3 5.5h10l.8 8.5H2.2L3 5.5Zm2.3 0C5.3 3.3 6.3 2 8 2s2.7 1.3 2.7 3.5H9.3C9.3 4.1 8.9 3.4 8 3.4s-1.3.7-1.3 2.1H5.3Z'),
    when: t('Hari konser, mulai 11.00', 'Concert days, from 11.00'),
    where: t('Lapangan Madya dan empat booth di ring road', 'Lapangan Madya and four booths on the ring road'),
    more: t('Booth VIP ada di sebelah booth utama Lapangan Madya. Di lapangan yang sama ada area makanan dan minuman serta toilet.', 'The VIP booth stands next to the main one at Lapangan Madya. The same field has the food and drink area and toilets.'),
    cite: [['ime-denah', 'slide 3, 4'], ['ime-jadwal']],
    at: [
      point(t('Lapangan Madya'), -6.21736, 106.8003, { inside }), point(t('Ring road barat daya', 'Ring road, south-west'), -6.21974, 106.80141, { inside }), point(t('Ring road selatan', 'Ring road, south'), -6.22037, 106.80285, { inside }),
      point(t('Ring road tenggara', 'Ring road, south-east'), -6.21951, 106.80393, { inside }), point(t('Ring road timur laut', 'Ring road, north-east'), -6.21787, 106.80402, { inside }),
    ],
  },
  {
    id: 'tukar', host: 'promotor', name: t('Tukar e-voucher', 'E-voucher exchange'),
    icon: glyph('M1 4h14v2.6a1.5 1.5 0 0 0 0 2.8V12H1V9.4a1.5 1.5 0 0 0 0-2.8V4Zm8.4 1.2v1.2h1.2V5.2H9.4Zm0 2.2v1.2h1.2V7.4H9.4Zm0 2.2v1.2h1.2V9.6H9.4Z'),
    when: t('Hari konser, 09.00–19.00', 'Concert days, 09.00–19.00'),
    where: t('Basketball Hall, lewat Pintu 2, 5, atau 10', 'Basketball Hall, through Gate 2, 5 or 10'),
    more: t('Bawa identitas asli dengan nama yang sama seperti di e-voucher.', 'Bring original ID with the same name as on the e-voucher; visitors from abroad need their passport.'),
    cite: [['ime-denah', 'slide 2'], ['medcom-tiket']],
    at: [point(t('Basketball Hall'), -6.21515, 106.79864)],
  },
  {
    id: 'salat', host: 'promotor', name: t('Tempat salat', 'Prayer rooms'),
    icon: glyph('M8.3.8a1.7 1.7 0 1 0 1.3 2.7A1.5 1.5 0 1 1 8.3.8ZM8 4.7c2.7 1.5 4 2.9 4 4.5v.6H4v-.6c0-1.6 1.3-3 4-4.5ZM2.5 10.7h11V14H9.6v-1.4a1.6 1.6 0 0 0-3.2 0V14H2.5v-3.3Z'),
    when: SHOW, where: t('Tiga ruang di Lapangan Madya, juga Masjid Al-Bina', 'Three rooms at Lapangan Madya, and Al-Bina Mosque'),
    more: t('Ruang di Lapangan Madya dicapai dari ring road, jadi setelah masuk plaza. Masjid Al-Bina ada di luar ring road, dekat Pintu 3.', 'The rooms at Lapangan Madya are reached from the ring road, so after you enter your plaza. Al-Bina Mosque is outside the ring road, near Gate 3.'),
    cite: [['ime-denah', 'slide 2–4']],
    at: [point(t('Mushola Lapangan Madya', 'Prayer rooms, Lapangan Madya'), -6.21842, 106.80107, { inside }), point(t('Masjid Al-Bina', 'Al-Bina Mosque'), -6.22145, 106.80199)],
  },
  {
    id: 'layanan', host: 'promotor', icon: 'i', name: t('Informasi, medis, toilet', 'Information, medics, toilets'), when: SHOW, where: t('Di sekeliling ring road', 'Around the ring road'),
    more: t('Penitipan barang, barang hilang, dan layanan kebutuhan khusus ada di Lobby Timur. Toilet pria hanya di Zona 2B, 6B, 7B, dan 10B. Toilet wanita ada di semua zona, toilet difabel di semua Zona B dan Zona 12.', 'Bag deposit, lost and found and special needs are at Lobby Timur (east). Men’s toilets are only at Zones 2B, 6B, 7B and 10B. Women’s toilets are at every zone, accessible ones at every Zone B and at Zone 12.'),
    cite: [['ime-denah', 'slide 3–5']],
    at: [
      point(t('Informasi, Lobby Timur', 'Information, Lobby Timur (east)'), -6.21878, 106.80381, { inside }), point(t('Informasi, Lobby Barat', 'Information, Lobby Barat (west)'), -6.21858, 106.8014, { inside }),
      point(t('Medis dekat Plaza Barat', 'Medics near Plaza Barat'), -6.21889, 106.80109, { inside, icon: '+' }), point(t('Medis dekat Plaza Tenggara', 'Medics near Plaza Tenggara'), -6.22023, 106.8033, { inside, icon: '+' }),
      point(t('Medis ring road timur laut', 'Medics, ring road north-east'), -6.21712, 106.80356, { inside, icon: '+' }), point(t('Medis Lapangan Madya', 'Medics, Lapangan Madya'), -6.21794, 106.8003, { inside, icon: '+' }),
    ],
  },
  {
    id: 'purple-village', host: 'pemerintah', name: t('Purple Village'),
    icon: glyph('M8 14 2.6 8.4a3.4 3.4 0 0 1 4.8-4.8l.6.6.6-.6a3.4 3.4 0 0 1 4.8 4.8L8 14Z'),
    when: t('Minggu 27 Desember, 09.00–20.00', 'Sunday 27 December, 09.00–20.00'), where: t('Hutan Kota GBK, masuk lewat Pintu 7', 'Hutan Kota GBK, through Gate 7'),
    more: t('Gratis. Bagian dari Purple Jakarta, program Kementerian Pariwisata dan Pemprov DKI Jakarta. Terdekat dari MRT Istora Mandiri.', 'Free. Part of Purple Jakarta, run by the Ministry of Tourism and the Jakarta government. Istora Mandiri is the nearest MRT station.'),
    cite: [['purple-village']],
    at: [point(t('Purple Village'), -6.22198, 106.80752)],
  },
  {
    id: 'jejak-arirang', host: 'komunitas', name: t('Jejak Arirang'),
    icon: glyph('M6 2.7a2 2 0 0 1 4 0c0 1.6-.9 2.2-.9 3.9H13a1 1 0 0 1 1 1v2.9H2V7.6a1 1 0 0 1 1-1h3.9C6.9 4.9 6 4.3 6 2.7ZM2.6 12h10.8v1.7H2.6V12Z'),
    when: t('26–29 Desember', '26–29 December'), where: t('Parkir Lapangan Panjat Tebing, dekat Pintu 10', 'Climbing wall car park, near Gate 10'),
    more: t('Reli stempel dari penggemar. Pesertanya mendaftar dulu ke penyelenggara.', 'A stamp rally by fans. Places are booked with the organisers beforehand.'),
    cite: [['disway'], ['panduan-arirang']],
    at: [point(t('Jejak Arirang'), -6.21401, 106.80385)],
  },
  {
    id: 'handbanner', host: 'komunitas', name: t('Handbanner', 'Handbanners'),
    icon: glyph('M1.5 3.5h13v6.3h-13V3.5ZM3.5 11H5v3.2H3.5V11Zm7.5 0h1.5v3.2H11V11Z'),
    when: t('Hari konser, selama persediaan ada', 'Concert days, while stocks last'), where: t('Enam titik di kawasan GBK', 'Six spots around the GBK complex'),
    more: t('Dibagikan Arirang Project in Jakarta, pemegang tiket didahulukan. Titik di depan Baseball hanya ada di peta penggemar, belum ada di sumber lain.', 'Handed out by Arirang Project in Jakarta, ticket holders first. The spot by the baseball stadium appears only on a fan map, not in any other source.'),
    cite: [['arirang-project'], ['disway']],
    at: [
      point(t('Patung Bung Karno', 'Bung Karno statue'), -6.222, 106.80518), point(t('Parkir panjat tebing', 'Climbing wall car park'), -6.21401, 106.80385), point(t('Halte Lapangan ABC', 'Bus stop at Lapangan ABC'), -6.21551, 106.8043),
      point(t('Parkir Plaza Timur', 'Plaza Timur car park'), -6.21858, 106.80766), point(t('Halte Parkir Sentosa', 'Bus stop at Parkir Sentosa'), -6.22095, 106.80696), point(t('Halte depan Baseball', 'Bus stop by the baseball stadium'), -6.22059, 106.79891),
    ],
  },
  {
    id: 'just-fun-day', host: 'komunitas', name: t('Just Fun Day'),
    icon: glyph('M8 1.7a6.3 6.3 0 1 1 0 12.6A6.3 6.3 0 0 1 8 1.7ZM5.7 5.5a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Zm4.6 0a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2ZM4.5 9.2a3.6 3.6 0 0 0 7 0h-7Z'),
    when: t('26–29 Desember, mulai 10.00', '26–29 December, from 10.00'), where: t('Lapangan Panahan', 'Lapangan Panahan (archery field)'),
    more: t('Acara kumpul oleh @armyindonesiaa2 dan imagi.space.', 'A gathering by @armyindonesiaa2 and imagi.space.'),
    cite: [['panduan-arirang']],
    at: [point(t('Just Fun Day'), -6.21491, 106.802)],
  },
  {
    id: 'into-tae-sun', host: 'komunitas', name: t('Into Tae Sun'),
    icon: glyph('M8 4.7a3.3 3.3 0 1 1 0 6.6 3.3 3.3 0 0 1 0-6.6ZM7.2 1h1.6v2.4H7.2V1Zm0 11.6h1.6V15H7.2v-2.4ZM1 7.2h2.4v1.6H1V7.2Zm11.6 0H15v1.6h-2.4V7.2ZM2.5 3.6l1.1-1.1 1.7 1.7-1.1 1.1-1.7-1.7Zm8.2 8.2 1.1-1.1 1.7 1.7-1.1 1.1-1.7-1.7ZM2.5 12.4l1.7-1.7 1.1 1.1-1.7 1.7-1.1-1.1Zm8.2-8.2 1.7-1.7 1.1 1.1-1.7 1.7-1.1-1.1Z'),
    when: t('Minggu 27 Desember', 'Sunday 27 December'), where: t('Lahan aspal samping Lapangan Sepak Bola C, dekat Pintu 10', 'Paved strip beside Lapangan Sepak Bola C, near Gate 10'),
    more: t('Perayaan ulang tahun V oleh @Pencit_Ketan.', 'A birthday party for V by @Pencit_Ketan.'),
    cite: [['disway'], ['panduan-arirang']],
    at: [point(t('Into Tae Sun'), -6.21485, 106.80519)],
  },
  {
    id: 'kridaloka', host: 'komunitas', name: t('Booth penggemar lain', 'More fan booths'),
    icon: glyph('M2.6 2.5h10.8L15 6.3a1.8 1.8 0 0 1-3.5.9 1.8 1.8 0 0 1-3.5 0 1.8 1.8 0 0 1-3.5 0A1.8 1.8 0 0 1 1 6.3l1.6-3.8ZM2.4 9.2h11.2V14H2.4V9.2Z'),
    when: t('26, 27, 29 Desember', '26, 27, 29 December'), where: t('Taman Kridaloka'),
    more: t('Beberapa kelompok penggemar membuka booth di taman ini. Acaranya ada di akun tiap penyelenggara.', 'Several fan groups run booths in this park. What is on is posted by each organiser.'),
    cite: [['panduan-arirang']],
    at: [point(t('Taman Kridaloka'), -6.21738, 106.80513)],
  },
  {
    id: 'bomb-cover', host: 'komunitas', name: t('ARMY Bomb cover', 'ARMY Bomb covers'),
    icon: glyph('M8 1.3a4.3 4.3 0 1 1 0 8.6 4.3 4.3 0 0 1 0-8.6ZM6.5 10.8h3v3.1a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-3.1Z'),
    when: SHOW, where: t('Keempat plaza dan Pintu 9', 'All four plazas and Gate 9'),
    more: t('Dari Rasika di Jakartae (RDJ). Titik ini hanya ada di peta penggemar, jadi cek akun penyelenggaranya sebelum berangkat.', 'From Rasika di Jakartae (RDJ). These spots appear only on a fan map, so check the organiser’s account before you go.'),
    cite: [],
    at: [...PLAZAS.map((p) => point(p.name, ...p.at)), point(t('Pintu 9', 'Gate 9'), -6.21278, 106.80621)],
  },
]
