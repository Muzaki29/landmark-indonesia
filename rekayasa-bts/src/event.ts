/**
 * Traffic plan for the BTS concerts at Gelora Bung Karno, 26, 27 and 29 December 2026.
 *
 * Source of record: Dishub DKI Jakarta, its press release of 23 December 2026, the
 * eight slides "Rekayasa Lalu Lintas Konser BTS" (25 December, Indonesian and
 * English) and "Diantar atau bawa kendaraan?" (same day). Where news sites differ,
 * the slides win; for bus hours the operator, Transjakarta (25 December), adds to them.
 * Nothing here is guessed. SOURCES holds the links, shown on every tab.
 */
export type Lang = 'id' | 'en'
export type Text = Record<Lang, string>

export interface Source { id: string; official: boolean; name: Text; url: Text }
const both = (url: string): Text => ({ id: url, en: url })
export const SOURCES: Source[] = [
  { id: 'dishub-situs', official: true, name: { id: 'siaran pers Dishub DKI Jakarta, 23 Desember 2026', en: 'Dishub DKI Jakarta press release, 23 December 2026 (in Indonesian)' }, url: both('https://dishub.jakarta.go.id/dukung-konser-bts-di-jakarta-dishub-dki-siapkan-shuttle-bus-gratis-perpanjang-layanan-transportasi-umum-hingga-pukul-02-00-wib-dan-terjunkan-80-petugas/') },
  { id: 'dishub-ig', official: true, name: { id: 'Instagram Dishub DKI Jakarta, 25 Desember 2026', en: 'Dishub DKI Jakarta on Instagram, 25 December 2026' }, url: { id: 'https://www.instagram.com/p/DhW-lIqGN59/', en: 'https://www.instagram.com/p/DhXurTeGCUL/' } },
  { id: 'dishub-antar', official: true, name: { id: 'Dishub DKI Jakarta, “Diantar atau bawa kendaraan?”, 25 Desember 2026', en: 'Dishub DKI Jakarta, drop-off and parking guide, 25 December 2026' }, url: both('https://www.instagram.com/p/DhWvfZxGMxt/') },
  { id: 'dishub-mrt', official: true, name: { id: 'Dishub DKI Jakarta, pintu keluar menuju MRT, 25 Desember 2026', en: 'Dishub DKI Jakarta, gates for the MRT, 25 December 2026' }, url: both('https://www.instagram.com/dishubdkijakarta/reel/DhXTIMJTzdZ/') },
  { id: 'transjakarta', official: true, name: { id: 'Instagram Transjakarta, 25 Desember 2026', en: 'Transjakarta on Instagram, 25 December 2026' }, url: both('https://www.instagram.com/p/DhW4Bc2mkgn/') },
  { id: 'dishub-ganjil', official: true, name: { id: 'Dishub DKI Jakarta, ganjil genap ditiadakan 24–25 Desember 2026', en: 'Dishub DKI Jakarta, odd-even rule lifted on 24–25 December 2026' }, url: both('https://www.instagram.com/p/DhCxxfSpXK4/') },
  { id: 'ime-denah', official: true, name: { id: 'denah venue iMe Indonesia, 23 Desember 2026', en: 'iMe Indonesia venue map, 23 December 2026' }, url: both('https://www.instagram.com/p/DhR06I6I5oj/') },
  { id: 'ime-jadwal', official: true, name: { id: 'jadwal acara iMe Indonesia', en: 'iMe Indonesia event schedule' }, url: both('https://www.instagram.com/p/DhKGlQWpGO_/') },
  ...([
    ['medcom-pintu', 'Medcom: pembagian pintu masuk dan rute, 24 Desember 2026', 'https://www.medcom.id/hiburan/konserphoria/ob3ygV8K-jangan-salah-arah-ini-pembagian-pintu-masuk-dan-rute-konser-bts-di-gbk-2026'],
    ['medcom-tiket', 'Medcom: penukaran tiket, 21 Desember 2026', 'https://www.medcom.id/hiburan/konserphoria/VNxAExqb-jadwal-dan-lokasi-penukaran-tiket-konser-bts-di-gbk-jakarta-2026-cek-syarat-dan-ketentuannya'],
    ['kumparan', 'kumparan: rekayasa lalu lintas dan 19 titik parkir', 'https://www.instagram.com/p/DhXY4KHnP76/'],
    ['detik', 'detikNews, 25 Desember 2026', 'https://news.detik.com/berita/d-8813397/ada-rekayasa-lalin-di-kawasan-gbk-saat-konser-bts-simak-infonya'],
    ['medcom-ganjil', 'Medcom: jam dan ruas ganjil genap, 21 Desember 2026', 'https://www.medcom.id/otomotif/mobil/aNr1EMaK-jadwal-ganjil-genap-jakarta-pagi-dan-sore-hari'],
    ['video-stadion', 'Video: Instagram @stadionlovers', 'https://www.instagram.com/reel/DXZVHC3D1Fs/'],
    ['army-zone', 'Sindonews: jam dan syarat ARMY Zone', 'https://www.rctiplus.com/news/detail/sindonews/5542296/army-zone-konser-bts-jakarta-dibuka-26-29-desember-2026--ini-syarat-dan-cara-ambil-special-gift'],
    ['purple-village', 'Metro TV: Purple Village di GBK', 'https://www.metrotvnews.com/read/ba4Cvmg6-ada-purple-village-di-gbk-saat-konser-bts-ini-daftar-aktivitasnya'],
    ['disway', 'Disway: fan project konser BTS di Jakarta', 'https://harian.disway.id/read/984298/aneka-fan-project-sambut-konser-bts-di-jakarta-ada-purple-jakarta-hingga-ulang-tahun-v'],
    ['arirang-project', 'Arirang Project in Jakarta (komunitas)', 'https://arirangjakartaproject.com/'],
    ['panduan-arirang', 'ARIRANG Jakarta Guide dari Poryu Studio (komunitas)', 'https://poryu.online/_blob/'],
    ['kompas-ganjil', 'Kompas: ganjil genap selama libur Natal dan Tahun Baru, 22 Desember 2026', 'https://megapolitan.kompas.com/read/2026/12/22/16453211/ganjil-genap-jakarta-ditiadakan-selama-4-hari-libur-natal-tahun-baru'],
  ].map(([id, name, url]) => ({ id, official: false, name: both(name), url: both(url) }))),
]

