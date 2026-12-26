import type { Lang, Status, Text } from './event'

export type Tab = 'tiket' | 'gbk' | 'umum' | 'antar' | 'parkir' | 'jalan'
export const TABS: Tab[] = ['tiket', 'gbk', 'umum', 'antar', 'parkir', 'jalan']

const t = (id: string, en: string): Text => ({ id, en })

export const T = {
  title: t('Rekayasa lalu lintas konser BTS di GBK', 'Traffic plan for the BTS concerts at GBK'),
  short: t('Lalu lintas BTS di GBK', 'BTS at GBK traffic plan'),
  dates: t('26, 27, dan 29 Desember 2026', '26, 27 and 29 December 2026'),
  tabs: {
    tiket: t('Tiket', 'Ticket'), gbk: t('Di GBK', 'At GBK'), umum: t('Bus, MRT', 'Transit'), antar: t('Antar', 'Drop-off'), parkir: t('Parkir', 'Parking'), jalan: t('Jalan', 'Roads'),
  } satisfies Record<Tab, Text>,
  heads: {
    tiket: t('Posisi CAT di tiket Anda', 'Where your ticket sits'),
    gbk: t('Letak acara dan layanan di GBK', 'What is where inside GBK'),
    umum: t('Naik bus, MRT, atau KRL', 'By bus, MRT or train'),
    antar: t('Lima titik antar-jemput', 'Five drop-off and pick-up points'),
    parkir: t('19 titik parkir resmi', '19 official parking sites'),
    jalan: t('Jalan yang diatur dan jalur lain', 'Managed roads and detours'),
  } satisfies Record<Tab, Text>,
  intro: {
    tiket: t('Pilih kategori, lalu zona atau section-nya.', 'Choose the category, then the zone or section.'),
    gbk: t('Pilih satu untuk melihat letaknya di peta.', 'Choose one to see it on the map.'),
    umum: t('Transjakarta tetap jalan dan rutenya bisa dialihkan sewaktu-waktu.', 'Transjakarta keeps running and may be rerouted at short notice.'),
    antar: t('Untuk ojek dan taksi online, juga pengantar pribadi.', 'For ride-hailing cars and motorbikes, and for private drop-offs.'),
    parkir: t('Angka menunjukkan daya tampung, bukan sisa tempat.', 'Numbers show capacity, not free spaces.'),
    jalan: t('Lima ruas diatur pukul 19.00 sampai 21.30, sesuai keadaan di lapangan.', 'Five roads are managed from 19.00 to 21.30, depending on conditions.'),
  } satisfies Record<Tab, Text>,
  category: t('Kategori', 'Category'),
  section: t('Section', 'Section'),
  zone: t('Zona', 'Zone'),
  whichSection: t('Section di tiket', 'Section on your ticket'),
  whichZone: t('Zona di tiket', 'Zone on your ticket'),
  enter: t('Masuk lewat', 'Enter through'),
  or: t('atau', 'or'),
  gates: t('Pintu GBK terdekat', 'Nearest GBK gates'),
  ring: t('Gate stadion', 'Stadium gate'),
  shut: t('Gate B, C, F, H dan Pintu Kuning bukan jalan masuk penonton. Huruf gate di sini mengikuti peta penggemar; huruf A sampai D di denah iMe adalah stan sponsor.', 'Stadium gates B, C, F, H and the Yellow Door are not entrances. The gate letters here follow a fan map; the letters A to D on the iMe map are sponsor booths.'),
  pitch: t('Ke lapangan lewat', 'Onto the pitch through'),
  standDoors: t('Pintu tribun', 'Stand doors'),
  floor2: t('lantai 2', '2nd floor'), floor4: t('lantai 4', '4th floor'),
  schedule: t('Jadwal setiap hari konser', 'Times on every concert day'),
  redeem: t('Tukar e-voucher di Basketball Hall GBK, lewat Pintu 2, 5, atau 10. Pada hari konser buka pukul 09.00 sampai 19.00. Bawa identitas asli dengan nama yang sama.', 'Exchange your e-voucher at the Basketball Hall, through Gate 2, 5 or 10. On concert days it is open from 09.00 to 19.00. Bring original ID with the same name; visitors from abroad need their passport.'),
  redeemHere: t('Tukar e-voucher', 'E-voucher exchange'),
  hosts: { promotor: t('Dari promotor', 'From the promoter'), pemerintah: t('Program pemerintah', 'Government programme'), komunitas: t('Dari komunitas ARMY', 'From the ARMY community') },
  fans: t('Dibuat penggemar, bukan promotor. Jam dan letaknya bisa berubah, dan barangnya bisa habis.', 'Run by fans, not by the promoter. Times and places can change, and stocks can run out.'),
  behind: t('Letaknya di dalam ring road. Masuk dulu lewat plaza di tiket Anda.', 'Inside the ring road. Enter through the plaza on your ticket first.'),
  from: t('Sumber:', 'Source:'),
  access: t('Akses kendaraan ke dalam GBK dibatasi pukul 05.00 sampai 22.00, sesuai keadaan. Kantong parkir di dalam GBK disediakan untuk bus rombongan penonton; mobil dan motor pakai 19 titik resmi.', 'Vehicle access into GBK is restricted from 05.00 to 22.00, depending on conditions. Parking inside GBK is set aside for group buses; cars and motorbikes use the 19 official sites.'),
  shoulder: t('Jangan parkir di badan jalan atau di luar titik resmi.', 'Do not park on the road or outside the official sites.'),
  cars: t('mobil', 'cars'), motorbikes: t('motor', 'motorbikes'),
  near: {
    senayan: t('Sekitar Senayan', 'Around Senayan'), scbd: t('SCBD dan Semanggi', 'SCBD and Semanggi'),
    dukuh: t('Dukuh Atas dan Thamrin selatan', 'Dukuh Atas and south Thamrin'), hi: t('Bundaran HI dan Sarinah', 'Bundaran HI and Sarinah'),
  },
  byTrain: {
    dukuh: t('Lanjut naik MRT dari Dukuh Atas BNI ke Istora Mandiri.', 'Continue by MRT from Dukuh Atas BNI to Istora Mandiri.'),
    hi: t('Lanjut naik MRT dari Bundaran HI ke Istora Mandiri.', 'Continue by MRT from Bundaran HI to Istora Mandiri.'),
  },
  go: t('Arah', 'Go'),
  directions: t('Petunjuk arah ke', 'Directions to'),
  opensMaps: t('buka di Google Maps', 'opens Google Maps'),
  home: t('Pulang lewat mana', 'Getting home'),
  lines: t('Rute yang melayani GBK', 'Lines that serve GBK'),
  allDay: t('24 jam', '24 hours'),
  stop: t('Turun di', 'Get off at'),
  managedRoads: t('Ruas yang diatur', 'Managed roads'),
  detours: t('Cuma lewat? Tujuh jalur alternatif', 'Just passing through? Seven detours'),
  managed: t('Jalur ini memakai Jl. Asia Afrika dan Jl. Gerbang Pemuda, yang ikut diatur pukul 19.00 sampai 21.30.', 'This route uses Jl. Asia Afrika and Jl. Gerbang Pemuda, which are also managed from 19.00 to 21.30.'),
  uturn: t('putar balik', 'U-turn'),
  turns: {
    mulai: t('Mulai di', 'Start on'), kiri: t('Belok kiri ke', 'Turn left onto'), kanan: t('Belok kanan ke', 'Turn right onto'),
    terus: t('Terus ke', 'Continue onto'), lalu: t('Lewat simpang susun ke', 'Take the interchange to'),
  },
  via: t('lewat', 'along'), roadsCount: t('ruas jalan', 'roads'),
  follow: t('Buka jalur ini di Google Maps', 'Open this route in Google Maps'),
  followHint: t('Dua titik singgah di sana hanya penahan supaya peta tidak mencari jalan lain.', 'The two stops shown there only keep the app from choosing other roads.'),
  counted: t('Urutan jalan dari Dishub. Jarak dan arah belok dihitung dari OpenStreetMap, jadi ikuti rambu dan petugas.', 'The order of roads is from Dishub. Distances and turns are worked out from OpenStreetMap, so follow the signs and officers.'),
  source: t('Sumber resmi:', 'Official source:'), official: t('Sumber resmi', 'Official sources'), media: t('Media dan komunitas', 'Media and fan sites (in Indonesian)'),
  oddEven: t('Ganjil genap Selasa 29 Desember', 'Odd-even plates on Tuesday 29 December'),
  oddEvenRule: t('Hari kerja, jadi mobil berpelat genap tidak boleh lewat ruas ganjil genap pukul 06.00 sampai 10.00 dan 16.00 sampai 21.00. Motor bebas. Sabtu 26 dan Minggu 27 tidak berlaku.', 'It is a working day: cars whose plate number ends in an even digit may not use the odd-even roads from 06.00 to 10.00 and from 16.00 to 21.00. Motorbikes are exempt. The rule is off on Saturday 26 and Sunday 27.'),
  oddEvenHere: t('Selasa 29 Desember pukul 16.00 sampai 21.00, mobil berpelat genap tidak boleh lewat', 'On Tuesday 29 December from 16.00 to 21.00, cars with even plates may not use'),
  later: t('Menurut Transjakarta, rute 4K, 6A, 6B, 6H, 6N, 7B, dan 9D juga jalan sampai 02.00, dan koridor 1 sampai 14 jalan 24 jam pada hari konser.', 'Transjakarta adds that routes 4K, 6A, 6B, 6H, 6N, 7B and 9D also run until 02.00, and corridors 1 to 14 run all night on concert days.'),
  seat: {
    look: t('Lihat dari kursi ini', 'See the view from this seat'), inside: t('Lihat dalam stadion', 'Look inside the stadium'), back: t('Kembali ke peta', 'Back to the map'), map: t('Peta', 'Map'),
    from: t('Dari kursi', 'View from'), away: t('ke tengah panggung', 'to centre stage'),
    hint: t('Geser untuk menoleh, cubit untuk memperbesar.', 'Drag to look around, pinch to zoom.'),
    canvas: t('Pandangan ke panggung dari kursi. Geser untuk menoleh, cubit untuk memperbesar.', 'View of the stage from the seat. Drag to look around, pinch to zoom.'),
    face: t('Hadap ke panggung', 'Face the stage'),
    note: t('Pandangan ini perkiraan. Panggung dan layar digambar dari video stadion, bukan dari denah teknis promotor. Isi layar hanya contoh, dan kursi Anda bisa sedikit berbeda.', 'This view is an estimate. The stage and screens are drawn from a video of the stadium, not from the promoter’s technical plan. What the screens show is only an example, and your seat may differ a little.'),
  },
  give: {
    title: t('Peta ini gratis', 'This map is free'),
    ask: t('Terbantu? Dukung pembuatnya lewat Saweria.', 'Did it help? Support its maker on Saweria.'),
    whom: t('Untuk pembuat peta, bukan Dishub, GBK, promotor, atau BTS.', 'For the map’s maker, not to Dishub, GBK, the promoter or BTS. Indonesian payments only: QRIS, GoPay, OVO.'),
    button: t('Dukung di Saweria', 'Support on Saweria'), close: t('Nanti saja', 'Not now'),
  },
  timeline: t('Jam yang ditampilkan', 'Time shown'),
  now: t('Sekarang', 'Now'),
  spans: { access: t('Akses GBK dibatasi', 'GBK access restricted'), roads: t('5 ruas diatur', '5 roads managed'), shuttle: t('Bus shuttle', 'Shuttle bus') },
  reset: t('Kembali ke stadion', 'Back to the stadium'),
  share: t('Bagikan', 'Share'), copied: t('Tautan disalin', 'Link copied'),
  locate: t('Lokasi saya', 'My location'), you: t('Anda di sini', 'You are here'),
  far: t('Anda berada di luar area peta ini.', 'You are outside the area of this map.'),
  noLocation: t('Lokasi tidak terbaca. Izinkan akses lokasi di browser, lalu coba lagi.', 'Your location could not be read. Allow location access in the browser, then try again.'),
  about: t('Sumber dan catatan', 'Sources and notes'),
  unofficial: t('Ini bukan situs resmi Dishub, GBK, promotor, atau BTS. Rencana bisa berubah di lapangan; ikuti arahan petugas.', 'This is not an official site of Dishub, GBK, the promoter or BTS. Plans can change on the day; follow the officers on site.'),
  model: t('Jalan, bangunan, dan stasiun ditempatkan dari data OpenStreetMap. Panggung, sebagian tinggi bangunan, pohon, lampu, penonton, dan kendaraan yang bergerak adalah perkiraan, bukan keadaan langsung.', 'Roads, buildings and stations are placed from OpenStreetMap data. The stage, some building heights, trees, lamps, the crowd and the moving vehicles are estimates, not live conditions.'),
  mapData: t('Data peta', 'Map data'),
  made: t('Dibuat oleh', 'Made by'),
  loading: t('Peta 3D sedang disusun…', 'Building the 3D map…'),
  failed: t('Peta 3D tidak bisa dibuka di perangkat ini. Semua informasi tetap ada di panel.', 'The 3D map cannot open on this device. All the information is still in the panel.'),
  gate: t('Pintu', 'Gate'),
  stadium: t('Stadion Utama GBK', 'GBK Main Stadium'),
  mapHint: t('Peta 3D kawasan GBK. Geser untuk berpindah, cubit untuk memperbesar.', '3D map of the GBK area. Drag to move, pinch to zoom.'),
  panel: t('Informasi', 'Information'), more: t('Perbesar panel', 'Expand the panel'), less: t('Perkecil panel', 'Shrink the panel'),
}

