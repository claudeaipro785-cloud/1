# Prediksi Kebakaran Kalimantan

Peta web yang menampilkan tebakan tiga model (TCN, 1D CNN, dan Random Forest): kotak mana di Kalimantan yang besok kemungkinan ada titik api. Tiap tebakan bisa langsung dicocokkan dengan hotspot yang benar terjadi, sampai Desember 2026.

**Buka petanya:** https://raw.githack.com/claudeaipro785-cloud/1/main/docs/index.html

![Room Beranda](docs/gambar/beranda.png)

| Room Peta | Room Peringatan |
|---|---|
| ![Room Peta](docs/gambar/peta.png) | ![Room Peringatan](docs/gambar/peringatan.png) |

## Yang bisa dilakukan di web

Webnya dibagi menjadi lima room. Semuanya ada di satu halaman, jadi pindah room tidak memuat ulang.

| Room | Isinya |
|---|---|
| Beranda | Ringkasan satu hari: pulau 3D yang bisa diputar, jumlah kotak tiap tingkat, gelombang musim, lima lokasi paling rawan, dan ketepatan model |
| Peta | Peta 701 kotak dengan pilihan model, tanggal, provinsi, dan kabupaten. Bisa membandingkan dua model, menyalin link, dan mengunduh PNG, CSV, atau GeoJSON |
| Peringatan | Peringatan yang bisa didengar, lima lokasi paling rawan, dan pesan yang siap dibagikan ke Telegram |
| Model | Hasil ketiga model dibanding patokan tanpa model, dan seberapa bisa dipercaya angka peluangnya |
| Tentang | Tujuan, cara kerja, sumber data, istilah, dan cara mengutip |

- Ctrl K membuka pencarian cepat untuk room, kabupaten, dan istilah.
- Peta bisa dipakai dengan keyboard: Enter memilih kotak, panah pindah kotak, tambah dan kurang memperbesar, Escape menutup.
- Suaranya memakai suara bawaan perangkat. Browser melarang suara menyala sendiri, jadi harus ditekan dulu. Kalau perangkat belum punya suara bahasa Indonesia, logatnya bisa terdengar asing.

### Tiga tingkat kerawanan

| Tingkat | Peluang api | Yang benar terbakar |
|---|---|---|
| Rendah | di bawah 20% | 2 sampai 3% |
| Sedang | 20 sampai 50% | 34 sampai 39% |
| Tinggi | 50% ke atas | 68 sampai 78% |

Kolom terakhir dihitung dari dua masa uji dan ketiga model. Batas tingkatnya masih usulan. Tingkat ini berbeda dengan "ditandai model", yang memakai ambang sekitar 21 sampai 23% dari data validasi.

## Hasil

Ada dua masa uji yang tidak dipakai saat melatih. Yang pertama Juli 2023 sampai 2025. Yang kedua 2026, tahun yang jauh lebih parah: 12,3% kotak terbakar per hari, dibanding 5,0% di masa uji pertama.

| Model | Input | F1 | Precision | Recall | F1 2026 | Precision 2026 | Recall 2026 |
|---|---|---|---|---|---|---|---|
| Random Forest | cuaca, hotspot, lahan | 0,478 | 46,9% | 48,8% | 0,648 | 57,5% | 74,2% |
| TCN | cuaca, hotspot, lahan | 0,477 | 44,7% | 51,3% | 0,639 | 55,5% | 75,4% |
| 1D CNN | cuaca, hotspot, lahan | 0,471 | 44,0% | 50,8% | 0,636 | 54,5% | 76,3% |
| Random Forest | cuaca, hotspot | 0,476 | 46,2% | 49,1% | 0,645 | 56,6% | 74,8% |
| TCN | cuaca, hotspot | 0,476 | 45,0% | 50,5% | 0,639 | 55,4% | 75,7% |
| 1D CNN | cuaca, hotspot | 0,473 | 43,6% | 51,7% | 0,635 | 54,4% | 76,4% |
| TCN | cuaca saja | 0,309 | 26,1% | 37,7% | 0,485 | 34,6% | 81,3% |
| Random Forest | cuaca saja | 0,305 | 24,7% | 39,8% | 0,478 | 33,6% | 82,7% |
| 1D CNN | cuaca saja | 0,301 | 24,8% | 38,3% | 0,485 | 34,5% | 81,8% |
| *Sama seperti hari ini* | patokan | 0,401 | 40,1% | 40,2% | 0,588 | 58,8% | 58,7% |
| *Rata-rata bulan yang sama* | patokan | 0,303 | 23,6% | 42,4% | 0,455 | 58,4% | 37,2% |
| *Selalu menjawab tidak ada api* | patokan | 0,000 | 0,0% | 0,0% | 0,000 | 0,0% | 0,0% |