/** Concert days, in Jakarta time. */
export const DAYS = ['2026-12-26', '2026-12-27', '2026-12-29'] as const
/** Hours in Jakarta time, as decimals. */
export const HOURS = { access: [5, 22], roads: [19, 21.5], shuttle: [14, 25] } as const

export interface Segment { id: string; name: string; part?: Text }
export const SEGMENTS: Segment[] = [
  { id: 'gerbang-pemuda', name: 'Jl. Gerbang Pemuda' },
  { id: 'asia-afrika', name: 'Jl. Asia Afrika' },
  { id: 'pintu-satu', name: 'Jl. Pintu Satu Senayan' },
  { id: 'sudirman', name: 'Jl. Jenderal Sudirman', part: { id: 'dari Patung Pemuda Membangun sampai Jl. Gatot Subroto', en: 'from the Pemuda Membangun statue to Jl. Gatot Subroto' } },
  { id: 'gatot-subroto', name: 'Jl. Gatot Subroto', part: { id: 'dari Jl. Gerbang Pemuda sampai Simpang Susun Semanggi', en: 'from Jl. Gerbang Pemuda to the Semanggi interchange' } },
]

export interface Route {
  /** code used on the official map */
  id: string
  from: string
  to: string
  streets: string[]
  /** passes roads that are themselves managed from 19.00 to 21.30 */
  managed?: string[]
}
export const ROUTES: Route[] = [
  { id: 'a1', from: 'Blok M', to: 'Slipi', streets: ['Panglima Polim', 'Kyai Maja', 'Pati Unus', 'Pakubuwono VI', 'Hang Lekir 2', 'Hang Lekir I', 'Asia Afrika', 'Gerbang Pemuda', 'Gatot Subroto', 'Letjen S. Parman'], managed: ['Asia Afrika', 'Gerbang Pemuda'] },
  { id: 'a2', from: 'Blok M', to: 'Tanah Abang', streets: ['Panglima Polim', 'Trunojoyo', 'Gunawarman', 'Senopati', 'Suryo', 'Kapten Tendean', 'Terusan HR Rasuna Said', 'HR Rasuna Said', 'Prof. Dr. Satrio', 'KH Mas Mansyur'] },
  { id: 'a3', from: 'Blok M', to: 'Kampung Melayu', streets: ['Panglima Polim', 'Trunojoyo', 'Wolter Monginsidi', 'Gunawarman', 'Senopati', 'Suryo', 'Kapten Tendean', 'Terusan HR Rasuna Said', 'Prof. Dr. Satrio (putar balik)', 'Raya Casablanca'] },
  { id: 'b1', from: 'Tanah Abang', to: 'Blok M', streets: ['KH Mas Mansyur', 'Prof. Dr. Satrio (putar balik)', 'Jenderal Sudirman', 'Gatot Subroto', 'Terusan HR Rasuna Said', 'Kapten Tendean', 'Wolter Monginsidi', 'Trunojoyo'] },
  { id: 'b2', from: 'Harmoni', to: 'Blok M', streets: ['Majapahit', 'Medan Merdeka Barat', 'MH Thamrin', 'Jenderal Sudirman', 'Gatot Subroto', 'Terusan HR Rasuna Said', 'Kapten Tendean', 'Wolter Monginsidi', 'Trunojoyo'] },
  { id: 'c1', from: 'Slipi', to: 'Blok M', streets: ['Letjen S. Parman', 'Tentara Pelajar', 'Teuku Nyak Arief', 'Kebayoran Baru', 'Pakubuwono VI', 'Bumi', 'Kyai Maja', 'Panglima Polim'] },
  { id: 'd1', from: 'Pancoran / Cawang', to: 'Slipi', streets: ['MT Haryono', 'Gatot Subroto', 'Kapten Tendean', 'Wolter Monginsidi', 'Trunojoyo', 'Kyai Maja', 'Pati Unus', 'Pakubuwono VI', 'Hang Lekir 2', 'Hang Lekir I', 'Asia Afrika', 'Gerbang Pemuda', 'Gatot Subroto', 'Letjen S. Parman'], managed: ['Asia Afrika', 'Gerbang Pemuda'] },
]

