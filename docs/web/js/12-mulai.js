/* 12. MULAI
   Dijalankan paling akhir: mengambil berkas awal, membuka room yang diminta, lalu menghubungkan semua tombol. */

const kemajuan = persen => { $("muatbar").style.width = persen + "%"; };
let sudahSiap = false;

async function mulai() {
  $("muat").hidden = false; $("ulang").hidden = true; $("muatbar").parentElement.hidden = false; $("muatteks").textContent = "Memuat data"; kemajuan(10);
  // Kalau tidak ada pilihan di link, tahun yang akan tampil sudah pasti. Ambil bersamaan supaya lebih cepat
  if (!location.search && !/^#\d{4}/.test(location.hash)) for (const n of ["peluang_tcn_2026.json", "hotspot_2026.json"]) ambil(n).catch(() => {});
  let n = 0; const hitungMaju = p => p.then(v => { kemajuan(10 + ++n * 15); return v; });
  [meta, kotak, ringkas, provinsi] = await Promise.all(["meta.json", "kotak.json", "ringkas.json", "provinsi.json"].map(b => hitungMaju(ambil(b))));
  const [room, bagian] = roomDariAlamat();
  await bacaAlamat();
  await Promise.all([peluang(S.model, tahunnya(S.t)), hotspot(tahunnya(S.t))]); kemajuan(90);

  if (!sudahSiap) { siapkan(); sudahSiap = true; }
  S.room = room; $("muat").hidden = true;                    // kanvas butuh ukuran, jadi penutupnya dibuka dulu
  if (room !== "peta") await gambar();
  bukaRoom(room, { catat: false, fokus: false });
  $("r-" + room).classList.add("masuk"); $("kutipan").textContent = kutipan();
  await isiSisanya(); if (bagian) keAlamat(bagian);
}
async function isiSisanya() {
  try { metrik = await ambil("metrik.json"); isiHasil(); isiCaraKerja(); isiIstilah(); if (S.room === "beranda") f1Ringkas(); }
  catch (galat) { console.error(galat); $("hteks").innerHTML = 'Tabel hasil model belum bisa dimuat. <button class="tombol" id="ulanghasil">Coba lagi</button>'; $("ulanghasil").onclick = isiSisanya; }
}
function gagal(galat) {
  console.error(galat);
  $("muatteks").textContent = location.protocol === "file:" ? "Halaman ini harus dibuka lewat server lokal, bukan dengan klik dua kali. Caranya ada di README." : "Data belum bisa dimuat. Cek koneksi internet kamu, lalu coba lagi.";
  $("muatbar").parentElement.hidden = true; $("ulang").hidden = false; $("muat").hidden = false;
}

/* ---------- menghubungkan tombol ---------- */
function siapkan() {
  for (const n of Object.keys(meta.model)) { for (const g of ["model", "model2"]) $(g).insertAdjacentHTML("beforeend", `<button data-v="${n}">${n}</button>`); $("w-model").add(new Option(n, n)); }
  for (const p of provinsi.features) $("prov").add(new Option(p.properties.nama, p.properties.nama));
  for (const y of Object.keys(meta.tahun)) { $("tahun").add(new Option(y, y)); $("b-tahun").insertAdjacentHTML("beforeend", `<button data-v="${y}">${y}</button>`); }
  for (const id of ["tanggal", "w-tanggal"]) { $(id).min = iso(awal()); $(id).max = iso(akhir()); }
  $("sampai").textContent = "Data sampai " + tgl(utc(meta.akhir_hotspot));

  // Menu dan link antarroom
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); keAlamat(a.getAttribute("href").slice(1));
  });
  addEventListener("popstate", () => { const [r, b] = roomDariAlamat(); if (r !== S.room) bukaRoom(r, { catat: false }); if (b) keAlamat(b); });

  // Memilih model, dari room mana pun
  const gantiModel = v => { if (!v || v === S.model) return; if (S.banding === v) S.banding = S.model; S.model = v; return gambar(); };
  for (const g of ["model", "model2"]) $(g).onclick = e => gantiModel(e.target.closest("button")?.dataset.v);
  $("w-model").onchange = e => gantiModel(e.target.value);

  // Room Peta
  $("lapis").onclick = e => { const v = e.target.closest("button")?.dataset.v; if (v) { S.lapis = v; gambar(); } };
  $("titik").onchange = e => { S.titik = e.target.checked; gambar(); };
  $("beda").onchange = e => { S.beda = e.target.checked; gambar(); };
  $("latar").onchange = () => { for (const P of [petaA, petaB]) if (P) pasangLatar(P); gambar(); };
  $("prov").onchange = e => pilihWilayah(e.target.value && "p:" + e.target.value);
  $("keprov").onclick = () => pilihWilayah("p:" + S.wilayah.provinsi);
  $("semua").onclick = () => pilihWilayah("");
  pasangPencarian();
  $("bandingkan").onclick = () => aturBanding(S.banding ? "" : Object.keys(meta.model).find(m => m !== S.model));
  $("salin").onclick = () => salinTeks(new URL(alamat(), location.href).href, "Link disalin. Tanggal, model, dan pilihan lain ikut tersimpan.");
  $("unduh").onclick = e => { const j = e.target.closest("button")?.dataset.j; if (j) { $("unduh").open = false; unduh(j); } };
  $("mundur").onclick = () => { hentikan(); ke(S.t - HARI); }; $("maju").onclick = () => { hentikan(); ke(S.t + HARI); };
  $("main").onclick = putarHenti;
  $("tahun").onchange = e => { hentikan(); const t = new Date(S.t); ke(Date.UTC(+e.target.value, t.getUTCMonth(), t.getUTCDate())); };

  // Tanggal di room Peta dan Peringatan
  for (const id of ["tanggal", "w-tanggal"]) $(id).onchange = e => { hentikan(); const t = utc(e.target.value); if (!isNaN(t)) ke(t); };
  $("w-mundur").onclick = () => ke(S.t - HARI); $("w-maju").onclick = () => ke(S.t + HARI);

  // Beranda dan suara
  pasangPulau();
  $("b-tahun").onclick = e => { const v = e.target.closest("button")?.dataset.v; if (v) gelombangMusim(v); };
  for (const b of document.querySelectorAll(".suara")) b.onclick = bacakan;
  $("lompatsuara").onclick = bacakan;
  window.speechSynthesis?.getVoices();                       // memancing browser memuat daftar suaranya lebih awal
  addEventListener("pagehide", diam);

  // Room Model dan Tentang
  $("masa").onclick = e => { const v = e.target.closest("button")?.dataset.v; if (v && metrik) { S.uji = v; isiHasil(); } };
  $("salinkutipan").onclick = () => salinTeks(kutipan(), "Kutipan disalin");

  // Panduan dan pencarian
  $("bukapanduan").onclick = () => $("panduan").showModal(); $("tutuppanduan").onclick = () => $("panduan").close();
  for (const id of ["panduan", "palet"]) $(id).addEventListener("click", e => { if (e.target === $(id)) $(id).close(); });   // klik di luar kotaknya
  pasangPalet();

  // Keyboard
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); return bukaPalet(); }
    if (e.key !== "Escape" || $("panduan").open || $("palet").open) return;
    if ($("unduh").open) { $("unduh").open = false; $("unduh").firstElementChild.focus(); } else if (S.room === "peta" && !$("rinci").hidden) { tutupRinci(); $("kanvas").focus({ preventScroll: true }); }
  });
  document.addEventListener("pointerdown", e => { if (!$("unduh").contains(e.target)) $("unduh").open = false; });
  let jam; addEventListener("resize", () => { clearTimeout(jam); jam = setTimeout(() => {
    if (S.room === "peta") garisWaktu(); if (S.room === "beranda") { gambarPulau(); gelombangMusim(tahunMusim); } if (S.room === "model") grafikModel(); if (S.room === "peringatan") ombak(0);
  }, 150); });
}

/* ---------- yang tidak perlu menunggu data ---------- */
const gelap = () => (document.documentElement.dataset.tema || (matchMedia("(prefers-color-scheme: dark)").matches ? "gelap" : "terang")) === "gelap";
const tulisTema = () => { $("tema").setAttribute("aria-label", gelap() ? "Ganti ke mode terang" : "Ganti ke mode gelap"); $("tema").querySelector("use").setAttribute("href", gelap() ? "#g-terang" : "#g-tema"); };
$("tema").onclick = () => { const t = gelap() ? "terang" : "gelap"; document.documentElement.dataset.tema = t; try { localStorage.setItem("tema", t); } catch {} tulisTema(); if (kini) gambarPulau(); };
$("ulang").onclick = () => mulai().catch(gagal);
tulisTema();
mulai().catch(gagal);
