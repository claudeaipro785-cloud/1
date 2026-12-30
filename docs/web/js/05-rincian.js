/* 5. RINCIAN
   Yang muncul saat satu kotak dipilih: peluang tiap model, keadaan lahan, dan cuaca 30 hari sebelumnya. */

async function rinci(i, baru = true) {
  S.kotak = i;
  const y = tahunnya(S.t), N = meta.kotak, u = urut(S.t), o = u * N + i, nama = Object.keys(meta.model);
  const tahunLalu = meta.tahun[String(+y - 1)];
  for (const P of [petaA, S.banding && petaB]) if (P) tandaiKotak(P);
  const baruBuka = $("rinci").hidden;
  if (baru) { $("rinci").hidden = false; $("rinci").innerHTML = `<p>Memuat rincian kotak</p>`; }
  let ps, h, c, g, kab, h0;
  try {
    [ps, h, c, g, kab, h0] = await Promise.all([Promise.all(nama.map(m => peluang(m, y))), hotspot(y), cuaca(y, i), ndvi(y), kabupaten().catch(() => []), tahunLalu && u < 30 ? hotspot(String(+y - 1)) : null]);
  } catch (galat) {
    console.error(galat); if (S.kotak === i) { tutupRinci(); kabari("Rincian kotak belum bisa dimuat.", "Coba lagi", () => rinci(i)); } return;
  }
  if (S.kotak !== i || urut(S.t) !== u || tahunnya(S.t) !== y) return;

  const milik = kab.find(k => !k.dekat && k.kotak.includes(i));
  const letak = `${f(Math.abs(kotak.lat[i]), 2)}° ${kotak.lat[i] < 0 ? "LS" : "LU"}, ${f(kotak.lon[i], 2)}° BT`;

  // Peluang dari ketiga model
  const batang = nama.map((m, j) => { const p = ps[j][o] / 200; return `<div><dt>${m}</dt><dd class="bt"><b style="width:${p * 100}%"></b><u style="left:${ambang(m) * 100}%"></u></dd><dd>${pct(p, 0)}</dd></div>`; }).join("");
  const nyata = terekam(S.t) ? (h[o] ? `Kenyataannya: ada ${f(h[o])} hotspot` : "Kenyataannya: tidak ada hotspot") : "Belum ada data hotspot pembanding";

  // Keadaan lahan
  const kn = Math.floor(u / meta.langkah_ndvi) * N + i, beda = (g.selisih[kn] - 125) / 250, L8 = kotak.lahan;
  const ndviTeks = f(g.nilai[kn] / 250, 2) + (Math.abs(beda) >= .02 ? `, ${f(Math.abs(beda), 2)} ${beda < 0 ? "di bawah" : "di atas"} biasanya` : ", seperti biasanya");
  const lahan = [["Gambut", L8.gambut[i] + "%"], ["Pohon", L8.pohon[i] + "%"], ["Semak dan rumput", L8.semak_rumput[i] + "%"], ["Pertanian", L8.pertanian[i] + "%"], ["NDVI", ndviTeks]].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("");

  // Grafik 30 hari sebelumnya. Hari pertama tahun ini perlu data akhir tahun lalu
  const X = j => 1 + j * 10, alas = '<line x2="300" y1="42.500" y2="42.500" stroke="var(--garis)"/>';
  const grafik = (n, kanan, isi) => `<figure><figcaption><span>${n}</span><span>${kanan}</span></figcaption><svg viewBox="0 0 300 44" preserveAspectRatio="none" role="img" aria-label="${n} 30 hari sebelumnya: ${kanan}">${alas}${isi}</svg></figure>`;
  const kotakBatang = (v, mx, warna) => v.map((q, j) => q ? `<rect x="${X(j)}" width="7" y="${42 - q / mx * 38}" height="${q / mx * 38}" fill="${warna}"/>` : "").join("");
  const hv = Array.from({ length: 30 }, (_, j) => { const d = u - 30 + j; return d >= 0 ? h[d * N + i] : h0 ? h0[(tahunLalu.hari + d) * N + i] : 0; });
  let gambarnya = grafik("Hotspot", f(hv.reduce((a, b) => a + b, 0)) + " titik", kotakBatang(hv, Math.max(3, ...hv), "var(--batang)"));
  const a = (S.t - HARI - utc(c.mulai)) / HARI - 29;
  for (const [k, n, st, d] of [["hujan", "Hujan", "mm", 1], ["tanah", "Kelembapan tanah", "m³/m³", 2], ["rh", "Kelembapan udara", "%", 0], ["suhu", "Suhu maksimum", "°C", 1]]) {
    const [lo, hi] = meta.variabel[k].rentang, v = Array.from({ length: 30 }, (_, j) => lo + (c.v[k][(i % KELOMPOK) * c.hari + a + j] ?? 0) / 255 * (hi - lo));
    if (k === "hujan") { gambarnya += grafik(n, "jumlah " + f(v.reduce((x, z) => x + z, 0), d) + " " + st, kotakBatang(v, Math.max(2, ...v), "var(--modelB)")); continue; }
    const mn = Math.min(...v), mx = Math.max(...v, mn + (k === "tanah" ? .04 : 2)), Y = q => 42 - (q - mn) / (mx - mn) * 38;
    gambarnya += grafik(n, "terakhir " + f(v[29], d) + " " + st, `<path d="M${v.map((q, j) => X(j) + 3 + " " + Y(q).toFixed(1)).join("L")}" fill="none" stroke="var(--modelB)" stroke-width="2" vector-effect="non-scaling-stroke"/>`);
  }

  const gulir = baru ? 0 : $("rinci").scrollTop;
  $("rinci").innerHTML = `<button class="tutup">Tutup</button><h2>${milik ? milik.nama : kotak.provinsi[i]}</h2><p class="kecil">${milik ? kotak.provinsi[i] + ", " : ""}${letak}</p>
    <dl>${batang}</dl><p class="kecil">Garis tegak adalah ambang. Kalau batangnya lewat, model menandai kotak ini.</p>
    <p class="nyata">Tingkat ${TINGKAT[tingkat(ps[nama.indexOf(S.model)][o])][0].toLowerCase()} menurut ${S.model}. ${nyata}</p>
    <h3>Keadaan lahan</h3><table class="lahan"><tbody>${lahan}</tbody></table>
    <h3>30 hari sebelumnya</h3>${gambarnya}`;
  $("rinci").scrollTop = gulir; $("rinci").hidden = false;
  $("rinci").querySelector(".tutup").onclick = () => { tutupRinci(); $("kanvas").focus({ preventScroll: true }); };
  const digeser = baruBuka && !LAYAR_KECIL.matches && !S.banding && bingkaiUlang();
  if (baru) {
    simpanAlamat();
    $("suara").textContent = `${milik ? milik.nama : kotak.provinsi[i]}. Peluang ${S.model} ${pct(ps[nama.indexOf(S.model)][o] / 200, 0)}. ${nyata}.`;
    const titik = [kotak.lat[i], kotak.lon[i]];
    if (LAYAR_KECIL.matches) { // geser halaman kalau kotaknya tertutup lembar rincian
      const lewat = $("kanvas").getBoundingClientRect().top + petaA.peta.latLngToContainerPoint(titik).y - (innerHeight - $("rinci").offsetHeight - 24);
      if (lewat > 0) scrollBy({ top: lewat });
    } else if (!S.banding && !digeser) petaA.peta.panInside(titik, { paddingTopLeft: [30, 30], paddingBottomRight: [360, 30] });
  }
}
function tutupRinci() {
  S.kotak = null; $("rinci").hidden = true; if (!petaA) return; if (!LAYAR_KECIL.matches && !S.banding) bingkaiUlang(); for (const P of [petaA, petaB]) if (P) tandaiKotak(P); simpanAlamat();
}