const DAY: Record<Lang, string[]> = { id: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] }
const dayName = (iso: string, lang: Lang) => `${DAY[lang][new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${Number(iso.slice(8))} ${lang === 'id' ? 'Desember' : 'December'}`

/** One line about this moment, short enough for a phone. `tomorrow` is true on the day before a concert. */
export function statusText(s: Status, tomorrow: boolean, lang: Lang) {
  const day = s.day ? dayName(s.day, lang) : '', soon = tomorrow ? (lang === 'id' ? 'Besok' : 'Tomorrow') : day
  const id = {
    before: `${soon} 05.00: akses kendaraan ke GBK dibatasi`, gap: `${soon} 05.00: akses kendaraan ke GBK dibatasi`,
    open: 'Hari ini 05.00: akses kendaraan ke GBK dibatasi', access: 'Akses kendaraan ke GBK dibatasi sampai 22.00',
    roads: 'Lima ruas jalan diatur sampai 21.30', late: 'Bus shuttle jalan sampai 01.00', done: 'Semua konser sudah selesai',
  }
  const en = {
    before: `${soon} 05.00: vehicle access to GBK restricted`, gap: `${soon} 05.00: vehicle access to GBK restricted`,
    open: 'Today 05.00: vehicle access to GBK restricted', access: 'Vehicle access to GBK restricted until 22.00',
    roads: 'Five roads managed until 21.30', late: 'Shuttle buses run until 01.00', done: 'All concerts are over',
  }
  return (lang === 'id' ? id : en)[s.state]
}

/** What applies at an hour of a concert day; 25 is one in the morning. */
export function atHour(hour: number, lang: Lang) {
  const access = hour >= 5 && hour < 22, roads = hour >= 19 && hour < 21.5, shuttle = hour >= 14 && hour <= 25
  const parts = lang === 'id'
    ? [roads && 'lima ruas jalan diatur', access && 'akses kendaraan ke GBK dibatasi', shuttle && 'bus shuttle jalan']
    : [roads && 'five roads managed', access && 'vehicle access to GBK restricted', shuttle && 'shuttle buses running']
  const text = parts.filter(Boolean).join(', ')
  return text ? `${text[0].toUpperCase()}${text.slice(1)}.` : lang === 'id' ? 'Tidak ada pembatasan terjadwal.' : 'No scheduled restrictions.'
}

export const clock = (hour: number) => `${String(Math.floor(hour) % 24).padStart(2, '0')}.${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
export const number = (n: number, lang: Lang) => n.toLocaleString(lang === 'id' ? 'id-ID' : 'en-GB')
