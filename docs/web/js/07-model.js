/* 7. MODEL DAN TENTANG
   Isi room Model (tabel dan tiga grafik) dan room Tentang (cara kerja, data, istilah, cara mengutip).
   Semua angka diambil dari berkas data, tidak ada yang diketik tangan. */

const masa = m => S.uji === "uji" ? m : m.uji_2026;
const rata = a => a.reduce((x, y) => x + y, 0) / a.length;

/* ---------- hasil model ---------- */
// Angka tabel: rata-rata tiga latihan dengan awal acak berbeda. Peta memakai latihan pertama.
function ringkasModel(m) {
  const u = m.ulangan?.length > 1 ? m.ulangan.map(masa) : null, q = masa(m), o = {};
  for (const k of ["f1", "precision", "recall", "akurasi"]) o[k] = u ? rata(u.map(x => x[k])) : q[k];
  o.sd = u ? Math.sqrt(u.reduce((a, x) => a + (x.f1 - o.f1) ** 2, 0) / (u.length - 1)) : null;
  return o;
}
function isiHasil() {
  const susun = g => Object.entries(g).map(([n, m]) => [n, ringkasModel(m)]).sort((a, b) => b[1].f1 - a[1].f1);
  const V = metrik.versi, u = susun(V[metrik.pengaturan.utama]), tl = susun(V.tanpa_lahan), cs = susun(V.cuaca), pt = susun(metrik.patokan), U = metrik.data[S.uji];
  const [n1, m1] = u[0], [nq, q1] = pt[0], F = g => rata(g.map(x => x[1].f1));
  const seri = m1.f1 - u.at(-1)[1].f1 < .01, menang = u.every(x => x[1].f1 > q1.f1 + .005), naik = F(u) - F(tl);
  for (const b of $("masa").children) b.setAttribute("aria-pressed", b.dataset.v === S.uji);

  $("hjudul").textContent = seri ? `Ketiga model praktis seri, F1 sekitar ${f(F(u), 2)}` : `${n1} ${m1.f1 - u[1][1].f1 < .03 ? "sedikit di depan" : "paling baik"}, F1 ${f(m1.f1, 2)}`;
  $("hteks").textContent = [
    `Dari 100 kotak yang ditandai ${n1}, sekitar ${f(m1.precision * 100)} benar ada hotspot keesokan harinya. Dari 100 kotak yang benar terbakar, sekitar ${f(m1.recall * 100)} tertangkap.`,
    `${menang ? "Semua model lebih baik" : m1.f1 > q1.f1 + .005 ? "Hanya sebagian model yang lebih baik" : "Model belum lebih baik"} dari patokan sederhana "${nq.toLowerCase()}", dengan F1 ${f(q1.f1, 2)}.`,
    Math.abs(naik) < .005 ? "Menambah gambut, tutupan lahan, dan NDVI hampir tidak mengubah F1." : `Menambah gambut, tutupan lahan, dan NDVI ${naik > 0 ? "menaikkan" : "menurunkan"} F1 sekitar ${f(Math.abs(naik), 3)}.`,
    `Dengan cuaca saja, F1 cuma sekitar ${f(F(cs), 2)}.`
  ].join(" ");

  const baris = (n, m, k) => `<tr class="${k}"><td>${n}</td><td class="f"><div><span class="bt"><b style="width:${m.f1 * 100}%"></b></span><b>${f(m.f1, 3)}</b></div></td><td>${pct(m.precision)}</td><td>${pct(m.recall)}</td><td>${pct(m.akurasi)}</td><td>${m.sd === null ? "–" : "± " + f(m.sd, 3)}</td></tr>`;
  const kelompok = (t, g, k) => `<tr class="kel"><th colspan="6" scope="colgroup"><span>${t}</span></th></tr>` + g.map(([n, m]) => baris(n, m, k)).join("");
  const istilah = (id, n) => `<th scope="col"><a href="#i-${id}">${n}</a></th>`;
  $("tmetrik").innerHTML = `<thead><tr><th scope="col">Model</th>${istilah("f1", "F1")}${istilah("precision", "Precision")}${istilah("recall", "Recall")}${istilah("akurasi", "Akurasi")}<th scope="col">Beda antar latihan</th></tr></thead><tbody>${kelompok("Cuaca, riwayat hotspot, dan keadaan lahan (dipakai di peta)", u, "")}${kelompok("Cuaca dan riwayat hotspot", tl, "cs")}${kelompok("Cuaca saja", cs, "cs")}${kelompok("Patokan tanpa model", pt, "pt")}</tbody>`;
  $("hcatat").textContent = `Dua kelompok teratas adalah rata-rata tiga kali latihan. Akurasi mudah menipu: selalu menjawab "tidak ada api" saja sudah ${pct(masa(metrik.patokan["Selalu menjawab tidak ada api"]).akurasi)}, karena cuma ${f(U.persen, 1)}% kotak yang benar terbakar. Karena itu F1 yang dipakai untuk membandingkan.`;
  grafikModel();
}
function grafikModel() { if (metrik) { matriks(); bulanan(); percaya(); } }
function matriks() {
  const m = masa(metrik.versi[metrik.pengaturan.utama][S.model]), petak = (n, t, w) => `<div style="background:${w}"><b>${f(n)}</b><span>${t}</span></div>`;
  $("matriks").innerHTML = petak(m.tp, "Tertebak: ditandai dan benar terbakar", "#0b7259") + petak(m.fn, "Terlewat: terbakar tapi tidak ditandai", "#7b3fa0")
    + petak(m.fp, "Alarm palsu: ditandai tapi tidak terbakar", "#8f6200") + petak(m.tn, "Benar tenang: tidak ditandai, tidak terbakar", "#5c5450");
}
function bulanan() {
  const kolom = ringkas.urutan.indexOf(meta.model[S.model]) + 1, B = ringkas.bulanan[S.uji].map(b => [b[0], b[1], b[kolom]]);
  const svg = $("bulanan"), W = svg.clientWidth || 500, H = 270, kiri = 52, atas = 14, bawah = 228;
  const mx = Math.max(...B.flatMap(b => b.slice(1))), st = [500, 1000, 2000, 2500, 5000].find(q => mx / q <= 5) || 10000, puncak = Math.ceil(mx / st) * st;
  const Y = v => bawah - v / puncak * (bawah - atas), lebar = (W - kiri) / B.length;
  let s = "";
  for (let v = 0; v <= puncak; v += st) s += `<line x1="${kiri}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--garis)"/><text x="${kiri - 7}" y="${Y(v) + 4}" text-anchor="end">${f(v)}</text>`;
  B.forEach(([b, api], i) => {
    const x = kiri + i * lebar, januari = b.endsWith("-01");
    s += `<rect x="${x + 1}" width="${Math.max(2, lebar - 2)}" y="${Y(api)}" height="${bawah - Y(api)}" fill="var(--batang)"/>`;
    if (januari || i === 0 || (B.length <= 12 && i % 3 === 0)) s += `<text x="${x}" y="${bawah + 17}">${januari && S.uji === "uji" ? b.slice(0, 4) : tgl(utc(b + "-01"), S.uji === "uji" ? { month: "short", year: "numeric" } : { month: "short" })}</text>`;
  });
  s += `<path d="M${B.map((b, i) => (kiri + (i + .5) * lebar).toFixed(1) + " " + Y(b[2]).toFixed(1)).join("L")}" fill="none" stroke="var(--modelA)" stroke-width="2.500" stroke-linejoin="round"/>`;
  s += B.map(([b, api, tanda], i) => `<rect x="${kiri + i * lebar}" width="${lebar}" y="0" height="${bawah}" fill="transparent"><title>${tgl(utc(b + "-01"), { month: "long", year: "numeric" })}: ${f(api)} kotak ada hotspot, ${f(tanda)} ditandai ${S.model}</title></rect>`).join("");
  s += `<rect x="${kiri}" y="${H - 13}" width="12" height="12" fill="var(--batang)"/><text x="${kiri + 18}" y="${H - 3}">Ada hotspot</text><rect x="${kiri + 108}" y="${H - 9}" width="16" height="3" fill="var(--modelA)"/><text x="${kiri + 130}" y="${H - 3}">Ditandai ${S.model}</text>`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.innerHTML = s;
}