/* ---------- memilih kotak dengan keyboard ---------- */
function kotakTerdekat(lat, lon) {
  let n = -1, j = Infinity;
  for (let i = 0; i < meta.kotak; i++) { const q = (kotak.lat[i] - lat) ** 2 + (kotak.lon[i] - lon) ** 2; if (q < j && diWilayah(i)) { j = q; n = i; } }
  return n;
}
function tombolPeta(e) {
  const arah = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (e.target.id !== "kanvas") return;
  if (e.key === "Enter" || (arah && S.kotak === null)) { e.preventDefault(); const c = petaA.peta.getCenter(); return rinci(kotakTerdekat(c.lat, c.lng)); }
  if (arah) {
    e.preventDefault();
    for (let n = 1; n <= 8; n++) { // lompati laut dan celah
      const la = kotak.lat[S.kotak] + arah[0] * n * meta.sisi, lo = kotak.lon[S.kotak] + arah[1] * n * meta.sisi;
      const i = kotak.lat.findIndex((q, k) => Math.abs(q - la) < .01 && Math.abs(kotak.lon[k] - lo) < .01);
      if (i >= 0) return rinci(i);
    }
  }
  if (e.key === "+" || e.key === "=") petaA.peta.zoomIn();
  if (e.key === "-") petaA.peta.zoomOut();
}