Input "cuaca, hotspot, lahan" dan "cuaca, hotspot" adalah rata-rata tiga kali latihan. Baris lain satu kali.

- **Ketiga model hampir seri.** Di 2026 Random Forest sedikit di depan.
- **Model mengalahkan patokan "sama seperti hari ini"** di kedua masa uji, tapi hanya kalau riwayat hotspot ikut jadi input.
- **Gambut, tutupan lahan, dan NDVI hampir tidak menaikkan hasil.** Perubahan F1-nya paling besar sekitar 0,003. Kemungkinan karena riwayat hotspot sudah menunjukkan kotak mana yang sering terbakar.
- **Angka peluangnya cukup bisa dipercaya.** Kotak yang diberi peluang 40 sampai 60% benar terbakar 51 sampai 58% dari waktu, tergantung model dan masa uji. Untuk peluang 60% ke atas, 74 sampai 84%.
- **Jangan pakai akurasi untuk membandingkan.** Di masa uji pertama, menjawab "tidak ada api" terus pun akurasinya 95%.

F1 2026 tidak bisa dibandingkan langsung dengan F1 2023 sampai 2025. Makin banyak kotak yang terbakar, makin mudah F1 menjadi tinggi. Bandingkan dengan patokan di kolom yang sama.

## Cara kerja

1. Kalimantan dibagi menjadi 701 kotak berukuran 0,25° (sekitar 28 km).
2. Input tiap kotak: 30 hari suhu maksimum, hujan, kelembapan udara, dan kelembapan tanah; jumlah hotspot di kotak itu dan di 8 kotak sekitarnya; bagian gambut, tutupan lahan, dan NDVI.
3. Target: ada minimal satu hotspot di kotak itu keesokan harinya.
4. Data dibagi menurut waktu, tidak diacak:

| Bagian | Rentang | Contoh | Ada api |
|---|---|---|---|
| Latih | Jan 2019 sampai Jun 2023 | 1.111.085 | 3,5% |
| Validasi | Jan sampai Des 2018 | 255.865 | 5,1% |
| Uji | Jul 2023 sampai Des 2025 | 620.385 | 5,0% |
| Uji kedua | Jan sampai 16 Des 2026 | 245.350 | 12,3% |

Validasi dipakai untuk menghentikan latihan, memilih ambang, dan memilih susunan input yang tampil di peta. Satu catatan: riwayat hotspot ditambahkan setelah versi cuaca saja terlihat lemah di masa uji pertama. Tahun 2026 baru dinilai setelah semua pilihan itu selesai.

## Data