// Seberapa sering tiap tingkat peluang benar terbakar. Angkanya dihitung di karhutla/data_web.py
function percaya() {
  const v = ringkas.terbukti[S.uji][meta.model[S.model]];
  $("percaya").innerHTML = `<div class="percaya">${API.map((w, i) => `<div><span>${i ? f(BATAS_API[i] * 100) + (i === 5 ? "% ke atas" : ` sampai ${f(BATAS_API[i + 1] * 100)}%`) : "di bawah 5%"}</span><span class="bl"><i style="width:${v[i] * 100}%;background:${w}"></i></span><b>${f(v[i] * 100)}%</b></div>`).join("")}</div>`;
}

/* ---------- cara kerja ---------- */
function isiCaraKerja() {
  const D = metrik.data, r = b => [D[b].dari, D[b].sampai].map(x => tgl(utc(x), { month: "short", year: "numeric" })).join(" sampai ");
  $("alur").innerHTML = [
    ["Ambil cuaca", `Suhu maksimum, hujan, kelembapan udara, dan kelembapan tanah harian untuk ${f(meta.kotak)} kotak ${f(meta.sisi, 2)}° di Kalimantan.`],
    ["Ambil hotspot", "Titik panas VIIRS dari NASA FIRMS dan, untuk 2026, dari SiPongi. Kotak dengan minimal satu hotspot dianggap terbakar."],
    ["Ambil keadaan lahan", "Bagian gambut, tutupan lahan 2020, dan NDVI 16 hari terakhir di tiap kotak."],
    ["Latih tiga model", `TCN, 1D CNN, dan Random Forest melihat ${metrik.pengaturan.jendela_hari} hari cuaca, riwayat hotspot, dan keadaan lahan, lalu menebak ada api atau tidak keesokan harinya.`],
    ["Uji di tahun yang belum dilihat", `Metrik dihitung dari ${r("uji")}, lalu sekali lagi di 2026. Data itu tidak pernah dipakai saat melatih.`],
    ["Tampilkan di peta", "Peluang tiap kotak digambar sebagai gradasi warna dan bisa dicocokkan dengan hotspot yang sebenarnya."]
  ].map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join("");
  $("tdata").innerHTML = `<thead><tr><th scope="col">Bagian</th><th scope="col">Rentang</th><th scope="col">Contoh</th><th scope="col">Ada api</th></tr></thead><tbody>${[["Latih", "latih"], ["Validasi", "validasi"], ["Uji", "uji"], ["Uji kedua", "uji_2026"]].map(([n, k]) => `<tr><td><b>${n}</b></td><td>${r(k)}</td><td>${f(D[k].contoh)}</td><td>${f(D[k].persen, 1)}%</td></tr>`).join("")}</tbody>`;
  $("batas").innerHTML = [
    "Hotspot adalah titik panas yang terlihat satelit. Awan dan asap tebal bisa menutupinya, dan tidak semua titik adalah kebakaran lahan.",
    "Kegiatan pembukaan lahan tidak ikut dihitung, padahal ulah manusia berperan besar.",
    "Tutupan lahan memakai peta 2020 dan dianggap tetap. Kebun sawit di peta itu masuk kelas pohon.",
    "Peta gambutnya gabungan dua peta global dan lebih luas dari peta resmi Indonesia. Cukup untuk masukan model, jangan dipakai untuk menghitung luas gambut.",
    `Satu kotak sekitar ${f(meta.sisi * 111)} km, jadi peta ini tidak bisa dibaca sampai tingkat desa.`,
    `Cuacanya data yang sudah terjadi sampai ${tgl(utc(meta.akhir_cuaca))}, bukan prakiraan cuaca.`,
    "Hotspot 2026 dari SiPongi. Sejak 2 November dan pada beberapa hari sebelumnya, satelit S-NPP tidak merekam, jadi hari itu diisi NOAA-20 yang sensornya sama."
  ].map(x => `<li>${x}</li>`).join("");
}

