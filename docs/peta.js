"use strict";
{
const $ = i => document.getElementById(i), NS = "http://www.w3.org/2000/svg";
const f = (v, d = 0) => Number(v).toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v, d = 1) => f(v * 100, d) + "%";
// Naikkan angkanya tiap data atau tampilan berubah, supaya berkas lama di cache tidak tercampur
const VERSI = "?v=2";
const HARI = 864e5, utc = s => Date.parse(s + "T00:00Z"), iso = t => new Date(t).toISOString().slice(0, 10);
const tgl = (t, o = { day: "numeric", month: "long", year: "numeric" }) => new Date(t).toLocaleDateString("id-ID", { ...o, timeZone: "UTC" });
const RAMP = ["#fdf3e4", "#fbd9ae", "#f5ad68", "#e57a33", "#bb4413", "#6f1d08"], BATAS = [0, .05, .1, .2, .4, .6];
const kelas = p => { let k = 0; while (k < 5 && p >= BATAS[k + 1]) k++; return k; };
const COCOK = { tp: ["#0f8a6d", "Tertebak: ditandai dan benar ada hotspot"], fn: ["#7b3fa0", "Terlewat: ada hotspot, tapi tidak ditandai"], fp: ["#e8a317", "Alarm palsu: ditandai, tapi tidak ada hotspot"] };
const urai = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));

let meta, kotak, metrik, peta, sel = [], lapisTitik, kvTitik, tandaKotak, pilihan = null, putar = 0;
const GAMBUT = [["#f3ece3", 0, "Tidak ada"], ["#d9c3a5", 1, "1%"], ["#b08d64", 10, "10%"], ["#7d5a3a", 30, "30%"], ["#4a2f1c", 60, "60%+"]];
const HIJAU = [["#a86b3c", 0, "< 0,3"], ["#d9c47a", .3, "0,3"], ["#a9c77b", .5, "0,5"], ["#5c9e57", .65, "0,65"], ["#1f6b3a", .8, "0,8+"]];
const skala = (R, v) => { let k = 0; while (k < R.length - 1 && v >= R[k + 1][1]) k++; return R[k][0]; };
const S = { model: "", t: 0, lapis: "peluang", titik: true, uji: "uji" };
const simpanan = {};
const ambilBerkas = n => simpanan[n] ||= fetch("data/" + n + VERSI).then(r => { if (!r.ok) throw new Error(n); return r.json(); });
const peluang = (m, y) => simpanan["p" + m + y] ||= ambilBerkas(`peluang_${meta.model[m]}_${y}.json`).then(j => urai(j.b64));
const hotspot = y => simpanan["h" + y] ||= ambilBerkas(`hotspot_${y}.json`).then(j => urai(j.b64));
const ndvi = y => simpanan["n" + y] ||= ambilBerkas(`ndvi_${y}.json`).then(j => ({ v: urai(j.b64), d: urai(j.selisih) }));
const cuaca = y => simpanan["c" + y] ||= ambilBerkas(`cuaca_${y}.json`).then(j => ({ ...j, v: Object.fromEntries(Object.entries(j.b64).map(([k, b]) => [k, urai(b)])) }));
const tahunnya = t => String(new Date(t).getUTCFullYear());
const urut = t => (t - utc(meta.tahun[tahunnya(t)].mulai)) / HARI;
const ambang = (m, y = tahunnya(S.t)) => meta.tahun[y].ambang[m];
const terekam = t => meta.tahun[tahunnya(t)].terekam[urut(t)] === "1";
const awal = () => utc(meta.tahun[Object.keys(meta.tahun)[0]].mulai);
const akhir = () => { const y = Object.keys(meta.tahun).pop(), m = meta.tahun[y]; return utc(m.mulai) + (m.hari - 1) * HARI; };