export interface Place { id: string; name: string; note?: Text }
/** Drop-off and pick-up points, numbered as on the official map. */
export const DROPOFF: Place[] = [
  { id: 'layby-1', name: 'Lay-by Pintu 1 GBK', note: { id: 'di Jl. Asia Afrika', en: 'on Jl. Asia Afrika' } },
  { id: 'koni', name: 'Gedung KONI' },
  { id: 'pintu-4', name: 'Pintu 4 GBK' },
  { id: 'wisma-fajar', name: 'Wisma Fajar' },
  { id: 'wisma-serbaguna', name: 'Wisma Serbaguna' },
]

export interface Parking { no: number; id: string; name: string; cars: number; motorbikes: number }
/** Official parking sites with capacity, numbered as in the Dishub table. */
export const PARKING: Parking[] = [
  { no: 1, id: 'fx', name: 'FX Sudirman', cars: 503, motorbikes: 850 },
  { no: 2, id: 'plaza-senayan', name: 'Plaza Senayan', cars: 312, motorbikes: 690 },
  { no: 3, id: 'stc', name: 'Senayan Trade Center', cars: 247, motorbikes: 370 },
  { no: 4, id: 'senayan-city', name: 'Senayan City', cars: 450, motorbikes: 720 },
  { no: 5, id: 'senayan-park', name: 'Senayan Park (Spark)', cars: 720, motorbikes: 100 },
  { no: 6, id: 'sarinah', name: 'Sarinah', cars: 333, motorbikes: 200 },
  { no: 7, id: 'wisma-nusantara', name: 'Wisma Nusantara International', cars: 751, motorbikes: 500 },
  { no: 8, id: 'uob', name: 'Plaza UOB', cars: 512, motorbikes: 239 },
  { no: 9, id: 'city-tower', name: 'The City Tower', cars: 870, motorbikes: 1080 },
  { no: 10, id: 'thamrin-nine', name: 'Thamrin Nine Complex', cars: 1195, motorbikes: 559 },
  { no: 11, id: 'wisma-bni', name: 'Wisma BNI', cars: 1070, motorbikes: 258 },
  { no: 12, id: 'mrt-dukuh-atas', name: 'Stasiun MRT Dukuh Atas', cars: 90, motorbikes: 50 },
  { no: 13, id: 'stasiun-sudirman', name: 'Stasiun Sudirman', cars: 65, motorbikes: 70 },
  { no: 14, id: 'bni-city', name: 'Stasiun BNI City', cars: 90, motorbikes: 50 },
  { no: 15, id: 'grand-indonesia', name: 'Grand Indonesia', cars: 2235, motorbikes: 777 },
  { no: 16, id: 'menara-bca', name: 'Menara BCA', cars: 1828, motorbikes: 635 },
  { no: 17, id: 'lot-17', name: 'Lot 17 SCBD', cars: 234, motorbikes: 965 },
  { no: 18, id: 'pacific-place', name: 'Pacific Place', cars: 1914, motorbikes: 2121 },
  { no: 19, id: 'asia-tower', name: 'Asia Tower', cars: 290, motorbikes: 200 },
]

