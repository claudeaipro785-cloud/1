"use strict";
/* 1. DATA
   Alat bantu kecil, isi berkas data, dan "ingatan" halaman (tanggal, model, dan pilihan lain).
   Berkas lain memakai yang ada di sini. */

const $ = id => document.getElementById(id);

// Menulis angka dan tanggal dengan gaya Indonesia
const f = (angka, desimal = 0) => Number(angka).toLocaleString("id-ID", { minimumFractionDigits: desimal, maximumFractionDigits: desimal });
const pct = (bagian, desimal = 1) => f(bagian * 100, desimal) + "%";
const HARI = 864e5;                                          // satu hari dalam milidetik
const utc = teks => Date.parse(teks + "T00:00Z");
const iso = t => new Date(t).toISOString().slice(0, 10);
const tgl = (t, gaya = { day: "numeric", month: "long", year: "numeric" }) => new Date(t).toLocaleDateString("id-ID", { ...gaya, timeZone: "UTC" });

// Ingatan halaman. Semua tombol mengubah isi S, lalu memanggil gambar().
const S = {
  model: "",            // model di peta utama
  banding: "",          // model pembanding, kosong kalau tidak membandingkan
  t: 0,                 // tanggal yang dilihat
  lapis: "tingkat",     // isi peta: tingkat, peluang, cocok, gambut, ndvi
  room: "beranda",      // room yang sedang dibuka
  titik: true,          // titik hotspot tampil atau tidak
  beda: true,           // tandai kotak yang berbeda saat membandingkan
  wilayah: null,        // null = seluruh Kalimantan
  kotak: null,          // nomor kotak yang dipilih
  uji: "uji",           // masa uji di bagian hasil
  putar: 0
};

let meta, kotak, metrik, ringkas, provinsi;

/* ---------- mengambil berkas ---------- */
const simpanan = {};                                         // berkas yang sudah diambil tidak diambil dua kali
function ambil(nama) {
  return simpanan[nama] ||= fetch("web/data/" + nama, { signal: AbortSignal.timeout?.(45000) })
    .then(r => { if (!r.ok) throw new Error(nama + " " + r.status); return r.json(); })
    .catch(galat => { delete simpanan[nama]; throw galat; }); // dihapus supaya bisa dicoba lagi
}
// Angka di berkas disimpan sebagai teks base64 supaya ringan. Fungsi ini membukanya kembali.
const urai = teks => Uint8Array.from(atob(teks), c => c.charCodeAt(0));
const sekali = (kunci, buat) => simpanan[kunci] ||= buat().catch(galat => { delete simpanan[kunci]; throw galat; });

const peluang = (model, y) => sekali(`p ${model} ${y}`, () => ambil(`peluang_${meta.model[model]}_${y}.json`).then(j => urai(j.b64)));
const hotspot = y => sekali("h " + y, () => ambil(`hotspot_${y}.json`).then(j => urai(j.b64)));
const ndvi = y => sekali("n " + y, () => ambil(`ndvi_${y}.json`).then(j => ({ nilai: urai(j.b64), selisih: urai(j.selisih) })));
const KELOMPOK = 50;                                         // cuaca dipecah per 50 kotak supaya yang diunduh cuma yang perlu
const cuaca = (y, i) => { const g = Math.floor(i / KELOMPOK); return sekali(`c ${y} ${g}`, () => ambil(`cuaca/${y}_${g}.json`).then(j => ({ ...j, v: Object.fromEntries(Object.entries(j.b64).map(([k, b]) => [k, urai(b)])) }))); };
const kabupaten = () => ambil("kabupaten.json");

/* ---------- tanggal dan ambang ---------- */
const tahunnya = t => String(new Date(t).getUTCFullYear());
const urut = t => (t - utc(meta.tahun[tahunnya(t)].mulai)) / HARI;       // hari ke berapa di berkas tahun itu
const terekam = t => meta.tahun[tahunnya(t)].terekam[urut(t)] === "1";   // satelit merekam atau tidak
const awal = () => utc(Object.values(meta.tahun)[0].mulai);
const akhir = () => { const m = Object.values(meta.tahun).at(-1); return utc(m.mulai) + (m.hari - 1) * HARI; };
const batasi = t => Math.min(akhir(), Math.max(awal(), t));

// Peluang disimpan 0 sampai 200, jadi satu langkah = 0,5%. Karena itu ambangnya digeser setengah langkah.
const ambang = (model, y = tahunnya(S.t)) => meta.tahun[y].ambang[model];
const ditandai = (nilai, model, y) => nilai / 200 >= ambang(model, y) - .0025;

/* ---------- wilayah: seluruh Kalimantan, satu provinsi, atau satu kabupaten ---------- */
const diWilayah = i => !S.wilayah || S.wilayah.isi.has(i);
const namaWilayah = () => S.wilayah ? S.wilayah.nama : "Seluruh Kalimantan";
const jumlahKotak = () => S.wilayah ? S.wilayah.isi.size : meta.kotak;