// ---------- mulai
async function mulai() {
  let prov;
  [meta, kotak, metrik, prov] = await Promise.all(["meta.json", "kotak.json", "metrik.json", "provinsi.json"].map(ambilBerkas));
  S.model = Object.keys(meta.model)[0];
  const [ht, hm] = decodeURIComponent(location.hash.slice(1)).split("_");
  S.t = /^\d{4}-\d\d-\d\d$/.test(ht) ? Math.min(akhir(), Math.max(awal(), utc(ht))) : await hariTeramai();
  const dariHash = Object.keys(meta.model).find(m => meta.model[m] === hm); if (dariHash) S.model = dariHash;

  peta = L.map("kanvas", { zoomControl: false, minZoom: 5, maxZoom: 11, zoomSnap: .25, attributionControl: true, preferCanvas: true });
  peta.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.control.zoom({ position: "bottomright", zoomInTitle: "Perbesar", zoomOutTitle: "Perkecil" }).addTo(peta);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  peta.createPane("dasar").style.zIndex = 250; peta.createPane("titik").style.zIndex = 440; peta.createPane("garis").style.zIndex = 450; peta.createPane("nama").style.zIndex = 460;
  for (const p of ["titik", "garis", "nama"]) peta.getPane(p).style.pointerEvents = "none";
  const terang = matchMedia("(prefers-color-scheme:dark)").matches ? "#2a1f1a" : "#fbf7f2";
  const darat = L.geoJSON(prov, { pane: "dasar", interactive: false, renderer: L.svg({ pane: "dasar" }), style: { fillColor: terang, fillOpacity: 1, stroke: false } }).addTo(peta);
  L.geoJSON(prov, { pane: "garis", interactive: false, renderer: L.svg({ pane: "garis" }), style: { fill: false, color: "#6d4a3c", weight: 1.3, opacity: .85 } }).addTo(peta);
  for (const [n, y, x] of [["Kalimantan Barat", .35, 111.3], ["Kalimantan Tengah", -1.3, 113.3], ["Kalimantan Selatan", -2.9, 115.75], ["Kalimantan Timur", .7, 116.3], ["Kalimantan Utara", 3.1, 116.2]])
    L.marker([y, x], { pane: "nama", interactive: false, icon: L.divIcon({ className: "nmprov", html: n, iconSize: [140, 18] }) }).addTo(peta);
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '© kontributor <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 18 });
  const satelit = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { attribution: "Citra: Esri, Maxar, Earthstar Geographics", maxZoom: 18 });
  const polos = L.layerGroup().addTo(peta);
  L.control.layers({ "Polos": polos, "OpenStreetMap": osm, "Citra satelit": satelit }, null, { position: "bottomright" }).addTo(peta);
  peta.on("baselayerchange", e => { e.name === "Polos" ? darat.addTo(peta) : darat.remove(); warna(); });

  const s = meta.sisi / 2, kv = L.canvas({ padding: .3 });
  sel = kotak.lat.map((la, i) => L.rectangle([[la - s, kotak.lon[i] - s], [la + s, kotak.lon[i] + s]], { renderer: kv, stroke: false, fillOpacity: .9 })
    .on("click", () => rinci(i)).on("mousemove", e => petunjuk(e.originalEvent, i)).on("mouseout", () => petunjuk()).addTo(peta));
  lapisTitik = L.layerGroup().addTo(peta); kvTitik = L.canvas({ pane: "titik", padding: .3 });
  const bingkai = () => { const lebar = innerWidth > 820; peta.invalidateSize(); peta.fitBounds([[-4.2, 108.8], [4.4, 119]], lebar ? { paddingTopLeft: [370, 14], paddingBottomRight: [20, 170] } : { padding: [6, 6] }); };
  bingkai(); let lw = innerWidth; addEventListener("resize", () => { if (innerWidth !== lw) { lw = innerWidth; bingkai(); garisWaktu(); bulanan(); } });

  $("model").innerHTML = Object.keys(meta.model).map(m => `<button data-v="${m}">${m}</button>`).join("");
  $("tahun").innerHTML = Object.keys(meta.tahun).map(y => `<option>${y}</option>`).join("");
  $("tanggal").min = iso(awal()); $("tanggal").max = iso(akhir());
  tombol(); isiHasil(); isiData(); await gambar();
}
async function hariTeramai() { // hari uji dengan kotak hotspot terbanyak, jadi peta langsung bercerita
  let t = 0, n = -1;
  for (const y of Object.keys(meta.tahun)) { if (!meta.tahun[y].terekam.includes("1")) continue; const h = await hotspot(y), a = utc(meta.tahun[y].mulai); for (let d = 0; d < meta.tahun[y].hari; d++) { let c = 0; for (let k = 0; k < meta.kotak; k++) c += h[d * meta.kotak + k] > 0; if (c > n) { n = c; t = a + d * HARI; } } }
  return t;
}
function tombol() {
  $("model").onclick = e => { const b = e.target.closest("button"); if (b) { S.model = b.dataset.v; gambar(); matriks(); bulanan(); } };
  $("masa").onclick = e => { const b = e.target.closest("button"); if (b) { S.uji = b.dataset.v; isiHasil(); } };
  $("lapis").onclick = e => { const b = e.target.closest("button"); if (b) { S.lapis = b.dataset.v; gambar(); } };
  $("titik").onchange = e => { S.titik = e.target.checked; gambar(); };
  $("tanggal").onchange = e => e.target.value && ke(utc(e.target.value));
  $("tahun").onchange = e => { const y = e.target.value, m = meta.tahun[y], a = utc(m.mulai); ke(Math.min(a + (m.hari - 1) * HARI, Math.max(a, Date.UTC(+y, 8, 15)))); };
  $("mundur").onclick = () => ke(S.t - HARI); $("maju").onclick = () => ke(S.t + HARI);
  $("main").onclick = () => { if (putar) { clearInterval(putar); putar = 0; } else putar = setInterval(() => S.t >= akhir() ? $("main").click() : ke(S.t + HARI), 260); $("main").textContent = putar ? "Berhenti" : "Putar"; };
  $("csv").onclick = () => unduh("csv"); $("geojson").onclick = () => unduh("geojson");
  addEventListener("hashchange", () => { const m = /^#(\d{4}-\d\d-\d\d)/.exec(location.hash); if (m && utc(m[1]) !== S.t) ke(utc(m[1])); });
}
const ke = t => { S.t = Math.min(akhir(), Math.max(awal(), t)); return gambar(); };

// ---------- peta
let P, H, V, antre = 0;
async function gambar() {
  const nomor = ++antre, y = tahunnya(S.t), [p, h, g] = await Promise.all([peluang(S.model, y), hotspot(y), S.lapis === "ndvi" ? ndvi(y) : null]);
  if (nomor !== antre) return;
  const o = urut(S.t) * meta.kotak; V = g && g.v.subarray(Math.floor(urut(S.t) / meta.langkah_ndvi) * meta.kotak); P = p.subarray(o, o + meta.kotak); H = h.subarray(o, o + meta.kotak);
  for (const b of $("model").children) b.setAttribute("aria-pressed", b.dataset.v === S.model);
  for (const b of $("lapis").children) b.setAttribute("aria-pressed", b.dataset.v === S.lapis);
  $("tanggal").value = iso(S.t); $("tahun").value = y;
  history.replaceState(null, "", "#" + iso(S.t) + "_" + meta.model[S.model]);
  warna(); panel(); garisWaktu(); if (pilihan !== null) rinci(pilihan);
}
const golong = i => { const m = P[i] / 200 >= ambang(S.model) - .0025, a = H[i] > 0; return m && a ? "tp" : m ? "fp" : a ? "fn" : ""; };
function warna() {
  if (!P) return; const ada = terekam(S.t), polosnya = $("kanvas").querySelector(".leaflet-tile") === null;
  lapisTitik.clearLayers();
  sel.forEach((r, i) => {
    if (S.lapis === "peluang") { const k = kelas(P[i] / 200); r.setStyle({ fillColor: RAMP[k], fillOpacity: polosnya ? .95 : k ? .72 : .12 }); }
    else if (S.lapis === "gambut") r.setStyle({ fillColor: skala(GAMBUT, kotak.lahan.gambut[i]), fillOpacity: polosnya ? .95 : .75 });
    else if (S.lapis === "ndvi") r.setStyle({ fillColor: skala(HIJAU, V[i] / 250), fillOpacity: polosnya ? .95 : .75 });
    else { const g = ada ? golong(i) : P[i] / 200 >= ambang(S.model) - .0025 ? "fp" : ""; r.setStyle({ fillColor: g ? COCOK[g][0] : "#000", fillOpacity: g ? .92 : .03 }); }
    if (S.titik && ada && H[i] > 0 && S.lapis !== "cocok") L.circleMarker([kotak.lat[i], kotak.lon[i]], { renderer: kvTitik, pane: "titik", radius: 3.4, color: "#fff", weight: 1.3, fillColor: "#14100e", fillOpacity: 1, interactive: false }).addTo(lapisTitik);
  });
}
function hitung() { const c = { tp: 0, fp: 0, fn: 0 }; for (let i = 0; i < meta.kotak; i++) { const g = golong(i); if (g) c[g]++; } return c; }
function panel() {
  const c = hitung(), ada = terekam(S.t), tanda = c.tp + c.fp, api = c.tp + c.fn;
  $("judul").textContent = tgl(S.t);
  $("ringkas").textContent = ada ? `${S.model} menandai ${f(tanda)} dari ${f(meta.kotak)} kotak. Hotspot benar muncul di ${f(api)} kotak: ${f(c.tp)} tertebak, ${f(c.fn)} terlewat, dan ${f(c.fp)} alarm palsu.`
    : `${S.model} menandai ${f(tanda)} dari ${f(meta.kotak)} kotak. ${S.t > utc(meta.akhir_hotspot) ? `Data hotspot baru sampai ${tgl(utc(meta.akhir_hotspot))}, jadi tebakan ini belum bisa dicocokkan.` : "Satelit tidak merekam pada hari ini."}`;
  const tangga = R => `<div class="ramp">${R.map(([w, , n]) => `<span><i style="background:${w}"></i>${n}</span>`).join("")}</div>`;
  $("legenda").innerHTML = S.lapis === "gambut" ? tangga(GAMBUT) + `<p class="kecil">Bagian luas kotak yang berupa gambut.</p>` : S.lapis === "ndvi" ? tangga(HIJAU) + `<p class="kecil">NDVI 16 hari terakhir. Makin tinggi, makin hijau.</p>` : S.lapis === "peluang" ? `<div class="ramp">${RAMP.map((w, i) => `<span><i style="background:${w}"></i>${i ? f(BATAS[i] * 100) + "%" : "0%"}${i === 5 ? "+" : ""}</span>`).join("")}</div>`
    : `<div class="kat">${(ada ? ["tp", "fn", "fp"] : ["fp"]).map(k => `<span><i style="background:${COCOK[k][0]}"></i>${ada ? COCOK[k][1] : "Ditandai model, belum ada pembanding"}</span>`).join("")}</div>`;
  $("titik").closest("label").hidden = S.lapis === "cocok" || !ada;
}
function petunjuk(e, i) {
  let t = $("tip"); if (!e) { if (t) t.hidden = true; return; }
  if (!t) { t = document.createElement("div"); t.id = "tip"; document.body.append(t); }
  t.innerHTML = `<b>${pct(P[i] / 200)}</b> peluang api${terekam(S.t) ? `<br>${H[i] ? f(H[i]) + (H[i] === 255 ? "+" : "") + " hotspot" : "Tidak ada hotspot"}` : ""}<br>${kotak.provinsi[i]}`;
  t.hidden = false; t.style.left = Math.min(innerWidth - t.offsetWidth - 8, e.clientX + 14) + "px"; t.style.top = Math.max(8, e.clientY - t.offsetHeight - 10) + "px";
}

// ---------- rincian satu kotak
async function rinci(i) {
  pilihan = i; const y = tahunnya(S.t), o = urut(S.t) * meta.kotak + i, nama = Object.keys(meta.model);
  const [ps, h, c, g] = await Promise.all([Promise.all(nama.map(m => peluang(m, y))), hotspot(y), cuaca(y), ndvi(y)]);
  if (pilihan !== i) return;
  tandaKotak?.remove(); const s = meta.sisi / 2; tandaKotak = L.rectangle([[kotak.lat[i] - s, kotak.lon[i] - s], [kotak.lat[i] + s, kotak.lon[i] + s]], { fill: false, color: "#1e6fd0", weight: 3, interactive: false, renderer: L.svg({ pane: "garis" }) }).addTo(peta);
  if (innerWidth > 820) peta.panInside([kotak.lat[i], kotak.lon[i]], { paddingTopLeft: [390, 30], paddingBottomRight: [370, 200] });
  const a = (S.t - HARI - utc(c.mulai)) / HARI - 29, V = { hujan: ["Hujan", "mm", 1, "jumlah", v => v.reduce((x, y) => x + y, 0)], tanah: ["Kelembapan tanah", "m³/m³", 2, "hari terakhir", v => v[29]], rh: ["Kelembapan udara", "%", 0, "hari terakhir", v => v[29]], suhu: ["Suhu maksimum", "°C", 1, "hari terakhir", v => v[29]] };
  const gb = Object.entries(V).map(([k, [n, st, d, kt, fn]]) => {
    const [lo, hi] = meta.variabel[k].rentang, v = Array.from({ length: 30 }, (_, j) => lo + (c.v[k][(a + j) * meta.kotak + i] ?? 0) / 255 * (hi - lo));
    const mn = k === "hujan" ? 0 : Math.min(...v), mx = Math.max(...v, mn + (k === "tanah" ? .04 : 2)), Y = q => 42 - (q - mn) / (mx - mn) * 38, X = j => 2 + j * 10;
    const isi = k === "hujan" ? v.map((q, j) => `<rect x="${X(j) - 1}" width="7" y="${Y(q)}" height="${42 - Y(q)}" fill="var(--data)"/>`).join("") : `<path d="M${v.map((q, j) => X(j) + 2 + " " + Y(q).toFixed(1)).join("L")}" fill="none" stroke="var(--data)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    return `<figure><figcaption><span>${n}</span><span>${f(fn(v), d)} ${st}</span></figcaption><svg viewBox="0 0 300 44" preserveAspectRatio="none" role="img" aria-label="${n} 30 hari terakhir"><line x1="0" x2="300" y1="42.500" y2="42.500" stroke="var(--garis)"/>${isi}</svg></figure>`;
  }).join("");
  // riwayat hotspot 30 hari, bisa menyeberang ke tahun sebelumnya
  const y0 = String(+y - 1), m0 = meta.tahun[y0], u = urut(S.t), h0 = m0 && u < 30 ? await hotspot(y0) : null;
  const hv = Array.from({ length: 30 }, (_, j) => { const d = u - 30 + j; return d >= 0 ? h[d * meta.kotak + i] : h0 ? h0[(m0.hari + d) * meta.kotak + i] : 0; }), hm = Math.max(3, ...hv);
  if (pilihan !== i) return;
  const riwayat = `<figure><figcaption><span>Hotspot</span><span>${f(hv.reduce((a, b) => a + b, 0))} titik</span></figcaption><svg viewBox="0 0 300 44" preserveAspectRatio="none" role="img" aria-label="Hotspot 30 hari terakhir"><line x1="0" x2="300" y1="42.500" y2="42.500" stroke="var(--garis)"/>${hv.map((q, j) => q ? `<rect x="${1 + j * 10}" width="7" y="${42 - q / hm * 38}" height="${q / hm * 38}" fill="light-dark(#4a3f3a,#a08f86)"/>` : "").join("")}</svg></figure>`;
  const kn = Math.floor(u / meta.langkah_ndvi) * meta.kotak + i, beda = (g.d[kn] - 125) / 250, L8 = kotak.lahan;
  const lahan = `<table class="lahan"><tbody>${[["Gambut", L8.gambut[i] + "%"], ["Pohon", L8.pohon[i] + "%"], ["Semak dan rumput", L8.semak_rumput[i] + "%"], ["Pertanian", L8.pertanian[i] + "%"], ["NDVI", f(g.v[kn] / 250, 2) + (Math.abs(beda) >= .02 ? `, ${f(Math.abs(beda), 2)} ${beda < 0 ? "di bawah" : "di atas"} biasanya` : ", seperti biasanya")]].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody></table>`;
  $("rinci").innerHTML = `<button class="tutup">Tutup</button><h2>${kotak.provinsi[i]}</h2><p class="kecil">${f(Math.abs(kotak.lat[i]), 2)}° ${kotak.lat[i] < 0 ? "LS" : "LU"}, ${f(kotak.lon[i], 2)}° BT</p>
    <dl>${nama.map((m, j) => { const p = ps[j][o] / 200; return `<div><dt>${m}</dt><dd class="bt"><b style="width:${p * 100}%"></b><u style="left:${ambang(m) * 100}%" title="Ambang"></u></dd><dd>${pct(p, 0)}</dd></div>`; }).join("")}</dl>
    <p class="kecil">Garis tegak adalah ambang. Kalau batangnya lewat, model menandai kotak ini.</p>
    <p style="margin-top:10px;font-weight:600">${terekam(S.t) ? (h[o] ? `Kenyataannya: ${f(h[o])} hotspot` : "Kenyataannya: tidak ada hotspot") : "Belum ada data hotspot pembanding"}</p>
    <h3>Keadaan lahan</h3>${lahan}
    <h3>30 hari sebelumnya</h3>${riwayat}${gb}`;
  $("rinci").hidden = false; $("rinci").querySelector(".tutup").onclick = () => { $("rinci").hidden = true; pilihan = null; tandaKotak?.remove(); };
}

// ---------- garis waktu satu tahun
async function garisWaktu() {
  const y = tahunnya(S.t), m = meta.tahun[y], [p, h] = await Promise.all([peluang(S.model, y), hotspot(y)]), N = meta.kotak, amb = ambang(S.model, y) - .0025;
  if (tahunnya(S.t) !== y) return;
  const kunci = "g" + S.model + y, d = simpanan[kunci] ||= Array.from({ length: m.hari }, (_, i) => { let a = 0, b = 0; for (let k = i * N; k < (i + 1) * N; k++) { a += h[k] > 0; b += p[k] / 200 >= amb; } return [a, b]; });
  const svg = $("garis"), W = svg.clientWidth || 800, T = 66, a = utc(m.mulai), aw = Date.UTC(+y, 0, 1), nT = (Date.UTC(+y + 1, 0, 1) - aw) / HARI, geser = (a - aw) / HARI, X = i => (i + geser) / nT * W, mx = Math.max(20, ...d.flat()), Y = v => T - v / mx * 60;
  let s = `<line x1="0" x2="${W}" y1="${T + .5}" y2="${T + .5}" stroke="var(--garis)"/>`;
  for (let b = 0; b < 12; b++) { const x = (Date.UTC(+y, b, 1) - aw) / HARI / nT * W; s += `<text x="${x + 2}" y="82">${new Date(Date.UTC(+y, b, 1)).toLocaleDateString("id-ID", { month: "short", timeZone: "UTC" })}</text>`; }
  s += d.map(([q], i) => q ? `<rect x="${X(i).toFixed(1)}" width="${Math.max(1, W / nT - .4).toFixed(1)}" y="${Y(q).toFixed(1)}" height="${(T - Y(q)).toFixed(1)}" fill="light-dark(#4a3f3a,#a08f86)"/>` : "").join("");
  s += `<path d="M${d.map(([, q], i) => (X(i) + W / nT / 2).toFixed(1) + " " + Y(q).toFixed(1)).join("L")}" fill="none" stroke="#e0601d" stroke-width="2" stroke-linejoin="round"/>`;
  const x = X(urut(S.t)) + W / nT / 2; s += `<line x1="${x}" x2="${x}" y1="0" y2="${T + 4}" stroke="#1e6fd0" stroke-width="2.500"/><circle cx="${x}" cy="4" r="4.500" fill="#1e6fd0"/>`;
  svg.setAttribute("viewBox", `0 0 ${W} 86`); svg.innerHTML = s; svg.setAttribute("aria-valuetext", tgl(S.t));
  const [ak, tb] = d[urut(S.t)] || [0, 0];
  $("ketgaris").innerHTML = `<span><i style="background:light-dark(#4a3f3a,#a08f86)"></i>Kotak ada hotspot${terekam(S.t) ? ": " + f(ak) : ""}</span><span><i style="background:#e0601d"></i>Kotak ditandai model: ${f(tb)}</span>`;
  const geserKe = e => { const r = svg.getBoundingClientRect(), i = Math.round((e.clientX - r.left) / r.width * nT - geser - .5); ke(a + Math.min(m.hari - 1, Math.max(0, i)) * HARI); };
  svg.onpointerdown = e => { svg.setPointerCapture(e.pointerId); geserKe(e); }; svg.onpointermove = e => e.buttons && geserKe(e);
  svg.onkeydown = e => { const g = { ArrowLeft: -1, ArrowRight: 1, PageUp: -30, PageDown: 30 }[e.key]; if (g) { e.preventDefault(); ke(S.t + g * HARI); } };
}

// ---------- unduhan
function unduh(jenis) {
  const s = meta.sisi / 2, r = kotak.lat.map((la, i) => ({ tanggal: iso(S.t), model: S.model, lat: la, lon: kotak.lon[i], provinsi: kotak.provinsi[i], peluang: +(P[i] / 200).toFixed(3), ditandai: P[i] / 200 >= ambang(S.model) - .0025 ? 1 : 0, hotspot: terekam(S.t) ? H[i] : null, gambut_persen: kotak.lahan.gambut[i], pohon_persen: kotak.lahan.pohon[i] }));
  const isi = jenis === "csv" ? Object.keys(r[0]).join(",") + "\n" + r.map(q => Object.values(q).map(v => v ?? "").join(",")).join("\n")
    : JSON.stringify({ type: "FeatureCollection", features: r.map(q => ({ type: "Feature", properties: q, geometry: { type: "Polygon", coordinates: [[[q.lon - s, q.lat - s], [q.lon + s, q.lat - s], [q.lon + s, q.lat + s], [q.lon - s, q.lat + s], [q.lon - s, q.lat - s]]] } })) });
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([isi], { type: jenis === "csv" ? "text/csv" : "application/geo+json" })); a.download = `prediksi_${meta.model[S.model]}_${iso(S.t)}.${jenis}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}

// ---------- hasil model
const rata = v => v.reduce((a, b) => a + b, 0) / v.length;
const masa = m => S.uji === "uji" ? m : m.uji_2026;
function isiHasil() {
  // Angka tabel: rata-rata tiga latihan dengan awal acak berbeda. Peta memakai latihan pertama.
  const ringkas = m => { const u = m.ulangan?.length > 1 ? m.ulangan.map(masa) : null, q = masa(m), o = {}; for (const k of ["f1", "precision", "recall", "akurasi"]) o[k] = u ? rata(u.map(x => x[k])) : q[k]; o.sd = u ? Math.sqrt(u.reduce((a, x) => a + (x.f1 - o.f1) ** 2, 0) / (u.length - 1)) : null; return o; };
  const susun = g => Object.entries(g).map(([n, m]) => [n, ringkas(m)]).sort((a, b) => b[1].f1 - a[1].f1);
  const G = metrik.pengaturan, V = metrik.versi, u = susun(V[G.utama]), tl = susun(V.tanpa_lahan), cs = susun(V.cuaca), pt = susun(metrik.patokan), U = metrik.data[S.uji];
  const [n1, m1] = u[0], [nq, q1] = pt[0], F = g => rata(g.map(x => x[1].f1)), seri = m1.f1 - u[u.length - 1][1].f1 < .01, menang = u.every(x => x[1].f1 > q1.f1 + .005);
  for (const b of $("masa").children) b.setAttribute("aria-pressed", b.dataset.v === S.uji);
  $("hjudul").textContent = seri ? `Ketiga model praktis seri, F1 sekitar ${f(F(u), 2)}` : `${n1} ${m1.f1 - u[1][1].f1 < .03 ? "sedikit di depan" : "paling baik"}, F1 ${f(m1.f1, 2)}`;
  const naik = F(u) - F(tl);
  $("hteks").textContent = `Dari 100 kotak yang ditandai ${n1}, sekitar ${f(m1.precision * 100)} benar ada hotspot keesokan harinya. Dari 100 kotak yang benar terbakar, sekitar ${f(m1.recall * 100)} tertangkap. ${menang ? "Semua model lebih baik" : m1.f1 > q1.f1 + .005 ? "Hanya sebagian model yang lebih baik" : "Model belum lebih baik"} dari patokan sederhana "${nq.toLowerCase()}", yang F1-nya ${f(q1.f1, 2)}. ${Math.abs(naik) < .005 ? "Menambah gambut, tutupan lahan, dan NDVI hampir tidak mengubah F1." : `Menambah gambut, tutupan lahan, dan NDVI ${naik > 0 ? "menaikkan" : "menurunkan"} F1 sekitar ${f(Math.abs(naik), 3)}.`} Dengan cuaca saja, F1 cuma sekitar ${f(F(cs), 2)}.`;
  const br = (n, m, k) => `<tr class="${k}"><td><b>${n}</b></td><td class="f"><div><span class="bt"><b style="width:${m.f1 * 100}%"></b></span><b>${f(m.f1, 3)}</b></div></td><td>${pct(m.precision)}</td><td>${pct(m.recall)}</td><td>${pct(m.akurasi)}</td><td>${m.sd === null ? "–" : "± " + f(m.sd, 3)}</td></tr>`;
  const kel = (t, g, k) => `<tr class="kel"><th colspan="6">${t}</th></tr>` + g.map(([n, m]) => br(n, m, k)).join("");
  $("tmetrik").innerHTML = `<thead><tr><th>Model</th><th>F1</th><th>Precision</th><th>Recall</th><th>Akurasi</th><th>Beda antar latihan</th></tr></thead><tbody>${kel("Cuaca, riwayat hotspot, dan keadaan lahan (dipakai di peta)", u, "")}${kel("Cuaca dan riwayat hotspot", tl, "cs")}${kel("Cuaca saja", cs, "cs")}${kel("Patokan tanpa model", pt, "pt")}</tbody>`;
  $("hcatat").textContent = `Dua kelompok teratas adalah rata-rata tiga kali latihan. Akurasi mudah menipu: selalu menjawab "tidak ada api" saja sudah ${pct(masa(metrik.patokan["Selalu menjawab tidak ada api"]).akurasi)}, karena cuma ${f(U.persen, 1)}% kotak yang benar terbakar. Karena itu F1 yang dipakai untuk membandingkan.`;
  matriks(); bulanan();
}
function matriks() {
  const m = masa(metrik.versi[metrik.pengaturan.utama][S.model]), g = (n, t, w) => `<div style="background:${w}"><b>${f(n)}</b><span>${t}</span></div>`;
  $("matriks").innerHTML = g(m.tp, "Tertebak: ditandai dan benar terbakar", "#0b7259") + g(m.fn, "Terlewat: terbakar tapi tidak ditandai", "#7b3fa0") + g(m.fp, "Alarm palsu: ditandai tapi tidak terbakar", "#8f6200") + g(m.tn, "Benar tenang: tidak ditandai, tidak terbakar", "#6d5a52");
}
async function bulanan() {
  const N = meta.kotak, B = {};
  for (const y of Object.keys(meta.tahun)) { const m = meta.tahun[y]; if (m.uji !== S.uji) continue; const [p, h] = await Promise.all([peluang(S.model, y), hotspot(y)]); for (let i = 0; i < m.hari; i++) { if (m.terekam[i] !== "1") continue; const k = iso(utc(m.mulai) + i * HARI).slice(0, 7), b = B[k] ||= [0, 0]; for (let q = i * N; q < (i + 1) * N; q++) { b[0] += h[q] > 0; b[1] += p[q] / 200 >= ambang(S.model, y) - .0025; } } }
  const svg = $("bulanan"), W = svg.clientWidth || 500, Hh = 270, L0 = 52, T = 14, D = 228, k = Object.keys(B), mx = Math.max(...Object.values(B).flat()), st = [500, 1000, 2000, 2500, 5000].find(s => mx / s <= 5) || 10000, tp = Math.ceil(mx / st) * st, Y = v => D - v / tp * (D - T), bw = (W - L0) / k.length;
  let s = ""; for (let v = 0; v <= tp; v += st) s += `<line x1="${L0}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--garis)"/><text x="${L0 - 7}" y="${Y(v) + 4}" text-anchor="end">${f(v)}</text>`;
  k.forEach((q, i) => { const [a] = B[q], x = L0 + i * bw; s += `<rect x="${x + 1}" width="${Math.max(2, bw - 2)}" y="${Y(a)}" height="${D - Y(a)}" fill="light-dark(#4a3f3a,#a08f86)"/>`; if (q.endsWith("-01") || i === 0 || (k.length <= 12 && i % 3 === 0)) s += `<text x="${x}" y="${D + 17}">${q.endsWith("-01") && S.uji === "uji" ? q.slice(0, 4) : tgl(utc(q + "-01"), { month: "short", year: "numeric" })}</text>`; });
  s += `<path d="M${k.map((q, i) => (L0 + (i + .5) * bw).toFixed(1) + " " + Y(B[q][1]).toFixed(1)).join("L")}" fill="none" stroke="#e0601d" stroke-width="2.500" stroke-linejoin="round"/>`;
  s += `<rect x="${L0}" y="${Hh - 13}" width="12" height="12" fill="light-dark(#4a3f3a,#a08f86)"/><text x="${L0 + 18}" y="${Hh - 3}">Ada hotspot</text><rect x="${L0 + 104}" y="${Hh - 9}" width="16" height="3" fill="#e0601d"/><text x="${L0 + 126}" y="${Hh - 3}">Ditandai ${S.model}</text>`;
  svg.setAttribute("viewBox", `0 0 ${W} ${Hh}`); svg.innerHTML = s;
}
function isiData() {
  const D = metrik.data, G = metrik.pengaturan, r = b => `${tgl(utc(D[b].dari), { month: "short", year: "numeric" })} sampai ${tgl(utc(D[b].sampai), { month: "short", year: "numeric" })}`;
  $("alur").innerHTML = [["Ambil cuaca", `Suhu maksimum, hujan, kelembapan udara, dan kelembapan tanah harian untuk ${f(meta.kotak)} kotak ${f(meta.sisi, 2)}° di Kalimantan.`], ["Ambil hotspot", "Titik panas VIIRS dari NASA FIRMS dan, untuk 2026, dari SiPongi. Kotak dengan minimal satu hotspot dianggap terbakar."], ["Ambil keadaan lahan", "Bagian gambut, tutupan lahan 2020, dan NDVI 16 hari terakhir di tiap kotak."], ["Latih tiga model", `TCN, 1D CNN, dan Random Forest melihat ${G.jendela_hari} hari cuaca, riwayat hotspot, dan keadaan lahan, lalu menebak ada api atau tidak keesokan harinya.`], ["Uji di tahun yang belum dilihat", `Metrik dihitung dari ${r("uji")}, lalu sekali lagi di 2026. Data itu tidak pernah dipakai saat melatih.`], ["Tampilkan di peta", "Peluang tiap kotak digambar sebagai gradasi warna dan bisa dicocokkan dengan hotspot yang sebenarnya."]].map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join("");
  $("tdata").innerHTML = `<thead><tr><th>Bagian</th><th>Rentang</th><th>Contoh</th><th>Ada api</th></tr></thead><tbody>${[["Latih", "latih"], ["Validasi", "validasi"], ["Uji", "uji"], ["Uji kedua", "uji_2026"]].map(([n, k]) => `<tr><td><b>${n}</b></td><td>${r(k)}</td><td>${f(D[k].contoh)}</td><td>${f(D[k].persen, 1)}%</td></tr>`).join("")}</tbody>`;
  $("batas").innerHTML = ["Hotspot adalah titik panas yang terlihat satelit. Awan dan asap tebal bisa menutupinya, dan tidak semua titik adalah kebakaran lahan.", "Kegiatan pembukaan lahan tidak ikut dihitung, padahal ulah manusia berperan besar.", "Tutupan lahan memakai peta 2020 dan dianggap tetap. Kebun sawit di peta itu masuk kelas pohon.", "Peta gambutnya gabungan dua peta global dan lebih luas dari peta resmi Indonesia. Cukup untuk masukan model, jangan dipakai untuk menghitung luas gambut.", `Satu kotak sekitar ${f(meta.sisi * 111)} km, jadi peta ini tidak bisa dibaca sampai tingkat desa.`, `Cuacanya data yang sudah terjadi sampai ${tgl(utc(meta.akhir_cuaca))}, bukan prakiraan cuaca.`, "Hotspot 2026 dari SiPongi. Sejak 2 November dan pada beberapa hari sebelumnya, satelit S-NPP tidak merekam, jadi hari itu diisi NOAA-20 yang sensornya sama."].map(x => `<li>${x}</li>`).join("");
}
mulai().catch(e => { $("judul").textContent = "Data belum bisa dimuat"; $("ringkas").textContent = "Muat ulang halaman ini. Kalau dibuka dari komputer sendiri, jalankan lewat server lokal, bukan klik dua kali."; console.error(e); });
}
