/* 3. PANEL
   gambar() adalah fungsi utama halaman. Di bawahnya: ringkasan angka, tombol model dan isi peta, legenda, filter provinsi, dan pencarian kabupaten. */

let antre = 0, kini = null;                                  // kini = tebakan dan kenyataan untuk hari yang sedang dilihat

// Fungsi utama: ambil data untuk tanggal dan model yang dipilih, lalu perbarui semuanya
async function gambar() {
  const nomor = ++antre, y = tahunnya(S.t);
  let berkas;
  try {
    berkas = await Promise.all([peluang(S.model, y), hotspot(y), S.lapis === "ndvi" ? ndvi(y) : null, S.banding ? peluang(S.banding, y) : null]);
  } catch (galat) {
    console.error(galat);
    if (nomor === antre) { hentikan(); kabari("Data tahun " + y + " belum bisa dimuat. Cek koneksi internet kamu.", "Coba lagi", gambar); }
    return;
  }
  if (nomor !== antre) return;                               // sudah ada permintaan yang lebih baru
  const [p, h, g, pb] = berkas, N = meta.kotak, o = urut(S.t) * N, ada = terekam(S.t), H = h.subarray(o, o + N);
  const V = g && g.nilai.subarray(Math.floor(urut(S.t) / meta.langkah_ndvi) * N);
  const A = { P: p.subarray(o, o + N), H, V, ada, y, model: S.model }, B = pb && { ...A, P: pb.subarray(o, o + N), model: S.banding };
  kini = A;
  if (petaA) warnai(petaA, A, B); if (B && petaB) warnai(petaB, B, A);

  for (const g of ["model", "model2"]) for (const b of $(g).children) b.setAttribute("aria-pressed", b.dataset.v === S.model);
  for (const b of $("lapis").children) {
    b.setAttribute("aria-pressed", b.dataset.v === S.lapis);
    if (b.dataset.v === S.lapis) $("lapis").scrollLeft = b.offsetLeft - $("lapis").offsetLeft - 60;   // di HP deretannya bisa digeser
  }
  $("tanggal").value = iso(S.t); $("tahun").value = y; $("titik").checked = S.titik; $("beda").checked = S.beda;
  $("prov").value = S.wilayah?.provinsi || ""; $("kembali").hidden = !S.wilayah; $("keprov").hidden = !S.wilayah?.bentuk; $("keprov").textContent = S.wilayah?.provinsi || "";
  angka(A); setahun(p, h, y); legenda(ada); if (B) kepala(A, B);
  if (S.room === "peta") { garisWaktu(); if (S.kotak !== null) rinci(S.kotak, false); }
  segarkan();                                                // perbarui isi room yang sedang dibuka
  if (!S.putar) simpanAlamat();
}