export interface Service { code: string; line: string; hours: string; stop: string; kind: 'mrt' | 'bus' | 'lrt' | 'krl' }
export const TRANSIT: Service[] = [
  { code: 'MRT', line: 'Lebak Bulus – Bundaran HI', hours: '05.00–02.00', stop: 'Istora Mandiri / Senayan Mastercard', kind: 'mrt' },
  { code: '1', line: 'Kota – Blok M', hours: '24 jam', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: '9C', line: 'Pinang Ranti – Bundaran Senayan', hours: '05.00–02.00', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: '10H', line: 'Tanjung Priok – Bundaran Senayan', hours: '05.00–02.00', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: '3F', line: 'Kalideres – Senayan Bank Jakarta', hours: '05.00–02.00', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: '6V', line: 'Ragunan – Senayan Bank Jakarta', hours: '05.00–02.00', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: '1F', line: 'Stasiun Palmerah – Bundaran Senayan', hours: '05.00–22.00', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: '1W', line: 'Blok M – Ancol', hours: '05.00–22.00', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: '6M', line: 'Stasiun Manggarai – Blok M', hours: '05.00–02.00', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: 'T31', line: 'PIK 2 – Blok M', hours: '05.00–22.00', stop: 'Senayan Bank Jakarta', kind: 'bus' },
  { code: '1P', line: 'Senen – Blok M', hours: '05.00–22.00', stop: 'Gelora Bung Karno 2', kind: 'bus' },
  { code: '6D', line: 'Stasiun Tebet – Bundaran Senayan', hours: '05.00–22.00', stop: 'Gelora Bung Karno 2', kind: 'bus' },
  { code: '4C', line: 'JIEP – Bundaran Senayan', hours: '05.00–22.00', stop: 'Gelora Bung Karno 2', kind: 'bus' },
  { code: 'LRT', line: 'Kelapa Gading – Manggarai', hours: '05.00–02.00', stop: 'Manggarai', kind: 'lrt' },
  { code: 'KRL', line: 'Rangkasbitung – Tanah Abang', hours: '04.00–24.00', stop: 'Palmerah', kind: 'krl' },
]

/** Which gate to leave by, from slide 5. */
export const GOING_HOME: { id: string; title: Text; body: Text }[] = [
  { id: 'istora', title: { id: 'MRT arah Bundaran HI', en: 'MRT towards Bundaran HI' }, body: { id: 'Keluar lewat Pintu 7, lalu naik dari Stasiun Istora Mandiri.', en: 'Leave through Gate 7 and board at Istora Mandiri Station.' } },
  { id: 'senayan', title: { id: 'MRT arah Lebak Bulus', en: 'MRT towards Lebak Bulus' }, body: { id: 'Keluar lewat Pintu 5, lalu naik dari Stasiun Senayan Mastercard.', en: 'Leave through Gate 5 and board at Senayan Mastercard Station.' } },
  { id: 'shuttle', title: { id: 'Bus shuttle Transjakarta', en: 'Transjakarta shuttle bus' }, body: { id: 'Pukul 14.00 sampai 01.00 menurut Dishub; Transjakarta menulis 11.00 sampai 02.00. Gratis, dari Pintu 10 dan Pintu 7. Busnya berpenanda khusus dan berkeliling lewat Asia Afrika, Hang Lekir I, Sudirman, dan Gatot Subroto.', en: 'From 14.00 to 01.00 according to Dishub; Transjakarta says 11.00 to 02.00. Free, from Gate 10 and Gate 7. The buses carry special signage and circle via Asia Afrika, Hang Lekir I, Sudirman and Gatot Subroto.' } },
  { id: 'pintu-7', title: { id: 'Grab Bus', en: 'Grab Bus' }, body: { id: 'Berangkat dari Pintu 7 dan berkeliling di area dalam GBK selama acara.', en: 'Departs from Gate 7 and circles inside the GBK complex during the event.' } },
]

export interface Status { state: 'before' | 'open' | 'access' | 'roads' | 'late' | 'gap' | 'done'; day: string | null }

/** Jakarta is UTC+7 all year. */
export const jakarta = (now: Date) => {
  const t = new Date(now.getTime() + 7 * 3600e3)
  return { day: t.toISOString().slice(0, 10), hour: t.getUTCHours() + t.getUTCMinutes() / 60 }
}

/** What the plan says about this moment. The plan itself is situational, so this is never a promise. */
export function statusAt(now: Date): Status {
  const { day, hour } = jakarta(now), next = DAYS.find((d) => d >= day) ?? null
  if (!next) {
    // Trains and shuttles still run after midnight on the last night.
    const last = DAYS[DAYS.length - 1], after = jakarta(new Date(now.getTime() - 24 * 3600e3)).day
    return after === last && hour < 2 ? { state: 'late', day: last } : { state: 'done', day: null }
  }
  if (next !== day) {
    const yesterday = jakarta(new Date(now.getTime() - 24 * 3600e3)).day as (typeof DAYS)[number]
    if (DAYS.includes(yesterday) && hour < 2) return { state: 'late', day: yesterday }
    return { state: day < DAYS[0] ? 'before' : 'gap', day: next }
  }
  if (hour >= HOURS.roads[0] && hour < HOURS.roads[1]) return { state: 'roads', day }
  if (hour >= HOURS.access[0] && hour < HOURS.access[1]) return { state: 'access', day }
  return { state: hour < HOURS.access[0] ? 'open' : 'late', day }
}
