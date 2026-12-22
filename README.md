# Prediksi Kebakaran Kalimantan

Peta web yang menampilkan tebakan tiga model (TCN, 1D CNN, dan Random Forest): kotak mana di Kalimantan yang besok kemungkinan ada titik api. Tiap tebakan bisa langsung dicocokkan dengan hotspot yang benar terjadi.

**Buka petanya:** https://raw.githack.com/claudeaipro785-cloud/1/main/docs/index.html

![Tampilan peta](docs/gambar/tampilan.png)

## Yang bisa dilakukan di web

- Ganti model, tanggal, dan tahun, atau putar satu musim kebakaran seperti video.
- Lihat peluang api, atau lihat mana yang tertebak, terlewat, dan alarm palsu.
- Klik satu kotak untuk melihat hujan, kelembapan tanah, kelembapan udara, suhu, dan hotspot 30 hari sebelumnya.
- Unduh hasil satu hari sebagai CSV atau GeoJSON, lalu buka di QGIS.

## Hasil

Diuji pada Juli 2023 sampai Desember 2025, data yang tidak dipakai saat melatih.

| Model | F1 | Precision | Recall | Akurasi |
|---|---|---|---|---|
| Random Forest | 0,476 | 46,2% | 49,1% | 94,6% |
| TCN | 0,476 | 45,1% | 50,4% | 94,5% |
| 1D CNN | 0,472 | 44,1% | 50,9% | 94,3% |
| TCN, cuaca saja | 0,308 | 26,1% | 37,5% | 91,6% |
| Random Forest, cuaca saja | 0,305 | 24,7% | 39,8% | 90,9% |
| 1D CNN, cuaca saja | 0,304 | 25,2% | 38,2% | 91,3% |
| *Patokan: sama seperti hari ini* | 0,401 | 40,1% | 40,2% | 94,0% |
| *Patokan: rata-rata bulan yang sama* | 0,303 | 23,6% | 42,4% | 90,3% |
| *Patokan: selalu menjawab tidak ada api* | 0,000 | 0,0% | 0,0% | 95,0% |

Tiga baris teratas adalah rata-rata tiga kali latihan. Baris lain satu kali.

- Ketiga model praktis seri. Selisih F1-nya lebih kecil dari 0,01.
- Semuanya lebih baik dari patokan terbaik (0,401), tapi hanya kalau riwayat hotspot ikut jadi input. Dengan cuaca saja, model kalah dari patokan itu.
- Jangan pakai akurasi untuk membandingkan. Hanya 5% kotak yang benar terbakar, jadi menjawab "tidak ada api" terus pun akurasinya 95%.

## Cara kerja

1. Kalimantan dibagi menjadi 701 kotak berukuran 0,25° (sekitar 28 km).
2. Input tiap kotak: 30 hari suhu maksimum, hujan, kelembapan udara, kelembapan tanah, serta jumlah hotspot di kotak itu dan di 8 kotak sekitarnya.
3. Target: ada minimal satu hotspot di kotak itu keesokan harinya.
4. Data dibagi menurut waktu, tidak diacak:

| Bagian | Rentang | Contoh | Ada api |
|---|---|---|---|
| Latih | Jan 2019 sampai Jun 2023 | 1.111.085 | 3,5% |
| Validasi | Jan sampai Des 2018 | 255.865 | 5,1% |
| Uji | Jul 2023 sampai Des 2025 | 620.385 | 5,0% |

Validasi dipakai untuk menghentikan latihan dan memilih ambang. Data uji tidak dipakai untuk melatih atau memilih ambang. Satu catatan: riwayat hotspot baru ditambahkan setelah versi cuaca saja terlihat lemah di data uji.

## Data

| Data | Sumber |
|---|---|
| Suhu, kelembapan udara, kelembapan tanah | ERA5-Land, Copernicus Climate Change Service, lewat arsip terbuka [Open-Meteo](https://open-meteo.com) |
| Hujan | ERA5, sumber yang sama |
| Hotspot | VIIRS S-NPP 375 m, [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov), tingkat kepercayaan nominal dan tinggi |
| Batas provinsi | Kontributor OpenStreetMap (ODbL) lewat [geoBoundaries](https://www.geoboundaries.org) |

CSV hotspot dari SiPongi juga bisa dipakai. Taruh di `data/mentah/sipongi/`, lalu jalankan `python -m karhutla.data_api --sipongi`.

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
python -m karhutla.data_cuaca   # unduh cuaca
python -m karhutla.data_api     # unduh hotspot, hitung per kotak
python -m karhutla.fitur        # gabungkan
python -m karhutla.latih        # latih dan uji, sekitar 25 menit di CPU 2 inti
python -m karhutla.ekspor       # tulis data untuk web
pytest -q
```

## Isi repo

```
docs/       web peta (HTML, CSS, JavaScript, Leaflet) dan datanya
app.py      versi Streamlit dan leafmap
karhutla/   pengambilan data, fitur, model, latihan, ekspor
            semua pilihan penelitian ada di konfigurasi.py
keluaran/   metrik.json dan bobot TCN serta 1D CNN
tests/      uji otomatis
```

Bobot Random Forest terlalu besar untuk disimpan di sini. `karhutla.latih` membuatnya lagi.

## Batasan

- Hotspot adalah titik panas yang terlihat satelit. Awan dan asap tebal bisa menutupinya, dan tidak semua titik adalah kebakaran lahan.
- Pembukaan lahan, jenis lahan, dan gambut belum ikut dihitung.
- Satu kotak sekitar 28 km, jadi peta ini tidak bisa dibaca sampai tingkat desa.
- Cuacanya data yang sudah terjadi, sampai 16 Desember 2026, bukan prakiraan.
- Tebakan 2026 memakai versi cuaca saja karena arsip hotspot tahun itu belum terbuka. Versi ini jauh lebih lemah dan sering menandai terlalu banyak kotak.
- Cuaca 1 sampai 12 Januari 2022 kosong di sumbernya. Contoh yang menyentuh tanggal itu tidak dipakai.

Halaman riset, bukan peringatan resmi. Untuk kondisi terkini lihat [SiPongi](https://sipongi.menlhk.go.id) dan [BMKG](https://www.bmkg.go.id).
