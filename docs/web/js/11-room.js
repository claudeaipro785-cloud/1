/* 11. ROOM
   Pindah room, pencarian cepat (Ctrl K), dan alamat tiap room. */

const ROOM = { beranda: "Beranda", peta: "Peta", peringatan: "Peringatan", model: "Model", tentang: "Tentang" };
const ISI_TENTANG = ["tujuan", "cara", "data", "istilah", "kutip"];

// Yang harus digambar ulang saat room dibuka atau pilihannya berubah
function segarkan() {
  if (!kini) return;
  if (S.room === "beranda") isiBeranda();
  if (S.room === "peringatan") isiPeringatan().catch(() => kabari("Daftar kabupaten belum bisa dimuat.", "Coba lagi", segarkan));
  if (S.room === "model") grafikModel();
}

function bukaRoom(nama, { catat = true, fokus = true } = {}) {
  const pindah = S.room !== nama, bagian = $("r-" + nama);
  hentikan(); hentiMusim(true); if (pindah && nama !== "peringatan") diam();
  S.room = nama;
  for (const r of Object.keys(ROOM)) $("r-" + r).hidden = r !== nama;
  for (const a of $("menu").querySelectorAll("[data-r]")) a.dataset.r === nama ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  $("namaroom").textContent = ROOM[nama]; document.title = nama === "beranda" ? "Prediksi Kebakaran Kalimantan" : ROOM[nama] + " | Prediksi Kebakaran Kalimantan";
  if (pindah) { bagian.classList.remove("masuk"); void bagian.offsetWidth; bagian.classList.add("masuk"); scrollTo(0, 0); }
  if (catat && pindah) try { history.pushState(null, "", alamat()); } catch { location.hash = nama; }
  if (nama === "peta") bukaPeta(); else segarkan();
  if (nama === "peringatan") requestAnimationFrame(() => ombak(0));
  if (fokus && pindah) bagian.querySelector("h1")?.focus({ preventScroll: true });
}

// Peta Leaflet baru dibuat saat room-nya pertama kali dibuka, supaya Beranda cepat
async function bukaPeta() {
  if (!petaA) { petaA = buatPeta("kanvas"); $("kanvas").onkeydown = tombolPeta; }
  bingkai(); garisKabupaten(petaA); $("cari").value = S.wilayah?.bentuk ? S.wilayah.nama : ""; if (S.kotak === null) $("rinci").hidden = true;
  await (S.banding ? aturBanding(S.banding) : gambar()); bingkai();
  for (const id of ["sisi", "kunci", "waktu"]) $(id).inert = false;
}

/* ---------- membaca alamat ---------- */
// Alamat versi lama tetap dimengerti: #hasil, #2026-08-29_tcn, dan ?tgl=... tanpa nama room
function roomDariAlamat() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (ROOM[h]) return [h]; if (h === "hasil") return ["model"]; if (ISI_TENTANG.includes(h) || h.startsWith("i-")) return ["tentang", h];
  return [/^\d{4}-/.test(h) || /[?&](tgl|isi|kotak|wilayah|banding)=/.test(location.search) ? "peta" : "beranda"];
}
function keAlamat(h) {
  if (ROOM[h]) return bukaRoom(h);
  if (h === "isi") return $("isi").focus();
  if (S.room !== "tentang") bukaRoom("tentang", { fokus: false });
  const e = $(h); document.querySelectorAll(".tuju").forEach(q => q.classList.remove("tuju")); if (!e) return;
  if (h.startsWith("i-")) e.classList.add("tuju"); e.scrollIntoView({ behavior: TENANG.matches ? "auto" : "smooth", block: "start" });
}

/* ---------- pencarian cepat ---------- */
let hasilPalet = [], pilihPalet = 0;
async function bukaPalet() { if ($("palet").open) return; $("palet").showModal(); $("palet-isi").value = ""; await cariPalet(); }
async function cariPalet() {
  const q = $("palet-isi").value.trim().toLowerCase(), k = await kabupaten().catch(() => []), cocok = s => s.toLowerCase().includes(q) || (polosKan(q) && polosKan(s).includes(polosKan(q)));
  const semua = [
    ...Object.entries(ROOM).map(([r, n]) => [n, "Room", () => bukaRoom(r)]),
    ["Dengarkan peringatan", "Suara", bacakan], ["Bandingkan dua model", "Peta", () => { S.banding ||= Object.keys(meta.model).find(m => m !== S.model); bukaRoom("peta"); }],
    [gelap() ? "Mode terang" : "Mode gelap", "Tampilan", () => $("tema").click()], ["Panduan", "Bantuan", () => $("panduan").showModal()],
    ...k.map(a => [a.nama, a.provinsi, () => keLokasi(a.nama)]),
    ...[...$("kamus").children].map(e => [e.querySelector("dt").textContent, "Istilah", () => keAlamat(e.id)])
  ];
  hasilPalet = (q ? semua.filter(a => cocok(a[0])).sort((a, b) => b[0].toLowerCase().replace(/^(kabupaten|kota) /, "").startsWith(q) - a[0].toLowerCase().replace(/^(kabupaten|kota) /, "").startsWith(q)) : semua.slice(0, 9)).slice(0, 30); pilihPalet = 0; gambarPalet();
}
function gambarPalet() {
  $("palet-daftar").innerHTML = hasilPalet.map(([a, b], i) => `<li role="option" id="pl${i}" data-i="${i}" aria-selected="${i === pilihPalet}">${a}<small>${b}</small></li>`).join("") || `<li role="option" aria-disabled="true">Tidak ketemu. Cek ejaannya.</li>`;
  if (hasilPalet.length) { $("palet-isi").setAttribute("aria-activedescendant", "pl" + pilihPalet); $("pl" + pilihPalet).scrollIntoView({ block: "nearest" }); } else $("palet-isi").removeAttribute("aria-activedescendant");
}
function pasangPalet() {
  const jalankan = i => { const a = hasilPalet[i]; if (a) { $("palet").close(); a[2](); } };
  $("palet-isi").oninput = cariPalet;
  $("palet-isi").onkeydown = e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = hasilPalet.length; if (n) { pilihPalet = (pilihPalet + (e.key === "ArrowDown" ? 1 : -1) + n) % n; gambarPalet(); } }
    if (e.key === "Enter") { e.preventDefault(); jalankan(pilihPalet); }
  };
  $("palet-daftar").onclick = e => { const li = e.target.closest("li[data-i]"); if (li) jalankan(+li.dataset.i); };
  $("bukacari").onclick = bukaPalet;
}