| Data | Sumber |
|---|---|
| Suhu, kelembapan udara, kelembapan tanah | ERA5-Land, Copernicus Climate Change Service, lewat arsip terbuka [Open-Meteo](https://open-meteo.com) |
| Hujan | ERA5, sumber yang sama |
| Hotspot 2017 sampai 2025 | VIIRS S-NPP 375 m, [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov) |
| Hotspot 2026 | VIIRS S-NPP, dan NOAA-20 saat S-NPP padam. Sumber: SIPONGI KEMENHUT, [SiPongi](https://sipongi.gakkum.kehutanan.go.id/sebaran-titik-panas) |
| NDVI | [NOAA Climate Data Record](https://registry.opendata.aws/noaa-cdr-terrestrial/), VIIRS harian 0,05°, dirata-rata 16 hari |
| Tutupan lahan | [ESA WorldCover 2020](https://esa-worldcover.org), CC BY 4.0 |
| Gambut | [Global Forest Watch](https://www.globalforestwatch.org), gabungan Miettinen dkk. 2016 dan Gumbricht dkk. 2017, CC BY 4.0 |
| Batas provinsi | Kontributor OpenStreetMap (ODbL) lewat [geoBoundaries](https://www.geoboundaries.org) |
| Batas kabupaten dan kota | BPS 2020 lewat [geoBoundaries](https://www.geoboundaries.org), CC BY 3.0 IGO. Hanya untuk pencarian dan ringkasan di web, tidak dipakai model |

### Kenapa SiPongi tidak dipakai untuk semua tahun

Unduhan publik SiPongi tidak lengkap di tahun-tahun awal. Tabel ini menghitung berapa bagian kotak-hari ada api di NASA FIRMS yang juga tercatat di SiPongi untuk satelit S-NPP:

| Tahun | Tercatat juga di SiPongi |
|---|---|
| 2018 | 15% |
| 2019 | 21% |
| 2020 | 61% |
| 2021 | 79% |
| 2022 | 87% |
| 2023 | 99% |
| 2024 | 97% |
| 2025 | 100% |

Sejak 2023 keduanya praktis sama. Karena itu FIRMS dipakai untuk melatih, dan SiPongi untuk 2026 yang arsip tahunannya di FIRMS belum terbit. Rinciannya ada di `keluaran/banding_sipongi_firms.csv`.

## Menjalankan sendiri

Web peta, cukup Python bawaan:

```bash
python -m http.server 8000 --directory docs
# buka http://localhost:8000
```

Versi Streamlit dan leafmap:

```bash
pip install -r requirements.txt
streamlit run app.py
```

Mengulang dari data mentah sampai web:

```bash
pip install -r requirements-latih.txt
python -m karhutla.data_cuaca      # cuaca
python -m karhutla.data_api        # hotspot NASA FIRMS
python -m karhutla.data_sipongi 2026-01-01 2026-12-16   # hotspot SiPongi
python -m karhutla.data_ndvi       # NDVI
python -m karhutla.data_lahan      # gambut dan tutupan lahan
python -m karhutla.fitur           # gabungkan semuanya
python -m karhutla.latih           # latih dan uji, sekitar satu jam di CPU 2 inti
python -m karhutla.ekspor          # tulis data untuk web, termasuk daftar kabupaten dan ringkasan
pytest -q
```

## Isi repo

```
docs/       web peta, tanpa framework dan tanpa proses build
  index.html      isi halaman
  web/gaya.css        warna, ukuran, menu, kartu, dan isi tiap room
  web/gaya-peta.css   khusus room Peta
  web/js/             dua belas berkas pendek, dibaca berurutan
    01-data.js          mengambil berkas, tanggal, wilayah, tingkat, dan warna
    02-peta.js          peta Leaflet dan 701 kotaknya
    03-panel.js         ringkasan, legenda, provinsi, dan pencarian kabupaten
    04-waktu.js         tombol Putar dan garis waktu
    05-rincian.js       rincian satu kotak dan kendali keyboard
    06-unduh.js         link, CSV, GeoJSON, dan gambar PNG
    07-model.js         isi room Model dan Tentang
    08-peringatan.js    lima lokasi, suara, dan pesan Telegram
    09-pulau.js         pulau 3D di Beranda, digambar di kanvas biasa
    10-beranda.js       angka, gelombang musim, dan ketepatan di Beranda
    11-room.js          pindah room dan pencarian cepat
    12-mulai.js         memulai halaman dan menghubungkan tombol
  web/data/       hasil model dan data peta dalam JSON
app.py      versi Streamlit dan leafmap
karhutla/   pengambilan data, fitur, model, latihan, ekspor
            semua pilihan penelitian ada di konfigurasi.py
keluaran/   metrik.json, perbandingan SiPongi dan FIRMS, bobot TCN dan 1D CNN
tests/      uji otomatis
```

Bobot Random Forest terlalu besar untuk disimpan di sini. `karhutla.latih` membuatnya lagi.

## Batasan

- Hotspot adalah titik panas yang terlihat satelit. Awan dan asap tebal bisa menutupinya, dan tidak semua titik adalah kebakaran lahan.
- Kegiatan pembukaan lahan belum ikut dihitung.
- Tutupan lahan memakai peta 2020 dan dianggap tetap. Kebun sawit di peta itu masuk kelas pohon.
- Peta gambutnya gabungan dua peta global. Luasnya di sini sekitar 8,7 juta ha, lebih besar dari 5,7 juta ha di atlas gambut Kalimantan (Wahyunto dkk., 2004). Cukup untuk masukan model, jangan dipakai untuk menghitung luas gambut.
- Enam kota yang lebih kecil dari satu kotak (Balikpapan, Banjarmasin, Bontang, Pontianak, Singkawang, Tarakan) memakai kotak terdekat.
- Satu kotak sekitar 28 km, jadi peta ini tidak bisa dibaca sampai tingkat desa.
- Cuacanya data yang sudah terjadi, sampai 16 Desember 2026, bukan prakiraan.
- Sejak 2 November 2026 dan pada beberapa hari sebelumnya, S-NPP tidak merekam. Hari itu diisi NOAA-20, yang sensornya sama.
- Cuaca 1 sampai 12 Januari 2022 kosong di sumbernya. Contoh yang menyentuh tanggal itu tidak dipakai.

Halaman riset, bukan peringatan resmi. Untuk kondisi terkini lihat [SiPongi](https://sipongi.gakkum.kehutanan.go.id) dan [BMKG](https://www.bmkg.go.id).
