# Film TMII: catatan sumber

Film kedua setelah PGC Cililitan: 64,5 detik, tegak 1080×1920. Tayang 27 Desember 2026 di [Instagram](https://www.instagram.com/reel/DhbIGv1q1Vy/). Cerita dan jadwalnya ada di `film.json`, kodenya di `film/src/tmii/`. Semua bentuk, cahaya, dan suara dibuat dari kode, tanpa model 3D atau lagu orang lain. Pola 17 permukaan (rumput, batu, kayu, ijuk, bata, aspal, kulit pohon) memakai foto permukaan berlisensi CC0 dari [Poly Haven](https://polyhaven.com); warnanya tetap dicocokkan dengan foto TMII. Foto TMII sendiri hanya dipakai untuk mengukur dan mencocokkan, tidak tampil di film.

## Mana yang nyata, mana yang perkiraan

| Bagian | Asal |
|---|---|
| Garis danau, 39 pulau, jalan, denah bangunan, jalur kereta gantung dan aeromovel | OpenStreetMap |
| Letak dan arah kamera adegan menara, arah matahari, warna cahaya | Foto "Teater dan Istana dari Menara Pandang", 26 Juli 2025 pukul 17.14 WIB |
| Arah dan tinggi matahari serta bulan di tiap adegan | Dihitung untuk tanggal 26 Juli dan jam di `film.json` |
| Panjang danau sekitar 500 meter dan jalan kaki tujuh menit | Hitungan sendiri dari OpenStreetMap: ujung barat ke batas Papua 499 m, kecepatan jalan 1,2 sampai 1,3 m per detik |
| Dibuka 20 April 1975 | [Unkris](https://jurnalteknik.unkris.ac.id/index.php/arjouna/article/download/721/677) |
| Keong Emas diresmikan 20 April 1984, jadi 42 tahun pada 2026 | [TMII](https://tamanmini.com/taman_jelajah_indonesia/en/wahana-rekreasi/keong-emas/) |
| Air mancur menari di danau setiap malam | [viva.co.id](https://viva.co.id/english/1547220-tmii-reopened-archipelago-lake-becomes-more-awesome?page=all) |
| Letak, jenis, dan tinggi pohon | Perkiraan. Garis puncaknya disesuaikan dengan foto menara |
| Awan | Buatan. Bukan awan hari itu |
| Bangunan tanpa foto, rumah di luar taman | Perkiraan dari denah OpenStreetMap |
| Pengunjung | Ilustrasi. Tidak ada wajah orang nyata |

### Perkiraan per tempat

- **Istana Anak-Anak:** ukuran dari satu foto 2025, foto menara, dan denah peta, kira-kira ±5%. Kedalaman, sisi belakang, halaman belakang, tangga putar, pola lantai, dan tanaman adalah perkiraan. Lambang diganti siluet istana umum.
- **Keong Emas:** cangkang kecil di belakang, petak bunga, lampu, dan kedalaman halaman bawah.
- **Anjungan Sumatera Barat:** bagian yang tidak terlihat di foto, taman, dan pola ukiran.
- **Anjungan Sumatera Utara:** bagian tengah depan yang tertutup, sisi timur dan utara, panggung, tanaman.
- **Anjungan Bali:** ukuran dihitung dari anak tangga yang dianggap 15 cm. Tempat dan ukuran gapura, relief, sisi samping, dan sisi belakang adalah perkiraan.
- **Tugu Api Pancasila dan Sasono Utomo:** ukuran dari satu foto dan jari-jari kolam di peta. Jumlah pancuran, kubah, lampu sorot, dan jalan setapak adalah perkiraan.
- **Malam di danau:** tinggi, warna, dan irama air mancur, serta semua lampu di jalan, rumah, dan tepi pulau. Lampu tepi pulau di film lebih banyak daripada yang terlihat di foto.

Angka yang sumbernya berbeda tidak dipakai: jumlah kursi Keong Emas, biaya renovasi, tinggi Tugu Api, tahun Istana Anak-Anak, luas taman, jumlah anjungan.

## Foto acuan

Semua dari Wikimedia Commons. Daftar lengkap dengan alamatnya ada di `artifacts/film/tmii/foto/sumber.json`.

| Tempat | Foto oleh |
|---|---|
| Danau dan istana dari menara (2025) | Kautsar451, CC BY 4.0 |
| Istana, Tugu Api, anjungan Sumatera Barat, Sumatera Utara, Bali (2025) | Chainwit., CC BY 4.0 |
| Istana (2008, 2010) | Andrew Kippen, CC BY 2.0; alhafis, CC BY 3.0; Gunawan Kartapranata, CC BY-SA 3.0 |
| Keong Emas (2012 sampai 2024) | Baqotun0023, RasyaAbhirama13, dan @Preplime, CC BY-SA 4.0; Akhmad Fauzi, CC BY 3.0 |
| Menara, Sasono Utomo, danau, jalan (2010 sampai 2024) | RasyaAbhirama13, CC BY-SA 3.0 dan 4.0; Gunawan Kartapranata, CC BY-SA 3.0; Firzafp, CC BY 4.0 |
| Kereta gantung (2011) | musnahterinjak, CC BY-SA 3.0 |
| Pertunjukan malam (2023) | BPMI Sekretariat Presiden/Muchlis Jr, domain publik |

## Suara

Musiknya baru dan dibuat dari kode di `tools/film/sound_tmii.py`. Bunyinya meniru sifat angklung dan sasando; tiga anjungan dijawab satu birama masing-masing dengan bunyi yang meniru talempong, hasapi dan taganing, lalu gangsa. Bukan rekaman alat aslinya dan bukan lagu daerah. Suara air, burung, tonggeret, jangkrik, dan pengunjung juga dari kode. Narasi memakai Supertonic 3, suara F3. Rekaman yang dipakai ada di `artifacts/film/tmii/voice/`; jalankan `sound.py tmii --mix` supaya tidak direkam ulang.

## Membuat ulang

```powershell
python -X utf8 tools/film/fetch_osm.py tmii
python -X utf8 tools/film/build_park.py tmii
python -X utf8 tools/film/fetch_assets.py tmii
python -X utf8 tools/film/sound.py tmii
npm run film:build
python -X utf8 tools/film/render.py tmii
python -X utf8 tools/film/check.py tmii --listen
python -X utf8 tools/film/share.py tmii
python -X utf8 tools/film/cover.py tmii 1.4 "TAMAN MINI" "Indonesia sepanjang 500 meter"
```

`fetch_assets.py` mengunduh 253 MB dari daftar di `assets.json`. Film membaca `artifacts/film/tmii/aset/daftar.json`: permukaan yang tidak ada di daftar itu digambar sendiri oleh kode. Untuk film ini hanya foto permukaan yang didaftarkan. Langit, daun, dan tanaman dari unduhan itu tidak dipakai.

Data peta © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