/* ---------- istilah, dengan contoh dari hasil 2026 ---------- */
function isiIstilah() {
  const m = metrik.versi[metrik.pengaturan.utama].TCN, q = m.uji_2026, km = f(meta.sisi * 111);
  $("kamus").innerHTML = [
    ["hotspot", "Hotspot", "Titik di permukaan bumi yang terlihat lebih panas dari sekitarnya oleh satelit. Biasanya kebakaran, tapi bisa juga hal lain yang panas."],
    ["kotak", "Kotak", `Kalimantan dibagi menjadi ${f(meta.kotak)} kotak, masing-masing sekitar ${km} × ${km} km. Model menebak per kotak, bukan per titik.`],
    ["peluang", "Peluang api dan tingkat", `Seberapa yakin model akan ada minimal satu hotspot di kotak itu. Tahun 2026, dari 100 kotak yang diberi TCN peluang 40 sampai 60%, ${f(ringkas.terbukti.uji_2026.tcn[4] * 100)} benar terbakar. Di bawah 20% disebut rendah, 20 sampai 50% sedang, dan 50% ke atas tinggi. Batas tingkat ini masih usulan.`],
    ["ambang", "Ambang", `Batas peluang supaya sebuah kotak ditandai. Untuk TCN batasnya ${pct(meta.tahun["2026"].ambang.TCN, 0)}. Angkanya dipilih dari data validasi, bukan dari data uji.`],
    ["tebakan", "Tertebak, terlewat, alarm palsu", "Tertebak: ditandai dan benar ada hotspot. Terlewat: ada hotspot tapi tidak ditandai. Alarm palsu: ditandai tapi tidak ada hotspot."],
    ["precision", "Precision", `Dari semua kotak yang ditandai, berapa bagian yang benar. Tahun 2026, dari 100 kotak yang ditandai TCN, ${f(q.precision * 100)} benar ada hotspot.`],
    ["recall", "Recall", `Dari semua kotak yang terbakar, berapa bagian yang tertangkap. Tahun 2026, dari 100 kotak yang terbakar, TCN menangkap ${f(q.recall * 100)}.`],
    ["f1", "F1", `Satu angka yang menggabungkan precision dan recall, dari 0 sampai 1. Kalau salah satunya jelek, F1 ikut jelek. TCN mendapat ${f(q.f1, 2)} di tahun 2026.`],
    ["akurasi", "Akurasi", `Bagian tebakan yang benar, termasuk tebakan "tidak ada api". Karena kebanyakan kotak memang tidak terbakar, akurasi selalu terlihat tinggi dan kurang berguna di sini.`],
    ["patokan", "Patokan", "Tebakan sederhana tanpa AI, misalnya menganggap besok sama seperti hari ini. Model baru berguna kalau bisa mengalahkannya."],
    ["model", "TCN dan 1D CNN", `Dua jaringan saraf yang membaca ${metrik.pengaturan.jendela_hari} hari terakhir secara berurutan dan mencari polanya sendiri.`],
    ["rf", "Random Forest", "Ratusan pohon keputusan yang masing-masing memberi suara, lalu suaranya dirata-ratakan. Lebih sederhana dan cepat dilatih."],
    ["ndvi", "NDVI", "Ukuran kehijauan tanaman dari satelit. Mendekati 1 berarti lebat dan hijau, makin rendah berarti makin kering atau gundul."],
    ["gambut", "Gambut", "Tanah basah dari sisa tumbuhan yang menumpuk ribuan tahun. Kalau kering mudah terbakar, dan apinya bisa merambat di bawah permukaan."]
  ].map(([id, a, b]) => `<div id="i-${id}"><dt>${a}</dt><dd>${b}</dd></div>`).join("");
}

/* ---------- cara mengutip ---------- */
const kutipan = () => `Prediksi Kebakaran Kalimantan [halaman riset]. (${tahunnya(akhir())}). Data sampai ${tgl(utc(meta.akhir_hotspot))}. Diakses ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}, dari ${location.origin + location.pathname}`;