/* ---------- ringkasan ---------- */
function angka(d) {
  const c = hitung(d.P, d.H, d.model, d.y), tanda = c.tp + c.fp, api = c.tp + c.fn, N = jumlahKotak();
  $("judul").textContent = tgl(S.t);
  $("wilayah").textContent = `${namaWilayah()}${S.wilayah?.bentuk ? ", " + S.wilayah.provinsi : ""} · ${f(N)} kotak`;
  const ubin = (n, teks, warna) => `<div style="--w:${warna}"><dt>${teks}</dt><dd>${n}</dd></div>`;
  $("angka").innerHTML = ubin(f(tanda), "Ditandai", "var(--emas)") + (d.ada
    ? ubin(f(c.tp), "Tertebak", COCOK.tp[0]) + ubin(f(c.fn), "Terlewat", COCOK.fn[0]) + ubin(f(c.fp), "Alarm palsu", COCOK.fp[0])
    : ubin("–", "Tertebak", COCOK.tp[0]) + ubin("–", "Terlewat", COCOK.fn[0]) + ubin("–", "Alarm palsu", COCOK.fp[0]));
  $("ringkas").textContent = d.ada
    ? `${d.model} menandai ${f(tanda)} kotak, hotspot muncul di ${f(api)}.`
    : `${d.model} menandai ${f(tanda)} kotak. ` + (S.t > utc(meta.akhir_hotspot) ? `Data hotspot baru sampai ${tgl(utc(meta.akhir_hotspot))}, jadi belum bisa dicocokkan.` : "Satelit tidak merekam pada hari ini.");
  if (S.wilayah?.dekat) $("ringkas").textContent += " Kota ini lebih kecil dari satu kotak, jadi yang dipakai kotak terdekat.";
}
// Seberapa tepat model di wilayah ini sepanjang tahun yang sedang dilihat
function setahun(p, h, y) {
  const kunci = ["s", S.model, y, S.wilayah?.kunci].join(" ");
  const c = simpanan[kunci] ||= (() => {
    const r = { tp: 0, fp: 0, fn: 0 }, N = meta.kotak, isi = S.wilayah ? [...S.wilayah.isi] : null;
    for (let d = 0; d < meta.tahun[y].hari; d++) {
      if (meta.tahun[y].terekam[d] !== "1") continue;
      const satu = i => { const g = golong(p[d * N + i], h[d * N + i], S.model, y); if (g) r[g]++; };
      if (isi) isi.forEach(satu); else for (let i = 0; i < N; i++) satu(i);
    }
    return r;
  })();
  const kapan = y === "2023" ? "Juli sampai Desember 2023" : y === tahunnya(akhir()) ? `1 Januari sampai ${tgl(utc(meta.akhir_hotspot), { day: "numeric", month: "long" })} ${y}` : "Sepanjang " + y;
  const benar = c.tp + c.fp, api = c.tp + c.fn;
  $("setahun").textContent = !api ? `${kapan}: tidak ada hotspot di wilayah ini.`
    : `${kapan}: ${benar ? `dari 100 kotak yang ditandai, ${f(c.tp / benar * 100)} benar` : "model tidak menandai satu kotak pun"}. Dari 100 kotak yang terbakar, ${f(c.tp / api * 100)} tertangkap.`;
}

/* ---------- legenda ---------- */
const TANGGA_TINGKAT = [["#fedf86", 0, "Rendah"], ["#ee7420", .2, "Sedang 20%+"], ["#7d1207", .5, "Tinggi 50%+"]];
const gambarTangga = R => `<div class="ramp">${R.map(([w, , n]) => `<span><i style="background:${w}"></i>${n}</span>`).join("")}</div>`;
const JUDUL_KUNCI = { tingkat: "Tingkat kerawanan besok", peluang: "Peluang ada hotspot di kotak itu", cocok: "Tebakan model dan kenyataan", gambut: "Bagian kotak yang berupa gambut", ndvi: "NDVI 16 hari terakhir, makin tinggi makin hijau" };
function legenda(ada) {
  $("kuncijudul").textContent = JUDUL_KUNCI[S.lapis];
  $("legenda").innerHTML = S.lapis === "tingkat" ? gambarTangga(TANGGA_TINGKAT) : S.lapis === "peluang" ? gambarTangga(TANGGA_API) : S.lapis === "gambut" ? gambarTangga(GAMBUT) : S.lapis === "ndvi" ? gambarTangga(HIJAU)
    : `<div class="kat">${(ada ? ["tp", "fn", "fp"] : ["fp"]).map(k => `<span><i style="background:${COCOK[k][0]}"></i>${ada ? COCOK[k][1].split(S.banding ? ":" : "|")[0] : "Ditandai model, belum ada pembanding"}</span>`).join("")}</div>`;
  $("l-titik").hidden = S.lapis === "cocok" || !ada;
}

/* ---------- judul dua peta saat membandingkan ---------- */
function kepala(A, B) {
  const isi = d => { const c = hitung(d.P, d.H, d.model, d.y); return `<span>${f(c.tp + c.fp)} ditandai${d.ada ? `, ${f(c.tp)} tertebak, ${f(c.fn)} terlewat, ${f(c.fp)} alarm palsu` : ""}</span>`; };
  const nama = Object.keys(meta.model);
  let sama = 0; for (let i = 0; i < meta.kotak; i++) if (diWilayah(i)) sama += ditandai(A.P[i], A.model, A.y) === ditandai(B.P[i], B.model, B.y);
  $("kepalaA").style.setProperty("--w", "var(--modelA)"); $("kepalaB").style.setProperty("--w", "var(--modelB)");
  $("kepalaA").innerHTML = `<b>${A.model}</b>${isi(A)}`;
  const fokus = $("kepalaB").contains(document.activeElement);
  $("kepalaB").innerHTML = `<select id="pembanding" aria-label="Model pembanding">${nama.filter(n => n !== A.model).map(n => `<option${n === B.model ? " selected" : ""}>${n}</option>`).join("")}</select><button id="tutupbanding">Tutup</button>${isi(B)}`;
  $("tutupbanding").onclick = async () => { await aturBanding(""); $("bandingkan").focus({ preventScroll: true }); };
  $("pembanding").onchange = e => { S.banding = e.target.value; gambar(); }; if (fokus) $("pembanding").focus();
  $("ringkas").textContent = `${A.model} dan ${B.model} sepakat di ${f(sama)} dari ${f(jumlahKotak())} kotak, dan berbeda di ${f(jumlahKotak() - sama)} kotak.`;
}

