# Peta rekayasa lalu lintas konser BTS di GBK

Halaman 3D dua bahasa untuk 26, 27, dan 29 Desember 2026.
Tayang di https://rekayasalalulintasbtsarirang.landmarkindonesia.web.id

## Mengubah isi

| Yang berubah | Berkas |
|---|---|
| Ruas jalan, jalur, parkir, antar-jemput, angkutan, jam | `src/event.ts` |
| Kategori tiket, plaza, pintu GBK, gate stadion, zona, jadwal acara | `src/seats.ts` |
| Isi tab Di GBK: ARMY Zone, merchandise, tempat salat, acara penggemar | `src/spots.ts` |
| Kalimat Indonesia dan Inggris | `src/text.ts` |
| Sumber resmi dan media | `SOURCES` di `src/event.ts` |
| Ukuran tribun, panggung, layar, letak kursi | `src/bowl.ts` |

Setelah itu, dari folder `landmark-id`:

```bash
npx vitest run rekayasa-bts
npx vite build --config rekayasa-bts/vite.config.ts
bash rekayasa-bts/deploy/pasang.sh
```

Kalau urutan nama jalan di `event.ts` berubah, jalankan juga `python -X utf8 rekayasa-bts/tools/pack.py` sebelum membangun, karena garis jalur dihitung dari daftar itu. Kalau rute jalan kaki dari pintu GBK ke plaza berubah, ubah `on_foot` di berkas yang sama lalu jalankan `python -X utf8 rekayasa-bts/tools/pack.py kaki` (2 detik).

## Pandangan dari kursi

Tombol "Lihat dari kursi ini" di tab Tiket menaruh kamera setinggi mata orang berdiri (1,58 m) di tengah section atau zona. Tautannya bisa dibagikan, misalnya `#tiket/cat1/4/kursi`.

| Berkas | Isinya |
|---|---|
| `src/bowl.ts` | Angka: baris tribun, denah lapangan, menara, layar, letak setiap kursi |
| `src/show.ts` | Panggung, menara, layar, tenda, sorot lampu |
| `src/crowd.ts` | Penonton jauh dan dekat, kursi, light stick |
| `src/inside.ts`, `src/gaze.ts` | Rangka atap, lalu cara menoleh dan memperbesar |
| `src/glow.ts` | Cahaya panggung dan gambar di layar |

## Keamanan

`deploy/nginx.conf` adalah berkas yang dipakai server. Isinya aturan keamanan (CSP, HSTS, larangan membingkai halaman) dan jawaban 404 untuk berkas tersembunyi. Alat uji lokal mengirim aturan yang sama.

- Halaman hanya boleh memuat berkas sendiri dan huruf Overpass dari Google. Kalau nanti perlu sumber lain, tambahkan dulu alamatnya di `Content-Security-Policy`, lalu jalankan `uji.py aman`.
- Setelah mengubahnya: cadangkan berkas lama di server, salin yang baru, jalankan `nginx -t`, lalu muat ulang nginx.

## Alat

| Perintah | Gunanya |
|---|---|
| `python -X utf8 rekayasa-bts/tools/uji.py` | Mencoba halaman seperti pengunjung: pilih CAT, buka tab Di GBK, lihat dari kursi, geser jam, kartu Saweria, tanpa sinyal, tanpa WebGL, beberapa ukuran layar, dan percobaan serangan (`aman`). Tambahkan nama bagian untuk menjalankan sebagian, dan `--situs https://…` untuk menguji yang sudah tayang |
| `python -X utf8 rekayasa-bts/tools/lihat.py gambar.jpg hp "#tiket"` | Mengambil gambar halaman |
| `python -X utf8 rekayasa-bts/tools/sampul.py` | Membuat gambar pratinjau tautan |

Data kota dibuat dari `tools/film/fetch_osm.py bts-gbk` dan `tools/film/build_city.py bts-gbk`. Kerangka 3D-nya memakai mesin film di `film/src/engine`.

## Asli atau perkiraan

- **Dari sumber resmi:** ruas yang diatur, jam, 7 jalur, 19 parkir dan daya tampungnya, 5 titik antar-jemput, rute shuttle (Dishub DKI Jakarta); kategori tiket, zona, plaza, pintu, jadwal, bentuk panggung, letak ARMY Zone, merchandise, tempat salat, informasi, dan medis (iMe Indonesia, denah 23 Desember 2026).
- **Dari komunitas, bukan promotor:** huruf gate stadion A sampai H, letak dan jam acara penggemar di tab Di GBK. Titik ARMY Bomb cover dan handbanner di halte depan Baseball hanya ada di satu peta penggemar (26 Desember 2026) dan ditulis begitu di halaman.
- **Dari OpenStreetMap:** letak jalan, bangunan, stasiun, dan pintu GBK, serta tinggi 2.723 bangunan. Garis jalur dihitung di jaringan jalan asli mengikuti urutan nama jalan resmi.
- **Perkiraan:** tinggi bangunan lain, warna fasad, pohon, lampu, kendaraan yang bergerak, penonton, dan tinggi tribun. Jalur jalan kaki dari pintu GBK ke plaza mengikuti garis putus-putus di denah iMe, digambar di jalan setapak OpenStreetMap. Menara, layar, tenda, dan lampu panggung digambar dari [video @stadionlovers](https://www.instagram.com/reel/DXZVHC3D1Fs/), bukan dari denah teknis; gambar di layar dan tujuh manekin di panggung hanya pembanding ukuran.

Data peta © OpenStreetMap contributors (ODbL). Halaman ini bukan situs resmi Dishub, GBK, promotor, atau BTS.
