/* 8. MULAI
   Dijalankan paling akhir: mengambil berkas awal, membuat peta, lalu menghubungkan semua tombol. */

const kemajuan = persen => { $("muatbar").style.width = persen + "%"; };
let sudahSiap = false;

async function mulai() {
  $("muat").hidden = false; $("ulang").hidden = true; $("muatbar").parentElement.hidden = false; $("muatteks").textContent = "Memuat peta"; kemajuan(10);
  // Kalau tidak ada pilihan di link, tahun yang akan tampil sudah pasti. Ambil bersamaan supaya lebih cepat
  if (!location.search && !/^#\d{4}/.test(location.hash)) for (const n of ["peluang_tcn_2026.json", "hotspot_2026.json"]) ambil(n).catch(() => {});
  let n = 0; const hitungMaju = p => p.then(v => { kemajuan(10 + ++n * 15); return v; });
  [meta, kotak, ringkas, provinsi] = await Promise.all(["meta.json", "kotak.json", "ringkas.json", "provinsi.json"].map(b => hitungMaju(ambil(b))));
  await bacaAlamat();
  await Promise.all([peluang(S.model, tahunnya(S.t)), hotspot(tahunnya(S.t))]); kemajuan(90);

  if (!sudahSiap) { siapkan(); sudahSiap = true; }
  if (S.wilayah?.bentuk) $("cari").value = S.wilayah.nama;
  bingkai(); garisKabupaten(petaA);
  await (S.banding ? aturBanding(S.banding) : gambar()); bingkai(); $("muat").hidden = true;
  for (const id of ["sisi", "kunci", "waktu"]) $(id).inert = false;                         // tombol baru bisa dipakai setelah petanya siap
  try { if (!localStorage.getItem("salam") && S.kotak === null && !S.banding) $("salam").hidden = false; } catch {}

  // Bagian bawah menyusul setelah peta tampil
  gelombang(); $("kutipan").textContent = kutipan(); isiBawah();
}
async function isiBawah() {
  try { metrik = await ambil("metrik.json"); isiHasil(); isiCaraKerja(); isiIstilah(); if (/^#i-/.test(location.hash)) $(location.hash.slice(1))?.scrollIntoView(); }
  catch (galat) { console.error(galat); $("hteks").innerHTML = 'Tabel hasil model belum bisa dimuat. <button class="tombol" id="ulanghasil">Coba lagi</button>'; $("ulanghasil").onclick = isiBawah; }
}
function gagal(galat) {
  console.error(galat);
  $("muatteks").textContent = location.protocol === "file:" ? "Halaman ini harus dibuka lewat server lokal, bukan dengan klik dua kali. Caranya ada di README." : "Data peta belum bisa dimuat. Cek koneksi internet kamu, lalu coba lagi.";
  $("judul").textContent = "Peta belum tampil"; $("muatbar").parentElement.hidden = true; $("ulang").hidden = false; $("muat").hidden = false;
}

/* ---------- menghubungkan tombol ---------- */
function siapkan() {
  petaA = buatPeta("kanvas");
  for (const n of Object.keys(meta.model)) $("model").insertAdjacentHTML("beforeend", `<button data-v="${n}">${n}</button>`);
  for (const p of provinsi.features) $("prov").add(new Option(p.properties.nama, p.properties.nama));
  for (const y of Object.keys(meta.tahun)) $("tahun").add(new Option(y, y));
  $("tanggal").min = iso(awal()); $("tanggal").max = iso(akhir());

  // Pilihan di panel
  $("model").onclick = async e => {
    const v = e.target.closest("button")?.dataset.v; if (!v || v === S.model) return;
    const lama = S.model; S.model = v;
    if (S.banding === v) S.banding = lama;                   // model yang sama tidak dibandingkan dengan dirinya
    await gambar(); if (metrik) { matriks(); bulanan(); }
  };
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

  // Waktu
  $("mundur").onclick = () => { hentikan(); ke(S.t - HARI); }; $("maju").onclick = () => { hentikan(); ke(S.t + HARI); };
  $("main").onclick = putarHenti;
  $("tanggal").onchange = e => { hentikan(); const t = utc(e.target.value); if (!isNaN(t)) ke(t); };
  $("tahun").onchange = e => { hentikan(); const t = new Date(S.t); ke(Date.UTC(+e.target.value, t.getUTCMonth(), t.getUTCDate())); };

  // Bagian bawah
  $("masa").onclick = e => { const v = e.target.closest("button")?.dataset.v; if (v && metrik) { S.uji = v; isiHasil(); } };
  $("salinkutipan").onclick = () => salinTeks(kutipan(), "Kutipan disalin");

  // Sambutan dan panduan
  const tutupSalam = () => { $("salam").hidden = true; try { localStorage.setItem("salam", "1"); } catch {} };
  const bukaPanduan = () => { tutupSalam(); $("panduan").showModal(); };
  $("salamya").onclick = $("bukapanduan").onclick = bukaPanduan; $("salamtidak").onclick = tutupSalam;
  $("tutuppanduan").onclick = () => $("panduan").close();
  $("panduan").onclick = e => { if (e.target === $("panduan")) $("panduan").close(); };      // klik di luar kotaknya

  // Keyboard
  $("kanvas").onkeydown = tombolPeta;
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || $("panduan").open) return;
    if ($("unduh").open) { $("unduh").open = false; $("unduh").firstElementChild.focus(); } else if (!$("rinci").hidden) { tutupRinci(); $("kanvas").focus({ preventScroll: true }); }
  });
  document.addEventListener("pointerdown", e => { if (!$("unduh").contains(e.target)) $("unduh").open = false; });
  let jam; addEventListener("resize", () => { clearTimeout(jam); jam = setTimeout(() => { garisWaktu(); bulanan(); }, 150); });
}

/* ---------- yang tidak perlu menunggu data ---------- */
$("menu").onclick = () => { const buka = $("nav").classList.toggle("buka"); $("menu").setAttribute("aria-expanded", buka); };
$("nav").addEventListener("click", () => { $("nav").classList.remove("buka"); $("menu").setAttribute("aria-expanded", false); });
const gelap = () => (document.documentElement.dataset.tema || (matchMedia("(prefers-color-scheme: dark)").matches ? "gelap" : "terang")) === "gelap";
const tulisTema = () => { $("tema").textContent = gelap() ? "Mode terang" : "Mode gelap"; };
$("tema").onclick = () => { const t = gelap() ? "terang" : "gelap"; document.documentElement.dataset.tema = t; try { localStorage.setItem("tema", t); } catch {} tulisTema(); };
$("ulang").onclick = () => mulai().catch(gagal);
tulisTema();
mulai().catch(gagal);