/* ---------- memilih wilayah ---------- */
async function pilihWilayah(kunci, geser = true) {
  try { S.wilayah = await buatWilayah(kunci); } catch (galat) { console.error(galat); return kabari("Batas kabupaten belum bisa dimuat.", "Coba lagi", () => pilihWilayah(kunci)); }
  if (S.kotak !== null && !diWilayah(S.kotak)) tutupRinci();
  $("cari").value = S.wilayah?.bentuk ? S.wilayah.nama : "";
  if (S.room === "peta") for (const P of [petaA, S.banding && petaB]) if (P) { garisKabupaten(P); if (geser) bingkai(P); }
  await gambar(); if (geser && kunci) lihatPeta();
}

/* ---------- mencari kabupaten atau kota ---------- */
const polosKan = s => s.toLowerCase().replace(/^(kabupaten|kota) /, "").replace(/[^a-z]/g, "");   // "Palangka Raya" = "palangkaraya"
let hasilCari = [], sorot = -1;
async function cariKabupaten() {
  const q = polosKan($("cari").value);
  let semua; try { semua = await kabupaten(); } catch { return kabari("Daftar kabupaten belum bisa dimuat.", "Coba lagi", cariKabupaten); }
  const cocok = q ? semua.filter(k => polosKan(k.nama).includes(q)) : semua;
  cocok.sort((a, b) => polosKan(b.nama).startsWith(q) - polosKan(a.nama).startsWith(q));
  hasilCari = cocok; sorot = q && cocok.length ? 0 : -1; gambarDaftar(true);
}
function gambarDaftar(buka) {
  const d = $("daftar"); d.hidden = !buka; $("cari").setAttribute("aria-expanded", buka);
  if (!buka) return $("cari").removeAttribute("aria-activedescendant");
  d.innerHTML = hasilCari.length ? hasilCari.map((k, i) => `<li role="option" id="kab${i}" data-i="${i}" aria-selected="${i === sorot}">${k.nama}<small>${k.provinsi}</small></li>`).join("") : `<li class="kosong" role="option" aria-disabled="true">Tidak ketemu. Cek ejaannya.</li>`;
  if (sorot >= 0) { $("cari").setAttribute("aria-activedescendant", "kab" + sorot); $("kab" + sorot).scrollIntoView({ block: "nearest" }); }
}
function pasangPencarian() {
  const c = $("cari"), pilih = i => { const k = hasilCari[i]; if (k) { gambarDaftar(false); pilihWilayah("k:" + k.nama); } };
  c.onfocus = () => { c.select(); cariKabupaten(); }; c.oninput = cariKabupaten;
  c.onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = hasilCari.length; if (n) { sorot = (sorot + (e.key === "ArrowDown" ? 1 : -1) + n) % n; gambarDaftar(true); } }
    else if (e.key === "Enter") { e.preventDefault(); pilih(Math.max(0, sorot)); }
    else if (e.key === "Escape") gambarDaftar(false);
  };
  c.onblur = () => setTimeout(() => gambarDaftar(false), 150);
  $("daftar").onpointerdown = e => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); pilih(+li.dataset.i); c.blur(); } };
}

/* ---------- kabar singkat di bawah layar ---------- */
let jamKabar;
function kabari(teks, tombol, aksi) {
  const d = document.createElement("div"), s = document.createElement("span"); s.textContent = teks; d.append(s);
  if (tombol) { const b = document.createElement("button"); b.textContent = tombol; b.onclick = () => { $("kabar").replaceChildren(); aksi(); }; d.append(b); }
  $("kabar").replaceChildren(d); clearTimeout(jamKabar);
  jamKabar = setTimeout(() => $("kabar").replaceChildren(), tombol ? 12000 : 3500);
}
