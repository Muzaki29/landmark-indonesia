import type { Locale } from '../i18n'

export const MUSEUM_IDS = [
  'penerangan', 'hakka', 'keprajuritan', 'listrik', 'pusaka', 'indonesia',
  'iptek', 'batik', 'transportasi', 'damkar', 'prangko', 'istiqlal',
] as const

export type MuseumId = (typeof MUSEUM_IDS)[number]
export type InkColor = 'blue' | 'red' | 'green' | 'violet'
type Text = Record<Locale, string>

export interface Museum {
  id: MuseumId
  name: Text
  clue: Text
  fact: Text
  source: { title: string; url: string }
  ink: InkColor
}

const OFFICIAL = 'https://tamanmini.com/taman_jelajah_indonesia/en/museum'

export const MUSEUMS: Record<MuseumId, Museum> = {
  penerangan: {
    id: 'penerangan', ink: 'blue',
    name: { id: 'Museum Penerangan', en: 'Information Museum' },
    clue: {
      id: 'Dari atas, gedung putih ini berbentuk bintang bersudut lima dengan menara bundar di tengahnya.',
      en: 'Seen from above, this white building is a five-pointed star with a round tower in the middle.',
    },
    fact: {
      id: 'Lima sudut bintangnya melambangkan Pancasila, dan puncak bundarnya meniru kentongan. Diresmikan 20 April 1993.',
      en: 'The five points stand for Pancasila, and the round top is shaped like a kentongan, a wooden signal drum. Opened on 20 April 1993.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/museum-penerangan/` },
  },
  hakka: {
    id: 'hakka', ink: 'red',
    name: { id: 'Museum Hakka Indonesia', en: 'Indonesian Hakka Museum' },
    clue: {
      id: 'Rumah bundar seperti cincin: atap gentingnya melingkar dan halaman tengahnya terbuka ke langit.',
      en: 'A round house like a ring: its tiled roof runs in a circle around a courtyard open to the sky.',
    },
    fact: {
      id: 'Bentuknya meniru tulou, rumah bundar milik masyarakat Hakka Yongding di pegunungan Fujian, Tiongkok.',
      en: 'It follows the tulou, the round communal houses of the Yongding Hakka in the mountains of Fujian, China.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/museum-hakka/` },
  },
  keprajuritan: {
    id: 'keprajuritan', ink: 'green',
    name: { id: 'Museum Keprajuritan Indonesia', en: 'Indonesian Soldiery Museum' },
    clue: {
      id: 'Benteng batu bersegi lima dengan menara di setiap sudutnya. Dermaganya menghadap danau.',
      en: 'A five-sided stone fortress with a tower on every corner. Its landing faces the lake.',
    },
    fact: {
      id: 'Benteng di lahan 4,5 hektare ini punya lima menara pengawas. Kapal Pinisi dan perahu Banten berlabuh di danaunya.',
      en: 'The fortress covers 4.5 hectares and has five watchtowers. A Pinisi ship and a Banten boat lie on its lake.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/museum-keprajuritan-indonesia/` },
  },
  listrik: {
    id: 'listrik', ink: 'red',
    name: { id: 'Museum Listrik dan Energi Baru', en: 'Electricity and New Energy Museum' },
    clue: {
      id: 'Kubah merah besar menjadi intinya, dan paviliun lain mengitarinya seperti elektron pada atom.',
      en: 'A big red dome is the nucleus, and the other pavilions sit around it like the electrons of an atom.',
    },
    fact: {
      id: 'Paviliun Listrik adalah inti atomnya. Tiga paviliun di sekelilingnya membahas energi baru, energi fosil, dan energi konvensional.',
      en: 'The Electricity Pavilion is the nucleus. Three pavilions around it cover new, fossil and conventional energy.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/museum-listrik-dan-energi-baru/` },
  },
  pusaka: {
    id: 'pusaka', ink: 'violet',
    name: { id: 'Museum Pusaka', en: 'Heirloom Museum' },
    clue: {
      id: 'Gedung perak bersegi lima. Bilah keris menjulang dari puncak atapnya.',
      en: 'A silver building with five sides. The blade of a kris rises from the top of its roof.',
    },
    fact: {
      id: 'Koleksinya antara lain Keris Nagasasra Sabuk Inten dan Kujang dari masa Pajajaran. Diresmikan 20 April 1993.',
      en: 'Its collection includes the Nagasasra Sabuk Inten kris and a kujang from the Pajajaran era. Opened on 20 April 1993.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/museum-pusaka/` },
  },
  indonesia: {
    id: 'indonesia', ink: 'green',
    name: { id: 'Museum Indonesia', en: 'Indonesia Museum' },
    clue: {
      id: 'Istana bergaya Bali dengan atap bersusun tiga dan gapura terbelah di depannya.',
      en: 'A Balinese-style palace with a roof in three tiers and a split gate in front.',
    },
    fact: {
      id: 'Di lantai tiganya berdiri Pohon Hayat dari tembaga setinggi delapan meter. Diresmikan 20 April 1980.',
      en: 'An eight-metre Tree of Life made of copper stands on its third floor. Opened on 20 April 1980.',
    },
    source: { title: 'Radio Republik Indonesia', url: 'https://rri.co.id/en/art-and-culture/2531618/museum-indonesia-displays-indonesias-most-notable-cultural-objects' },
  },
  iptek: {
    id: 'iptek', ink: 'blue',
    name: { id: 'Indonesia Science Center', en: 'Indonesia Science Center' },
    clue: {
      id: 'Gedung bundar terbesar di taman ini. Pintunya menghadap tugu Gerakan Non-Blok.',
      en: 'The largest round building in the park. Its door faces the Non-Aligned Movement monument.',
    },
    fact: {
      id: 'Pusat sains gagasan B.J. Habibie ini menempati gedung 24.000 meter persegi sejak 10 November 1995 dan punya lebih dari 450 alat peraga.',
      en: 'B.J. Habibie’s idea of a science centre moved into this 24,000 square metre building on 10 November 1995. It has over 450 exhibits.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/pusat-peragaan-iptek/` },
  },
  batik: {
    id: 'batik', ink: 'violet',
    name: { id: 'Museum Batik Indonesia', en: 'Indonesian Batik Museum' },
    clue: {
      id: 'Bentuknya seperti kain yang dilipat, dengan motif jingga menempel di dinding cokelatnya.',
      en: 'It is shaped like folded cloth, with an orange pattern on its brown walls.',
    },
    fact: {
      id: 'Motif di dinding luarnya adalah kawung. Di dalamnya ada tujuh ruang dan tiruan busana pengantin Paku Buwono X. Diresmikan 2 Oktober 2023.',
      en: 'The pattern outside is kawung. Inside are seven zones and a replica of Paku Buwono X’s wedding attire. Opened on 2 October 2023.',
    },
    source: { title: 'Radio Republik Indonesia', url: 'https://rri.co.id/voice-of-indonesia/art-and-culture/2535278/indonesian-batik-museum-established-after-unesco-designation' },
  },
  transportasi: {
    id: 'transportasi', ink: 'blue',
    name: { id: 'Museum Transportasi', en: 'Transportation Museum' },
    clue: {
      id: 'Paviliun beratap putih dengan tiang biru. Di halamannya ada pesawat dan lokomotif.',
      en: 'White-roofed pavilions with blue masts. A plane and a locomotive are parked outside.',
    },
    fact: {
      id: 'Di sini tersimpan kereta yang dipakai Soekarno dan Hatta saat pemerintahan pindah ke Yogyakarta, juga pesawat DC‑9 Garuda. Diresmikan 20 April 1991.',
      en: 'It keeps the train Soekarno and Hatta used when the government moved to Yogyakarta, and a Garuda DC‑9. Opened on 20 April 1991.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/museum-transportasi/` },
  },
  damkar: {
    id: 'damkar', ink: 'red',
    name: { id: 'Museum Pemadam Kebakaran', en: 'Firefighting Museum' },
    clue: {
      id: 'Gedung merah biru yang selalu siaga. Dua truk merah menunggu di depannya.',
      en: 'A red and blue building that is always on call. Two red trucks wait in front.',
    },
    fact: {
      id: 'Museum ini menyatu dengan pos pemadam yang masih bertugas. Koleksinya termasuk lonceng alarm yang dipakai pada 1920. Dibuka 1 Maret 2015.',
      en: 'The museum shares a working fire station. Its collection includes an alarm bell used in 1920. Opened on 1 March 2015.',
    },
    source: { title: 'Radio Republik Indonesia', url: 'https://rri.co.id/voice-of-indonesia/education/2534820/exploring-the-inside-of-indonesias-first-firefighting-museum' },
  },
  prangko: {
    id: 'prangko', ink: 'violet',
    name: { id: 'Museum Prangko Indonesia', en: 'Indonesian Stamp Museum' },
    clue: {
      id: 'Seekor merpati membawa surat di atas bola dunia, tepat di balik gapura terbelah.',
      en: 'A dove carries a letter on top of a globe, right behind a split gate.',
    },
    fact: {
      id: 'Idenya datang dari pameran prangko di jambore pramuka Asia Pasifik 1981 di Cibubur. Diresmikan 29 September 1983.',
      en: 'The idea came from a stamp exhibition at the 1981 Asia Pacific scout jamboree in Cibubur. Opened on 29 September 1983.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/museum-prangko/` },
  },
  istiqlal: {
    id: 'istiqlal', ink: 'green',
    name: { id: 'Bayt Al-Qur’an & Museum Istiqlal', en: 'Bayt Al-Qur’an & Istiqlal Museum' },
    clue: {
      id: 'Gedung bertingkat paling barat di taman ini. Dua pilar tinggi mengapit pintu masuknya.',
      en: 'The terraced building furthest west in the park. Two tall pillars frame its entrance.',
    },
    fact: {
      id: 'Empat lantainya menyimpan Mushaf Istiqlal, Mushaf Wonosobo yang raksasa, dan Mushaf Istanbul yang mungil. Diresmikan 20 April 1997.',
      en: 'Its four floors hold the Istiqlal mushaf, the giant Wonosobo mushaf and the tiny Istanbul mushaf. Opened on 20 April 1997.',
    },
    source: { title: 'Taman Mini Indonesia Indah', url: `${OFFICIAL}/bayt-al-quran-dan-museum-istiqlal/` },
  },
}
