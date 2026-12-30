/* 6. UNDUH DAN BAGIKAN
   CSV, GeoJSON, gambar PNG, dan link yang menyimpan semua pilihan. */

/* ---------- link ---------- */
function alamat() {
  // Di Beranda dengan pilihan bawaan, alamatnya dibiarkan bersih
  if (S.room === "beranda" && S.t === utc(ringkas.teramai) && S.model === Object.keys(meta.model)[0]) return location.pathname;
  const q = new URLSearchParams({ tgl: iso(S.t), model: meta.model[S.model], isi: S.lapis });
  if (S.wilayah) q.set("wilayah", S.wilayah.kunci);
  if (S.kotak !== null) q.set("kotak", S.kotak);
  if (S.banding) q.set("banding", meta.model[S.banding]);
  return location.pathname + "?" + q + "#" + S.room;
}
function simpanAlamat() { try { history.replaceState(null, "", alamat()); } catch {} }

async function bacaAlamat() {
  const q = new URLSearchParams(location.search), lama = /^#(\d{4}-\d\d-\d\d)_(\w+)/.exec(location.hash);   // bentuk link versi pertama
  const model = kode => Object.keys(meta.model).find(m => meta.model[m] === kode);
  const t = q.get("tgl") || lama?.[1];
  S.model = model(q.get("model") || lama?.[2]) || Object.keys(meta.model)[0];
  S.t = /^\d{4}-\d\d-\d\d$/.test(t) && !isNaN(utc(t)) ? batasi(utc(t)) : utc(ringkas.teramai);
  if (["tingkat", "peluang", "cocok", "gambut", "ndvi"].includes(q.get("isi"))) S.lapis = q.get("isi");
  const k = q.get("kotak"); if (/^\d+$/.test(k) && +k < meta.kotak) S.kotak = +k;
  const b = model(q.get("banding")); if (b && b !== S.model) S.banding = b;
  if (/^[pk]:/.test(q.get("wilayah"))) S.wilayah = await buatWilayah(q.get("wilayah")).catch(() => null);
}

async function salinTeks(teks, pesan) {
  try { await navigator.clipboard.writeText(teks); }
  catch { // cara lama, untuk browser yang tidak mengizinkan
    const a = document.createElement("textarea"); a.value = teks; a.style.position = "fixed"; a.style.opacity = 0; document.body.append(a); a.select();
    const ok = document.execCommand("copy"); a.remove(); if (!ok) return kabari("Tidak bisa menyalin otomatis. Salin dari kolom alamat browser.");
  }
  kabari(pesan);
}

/* ---------- berkas ---------- */
function simpanBerkas(blob, jenis) {
  const a = document.createElement("a"), w = S.wilayah ? "_" + S.wilayah.nama.toLowerCase().replace(/ /g, "-") : "";
  a.href = URL.createObjectURL(blob); a.download = `prediksi_${meta.model[S.model]}${S.banding && jenis === "png" ? "-" + meta.model[S.banding] : ""}_${iso(S.t)}${w}.${jenis}`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}
function unduhData(jenis) {
  const d = petaA.data, s = meta.sisi / 2, r = [];
  for (let i = 0; i < meta.kotak; i++) if (diWilayah(i)) r.push({
    tanggal: iso(S.t), model: S.model, lat: kotak.lat[i], lon: kotak.lon[i], provinsi: kotak.provinsi[i], peluang: +(d.P[i] / 200).toFixed(3),
    tingkat: TINGKAT[tingkat(d.P[i])][0].toLowerCase(), ditandai: ditandai(d.P[i], d.model, d.y) ? 1 : 0, hotspot: d.ada ? d.H[i] : null, gambut_persen: kotak.lahan.gambut[i], pohon_persen: kotak.lahan.pohon[i]
  });
  if (jenis === "csv") return simpanBerkas(new Blob([Object.keys(r[0]).join(",") + "\n" + r.map(q => Object.values(q).map(v => v ?? "").join(",")).join("\n")], { type: "text/csv" }), jenis);
  const bentuk = r.map(q => ({ type: "Feature", properties: q, geometry: { type: "Polygon", coordinates: [[[q.lon - s, q.lat - s], [q.lon + s, q.lat - s], [q.lon + s, q.lat + s], [q.lon - s, q.lat + s], [q.lon - s, q.lat - s]]] } }));
  simpanBerkas(new Blob([JSON.stringify({ type: "FeatureCollection", features: bentuk })], { type: "application/geo+json" }), jenis);
}