async function buatWilayah(kunci) {                          // "p:Kalimantan Barat" atau "k:Kabupaten Sintang"
  if (!kunci) return null;
  const nama = kunci.slice(2);
  if (kunci[0] === "p") {
    const isi = new Set(); kotak.provinsi.forEach((p, i) => p === nama && isi.add(i));
    if (!isi.size) return null;
    const la = [...isi].map(i => kotak.lat[i]), lo = [...isi].map(i => kotak.lon[i]), s = meta.sisi / 2;
    return { kunci, nama, isi, provinsi: nama, batas: [[Math.min(...la) - s, Math.min(...lo) - s], [Math.max(...la) + s, Math.max(...lo) + s]] };
  }
  const k = (await kabupaten()).find(q => q.nama === nama);
  return k ? { kunci, nama, isi: new Set(k.kotak), provinsi: k.provinsi, dekat: k.dekat, bentuk: k.bentuk, batas: [k.batas.slice(0, 2), k.batas.slice(2)] } : null;
}

/* ---------- mencocokkan tebakan dengan kenyataan ----------
   tp = tertebak, fp = alarm palsu, fn = terlewat */
const golong = (p, h, model, y) => ditandai(p, model, y) ? (h > 0 ? "tp" : "fp") : (h > 0 ? "fn" : "");
function hitung(P, H, model, y) {
  const c = { tp: 0, fp: 0, fn: 0 };
  for (let i = 0; i < meta.kotak; i++) if (diWilayah(i)) { const g = golong(P[i], H[i], model, y); if (g) c[g]++; }
  return c;
}

/* ---------- tiga tingkat ----------
   Batasnya masih usulan: di bawah 20% rendah, 20 sampai 50% sedang, 50% ke atas tinggi. */
const TINGKAT = [["Rendah", 0, "#fedf86"], ["Sedang", .2, "#ee7420"], ["Tinggi", .5, "#7d1207"]];
const tingkat = nilai => nilai / 200 >= TINGKAT[2][1] ? 2 : nilai / 200 >= TINGKAT[1][1] ? 1 : 0;   // 0 rendah, 1 sedang, 2 tinggi
const hitungTingkat = P => { const c = [0, 0, 0]; for (const p of P) c[tingkat(p)]++; return c; };

// Kabupaten dengan kotak tingkat tinggi terbanyak. Kalau sama, yang rata-rata peluangnya lebih besar didahulukan
function lokasiRawan(P, daftar, n = 5) {
  return daftar.filter(k => !k.dekat).map(k => ({
    nama: k.nama, provinsi: k.provinsi, kotak: k.kotak.length,
    tinggi: k.kotak.filter(i => tingkat(P[i]) === 2).length, rata: k.kotak.reduce((a, i) => a + P[i], 0) / k.kotak.length / 200
  })).sort((a, b) => b.tinggi - a.tinggi || b.rata - a.rata).slice(0, n);
}

/* ---------- warna isi peta ---------- */
const API = ["#fff6cf", "#fedf86", "#fbb04a", "#ee7420", "#c93a12", "#7d1207"], BATAS_API = [0, .05, .1, .2, .4, .6];
const COCOK = {
  tp: ["#0f8a6d", "Tertebak: ditandai dan benar ada hotspot"],
  fn: ["#7b3fa0", "Terlewat: ada hotspot, tapi tidak ditandai"],
  fp: ["#e8a317", "Alarm palsu: ditandai, tapi tidak ada hotspot"]
};
const GAMBUT = [["#f3ece3", 0, "Tidak ada"], ["#d9c3a5", 1, "1%"], ["#b08d64", 10, "10%"], ["#7d5a3a", 30, "30%"], ["#4a2f1c", 60, "60%+"]];
const HIJAU = [["#a86b3c", 0, "< 0,3"], ["#d9c47a", .3, "0,3"], ["#a9c77b", .5, "0,5"], ["#5c9e57", .65, "0,65"], ["#1f6b3a", .8, "0,8+"]];
const skala = (tangga, v) => { let k = 0; while (k < tangga.length - 1 && v >= tangga[k + 1][1]) k++; return tangga[k][0]; };
const TANGGA_API = API.map((w, i) => [w, BATAS_API[i], f(BATAS_API[i] * 100) + "%" + (i === 5 ? "+" : "")]);

// Warna satu kotak, dipakai oleh peta di layar dan oleh gambar PNG
function warnaKotak(i, d) {
  if (S.lapis === "tingkat") return TINGKAT[tingkat(d.P[i])][2];
  if (S.lapis === "peluang") return skala(TANGGA_API, d.P[i] / 200);
  if (S.lapis === "gambut") return skala(GAMBUT, kotak.lahan.gambut[i]);
  if (S.lapis === "ndvi") return skala(HIJAU, d.V[i] / 250);
  if (!d.ada) return ditandai(d.P[i], d.model, d.y) ? COCOK.fp[0] : null;
  const g = golong(d.P[i], d.H[i], d.model, d.y);
  return g ? COCOK[g][0] : null;
}
