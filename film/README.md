# Film kota 3D

Film pendek tentang tempat nyata, digambar dari kode dengan three.js dan data OpenStreetMap. Film pertama: **PGC Cililitan** (65 detik, 1080×1920). Film kedua: **Taman Mini Indonesia Indah (TMII)** (64,5 detik, 1080×1920). Sumber, perkiraan, dan cara membuatnya ada di [film/tmii/README.md](tmii/README.md).

Film ini terpisah dari situs. `npm run build` tidak ikut membangunnya.

## Isi folder

| Lokasi | Isi |
|---|---|
| `film/<id>/film.json` | Satu jadwal untuk gambar dan suara: waktu adegan, narasi, tempo |
| `film/src/engine/` | Mesin bersama: kota, jalan, lalu lintas, orang, cuaca, kamera, teks |
| `film/src/pgc/` | Gedung PGC, JPO, halte, dan adegannya |
| `film/src/tmii/` | Danau, pulau, pohon, istana, cahaya, dan adegan TMII |
| `tools/film/` | Unduh peta, olah peta, suara, render |
| `artifacts/film/<id>/` | Semua hasil. Tidak masuk Git, bisa dibuat ulang |

## Membuat film dari awal

```powershell
python -X utf8 tools/film/fetch_osm.py pgc
python -X utf8 tools/film/build_city.py pgc
python -X utf8 tools/film/sound.py pgc
npm run film:build
python -X utf8 tools/film/render.py pgc
```

`render.py` bekerja per potongan sepanjang satu birama musik (2,5 detik untuk PGC, 3 detik untuk TMII). Kalau terhenti, jalankan perintah yang sama lagi. Setelah mengubah satu adegan, pakai `--redo hujan`. Untuk melihat cepat dengan ukuran kecil, pakai `--draft`.

Sesudah film jadi, `python -X utf8 tools/film/check.py pgc --listen` memeriksanya, dan `python -X utf8 tools/film/share.py pgc` membuat dua salinan ringan: untuk diunggah (sekitar 6 Mbit/s) dan di bawah 10 MB.

Melihat dan menggeser waktu langsung di browser: `npm run film`, lalu buka `http://localhost:5180`. Film TMII: tambahkan `?film=tmii`.

Paket Python ada di `tools/film/requirements.txt`. Narasi memakai Supertonic 3 yang terpasang di `D:/DevCache/yt-suara`. Lokasi lain diatur lewat `FILM_TTS_PYTHON` dan `FILM_TTS_MODEL`.

**Memakai suara sendiri:** ganti `artifacts/film/pgc/voice/line-1.wav` dan seterusnya, hapus `line-*.json` di sebelahnya, lalu jalankan `sound.py pgc --mix`. Waktu subtitle menyesuaikan sendiri.

## Mana yang nyata, mana yang perkiraan

| Bagian | Asal |
|---|---|
| Letak dan denah bangunan, jalan, sungai, rel LRT dan Whoosh, menara listrik, JPO, halte | OpenStreetMap |
| Tinggi 841 bangunan, termasuk PGC 10 lantai | OpenStreetMap |
| Warna dan bentuk PGC, JPO, halte | Foto 2022 sampai 2024 di Wikimedia Commons |
| Lahan PGC bekas Terminal Cililitan, dibangun 2002 sampai awal 2004, lebih dari 2.000 kios | [Okezone](https://economy.okezone.com/read/2023/05/23/455/2818310/siapa-pemilik-pgc-cililitan-ternyata-ini-orangnya?page=all), [Wikipedia](https://en.wikipedia.org/wiki/PGC_(Transjakarta)) |
| Tinggi bangunan lain, bentuk atap, pohon, lampu, kabel jalan | Perkiraan, tetapi hasilnya selalu sama |
| Kendaraan, orang, pedagang, nama toko, bentuk terminal lama | Ilustrasi |
| Rumah di luar kotak peta 4,6 km | Pengisi cakrawala, tidak ikut dihitung |

Catatan sumber: KFMap menulis tahun selesai 2007, berbeda dari dua sumber di atas.

## Terinspirasi dari

Ide film kota dari kode ini bukan asli dari proyek ini. Penghargaan untuk pembuatnya, yang juga disebut di caption tiap film dan di penutup film PGC:

- [@mirudake.ai](https://www.instagram.com/mirudake.ai/), ide awal lewat versi Tokyo.
- [@zaldintech](https://www.instagram.com/p/DhSecIBCpc5/), "Jakarta, rebuilt in code".
- [@wahabrozyda](https://www.instagram.com/p/DhXOYVIsdcC/), versi Semarang dan panduan yang alurnya diikuti di sini.
- @danialfrzi, salah satu inspirasi versi Semarang.

Cerita, kode, gedung, musik, dan suaranya dibuat baru untuk film ini.

## Lisensi

- Peta: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Nama ini wajib tampil di film.
- Suara: Supertonic 3, kode MIT dan model OpenRAIL-M.
- Musik dan efek suara: dibuat dari kode di `tools/film/sound.py`, bukan rekaman atau lagu yang sudah ada. Film dengan musik sendiri menyimpannya di `tools/film/sound_<id>.py`.
- Merek toko diganti kata umum.