/* ---------- gambar PNG ---------- */
// Menggambar satu peta di kotak x, y, w, h. Dipakai untuk PNG dan gambar pratinjau link.
function lukisPeta(g, d, x, y, w, h, { nama = true, titik = S.titik, garis = "#4c423d", darat = "#f8f6ee" } = {}) {
  const [[la0, lo0], [la1, lo1]] = S.wilayah ? S.wilayah.batas : SELURUHNYA, k = Math.min(w / (lo1 - lo0), h / (la1 - la0)) * .97;
  const X = lo => x + w / 2 + (lo - (lo0 + lo1) / 2) * k, Y = la => y + h / 2 - (la - (la0 + la1) / 2) * k, s = meta.sisi * k;
  const jejak = bentuk => { g.beginPath(); for (const pol of bentuk.type === "Polygon" ? [bentuk.coordinates] : bentuk.coordinates) for (const cin of pol) { cin.forEach(([lo, la], i) => i ? g.lineTo(X(lo), Y(la)) : g.moveTo(X(lo), Y(la))); g.closePath(); } };
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = darat; for (const p of provinsi.features) { jejak(p.geometry); g.fill(); }
  for (let i = 0; i < meta.kotak; i++) { const c = warnaKotak(i, d); if (!c) continue; const dalam = diWilayah(i), lebih = dalam ? .6 : 0; g.globalAlpha = dalam ? 1 : .15; g.fillStyle = c; g.fillRect(X(kotak.lon[i]) - s / 2, Y(kotak.lat[i]) - s / 2, s + lebih, s + lebih); }
  g.globalAlpha = 1; g.strokeStyle = garis; g.lineWidth = 2.4; g.lineJoin = "round"; for (const p of provinsi.features) { jejak(p.geometry); g.stroke(); }
  if (S.wilayah?.bentuk) { g.strokeStyle = "#141110"; g.lineWidth = 6; jejak(S.wilayah.bentuk); g.stroke(); }
  if (d.ada && titik && S.lapis !== "cocok") for (let i = 0; i < meta.kotak; i++) if (d.H[i] && diWilayah(i)) { g.beginPath(); g.arc(X(kotak.lon[i]), Y(kotak.lat[i]), s * .17, 0, 7); g.fillStyle = "#141110"; g.fill(); g.lineWidth = s * .06; g.strokeStyle = "#fff"; g.stroke(); }
  if (nama && !S.wilayah) for (const [n, singkat, [la, lo], [ua, uo], sisi] of NAMA_PROVINSI) {
    const teks = w < 1500 ? singkat : n; g.strokeStyle = garis; g.lineWidth = 2; g.beginPath(); g.moveTo(X(lo), Y(la)); g.lineTo(X(uo), Y(ua)); g.stroke();
    g.font = '600 30px "Plus Jakarta Sans", sans-serif'; const lt = g.measureText(teks).width + 28, kiri = X(lo) - lt * { kiri: 0, tengah: .5, kanan: 1 }[sisi];
    g.fillStyle = "#fff"; g.beginPath(); g.roundRect(kiri, Y(la) - 25, lt, 50, 8); g.fill(); g.fillStyle = "#141110"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(teks, kiri + 14, Y(la) + 2);
  }
  g.restore();
}
function tulisBungkus(g, teks, x, y, lebar, tinggi) { // memecah teks panjang jadi beberapa baris
  let baris = ""; for (const kata of teks.split(" ")) { if (baris && g.measureText(baris + " " + kata).width > lebar) { g.fillText(baris, x, y); y += tinggi; baris = kata; } else baris = baris ? baris + " " + kata : kata; }
  g.fillText(baris, x, y); return y + tinggi;
}
function sumberGambar(y) {
  const lapis = { gambut: " Gambut: Global Forest Watch (Miettinen dkk. 2016, Gumbricht dkk. 2017).", ndvi: " NDVI: NOAA Climate Data Record." }[S.lapis] || "";
  return `Hotspot: ${y >= tahunnya(akhir()) ? "SIPONGI KEMENHUT" : "NASA FIRMS"} (VIIRS). Cuaca: ERA5-Land dan ERA5, Copernicus.${lapis} Batas provinsi: OpenStreetMap lewat geoBoundaries.${S.wilayah?.bentuk ? " Batas kabupaten: BPS 2020 lewat geoBoundaries." : ""}`;
}
async function buatPng() {
  await document.fonts.load('800 60px "Plus Jakarta Sans"').catch(() => {}); await document.fonts.load('600 30px "Plus Jakarta Sans"').catch(() => {});
  const W = 2400, H = 1700, c = document.createElement("canvas"), g = c.getContext("2d"), T = 90; c.width = W; c.height = H;
  const huruf = (tebal, px) => g.font = `${tebal} ${px}px "Plus Jakarta Sans", "Segoe UI", sans-serif`;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#141110"; g.fillRect(0, 0, W, 16); g.fillStyle = "#9f8540"; g.fillRect(0, 16, W, 5);
  g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillStyle = "#141110";
  huruf(800, 68); g.fillText("Prediksi Kebakaran Kalimantan", T, 122);
  huruf(600, 38); g.fillText([tgl(S.t), S.banding ? `${S.model} dan ${S.banding}` : S.model, namaWilayah(), { tingkat: "Tiga tingkat", peluang: "Peluang api", cocok: "Tebakan dan kenyataan", gambut: "Lahan gambut", ndvi: "NDVI" }[S.lapis]].join("  ·  "), T, 184);

  const dua = [petaA.data, S.banding && petaB?.data].filter(Boolean), lebar = (W - 2 * T - (dua.length - 1) * 40) / dua.length, atas = 286, tinggi = 1050;
  dua.forEach((d, j) => {
    const x = T + j * (lebar + 40), n = hitung(d.P, d.H, d.model, d.y);
    g.fillStyle = "#e6ebec"; g.fillRect(x, atas, lebar, tinggi); lukisPeta(g, d, x, atas, lebar, tinggi);
    g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = "#5c5450"; huruf(400, 32);
    g.fillText(`${d.model}: ${f(n.tp + n.fp)} dari ${f(jumlahKotak())} kotak ditandai${d.ada ? `, ${f(n.tp)} tertebak, ${f(n.fn)} terlewat, ${f(n.fp)} alarm palsu` : ""}.`, x, atas - 24, lebar);
  });

  // Legenda
  let y = atas + tinggi + 58; g.fillStyle = "#141110"; huruf(600, 32); g.fillText(JUDUL_KUNCI[S.lapis], T, y); y += 24; huruf(400, 30);
  if (S.lapis === "cocok") (petaA.data.ada ? ["tp", "fn", "fp"] : ["fp"]).forEach((k, i) => { g.fillStyle = COCOK[k][0]; g.fillRect(T + i * 740, y, 40, 40); g.fillStyle = "#141110"; g.fillText(petaA.data.ada ? COCOK[k][1] : "Ditandai model, belum ada pembanding", T + 54 + i * 740, y + 31, 670); });
  else {
    const R = { tingkat: TANGGA_TINGKAT, peluang: TANGGA_API, gambut: GAMBUT, ndvi: HIJAU }[S.lapis]; const lb = R.length === 3 ? 260 : 170; R.forEach(([w, , n], i) => { g.fillStyle = w; g.fillRect(T + i * lb, y, lb, 36); g.strokeStyle = "#0000002a"; g.lineWidth = 1; g.strokeRect(T + i * lb, y, lb, 36); g.fillStyle = "#141110"; g.fillText(n, T + i * lb, y + 74); });
    if (petaA.data.ada && S.titik) { const x = T + R.length * lb + 70; g.beginPath(); g.arc(x, y + 18, 13, 0, 7); g.fillStyle = "#141110"; g.fill(); g.fillText("Kotak yang benar ada hotspot", x + 32, y + 29); }
  }
  y += 128; g.fillStyle = "#8e0b02"; huruf(600, 30); g.fillText("Halaman riset, bukan peringatan resmi.", T, y);
  g.fillStyle = "#5c5450"; huruf(400, 27); tulisBungkus(g, sumberGambar(petaA.data.y), T, y + 42, W - 2 * T, 36);
  return new Promise(ok => c.toBlob(ok, "image/png"));
}
async function unduh(jenis) {
  if (jenis !== "png") return unduhData(jenis);
  kabari("Menyiapkan gambar"); const b = await buatPng(); simpanBerkas(b, "png");
  kabari($("latar").value === "polos" ? "Gambar PNG tersimpan" : "Gambar PNG tersimpan dengan latar polos");
}
