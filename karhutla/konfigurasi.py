"""Semua pilihan penelitian ada di sini, supaya mudah diubah dan ditulis di bab metode."""
from pathlib import Path

AKAR = Path(__file__).resolve().parent.parent
MENTAH = AKAR / "data" / "mentah"        # unduhan, tidak ikut ke GitHub
OLAHAN = AKAR / "data" / "olahan"        # hasil olah, tidak ikut ke GitHub
KELUARAN = AKAR / "keluaran"             # metrik dan prediksi
WEB = AKAR / "docs" / "web" / "data"             # data yang dibaca web
BATAS = AKAR / "data" / "batas_kalimantan.geojson"

# Wilayah: lima provinsi Kalimantan di Indonesia, kotak 0,25 derajat (sekitar 28 km)
SISI = 0.25
LAT = (-4.25, 4.50)
LON = (108.50, 119.00)

# Periode: 2018 sampai 2025 (8 tahun), dibagi menurut urutan waktu
TAHUN = range(2017, 2026)                 # arsip hotspot; 2017 hanya untuk riwayat Desember
AKHIR_LATIH = "2023-06-30"               # sekitar 70% hari pertama untuk latih
AKHIR_UJI = "2025-12-31"                 # setelah ini uji kedua: 2026
JENDELA = 30                             # model melihat 30 hari cuaca ke belakang
JARAK = 1                                # menebak kejadian 1 hari ke depan

# Input sesuai rancangan: suhu, hujan, kelembapan udara, kelembapan tanah
VARIABEL = ["suhu", "hujan", "rh", "tanah"]
# Riwayat hotspot 30 hari: di kotak itu sendiri dan di 8 kotak sekelilingnya (log(1+jumlah))
RIWAYAT = ["api", "api_sekitar"]
# Keadaan lahan tiap kotak: bagian yang berupa gambut dan tiap kelas tutupan lahan (tetap), lalu NDVI 16 hari
# terakhir dan selisihnya dari biasanya di bulan yang sama (berubah tiap hari)
LAHAN = ["gambut", "pohon", "semak_rumput", "pertanian", "terbangun", "lahan_basah"]
HIJAU = ["ndvi", "ndvi_selisih"]
# Susunan input yang dibandingkan: (deret harian, pakai keadaan lahan atau tidak)
VERSI = {"semua": (VARIABEL + RIWAYAT, True), "tanpa_lahan": (VARIABEL + RIWAYAT, False), "cuaca": (VARIABEL, False)}
UTAMA = "semua"                          # versi yang tampil di peta
SATUAN = {"suhu": "°C", "hujan": "mm", "rh": "%", "tanah": "m³/m³"}

BENIH = 42
