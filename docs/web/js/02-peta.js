/* 2. PETA
   Membuat peta Leaflet dan mewarnai 701 kotaknya. Peta kedua dibuat hanya saat membandingkan model. */

const NAMA_PROVINSI = [ // nama, singkatan untuk HP, letak tulisan (di luar daratan), ujung garisnya, dan sisi tulisan yang menempel di letak itu
  ["Kalimantan Barat", "Kalbar", [1.92, 111.05], [1.0, 111.05], "tengah"],
  ["Kalimantan Tengah", "Kalteng", [-4.15, 112.5], [-3.0, 112.7], "tengah"],
  ["Kalimantan Selatan", "Kalsel", [-3.3, 116.7], [-3.1, 115.95], "kiri"],
  ["Kalimantan Timur", "Kaltim", [-1.7, 117.2], [-1.45, 116.4], "kiri"],
  ["Kalimantan Utara", "Kaltara", [1.98, 114.7], [2.3, 115.35], "kanan"]
];
const LAYAR_KECIL = matchMedia("(max-width: 900px)");
let petaA, petaB = null;

function buatPeta(id) {
  const peta = L.map(id, { zoomControl: false, minZoom: 4.5, maxZoom: 11, zoomSnap: .1, zoomDelta: .5, keyboard: false, preferCanvas: true }).setView([-.2, 114], 5.5);
  peta.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.control.zoom({ position: LAYAR_KECIL.matches ? "topright" : "bottomleft", zoomInTitle: "Perbesar", zoomOutTitle: "Perkecil" }).addTo(peta);

  // Lapisan dari bawah ke atas: daratan, kotak (bawaan 400), titik, garis batas, nama
  for (const [n, z] of [["dasar", 250], ["titik", 440], ["garis", 450], ["nama", 460]]) peta.createPane(n).style.zIndex = z;
  for (const n of ["titik", "garis"]) peta.getPane(n).style.pointerEvents = "none";
  const garisSvg = L.svg({ pane: "garis" });
  const darat = L.geoJSON(provinsi, { pane: "dasar", interactive: false, renderer: L.svg({ pane: "dasar" }), style: { className: "darat", stroke: false } }).addTo(peta);
  for (const [className, weight] of [["alas", 3.4], ["tepi", 1.3]])                          // garis bertumpuk supaya terbaca di atas warna apa pun
    L.geoJSON(provinsi, { pane: "garis", interactive: false, renderer: garisSvg, style: { className, fill: false, weight } }).addTo(peta);

  // Nama provinsi ditulis di luar daratan supaya tidak menutupi kotak
  const tombolNama = [];
  for (const [nama, singkat, tempat, ujung, sisi] of NAMA_PROVINSI) {
    L.polyline([tempat, ujung], { pane: "garis", renderer: garisSvg, className: "tali", weight: 1.3, interactive: false }).addTo(peta);
    const m = L.marker(tempat, { pane: "nama", keyboard: false, icon: L.divIcon({ className: "nmprov " + sisi, html: `<button tabindex="-1">${singkat}</button>`, iconSize: [0, 0] }) }).addTo(peta);
    m.on("click", () => pilihWilayah(S.wilayah?.kunci === "p:" + nama ? "" : "p:" + nama));
    tombolNama.push([nama, m]);
  }

  // 701 kotak. Semuanya digambar di satu kanvas supaya tetap ringan
  const s = meta.sisi / 2, kv = L.canvas({ padding: .3 });
  const petak = kotak.lat.map((la, i) => L.rectangle([[la - s, kotak.lon[i] - s], [la + s, kotak.lon[i] + s]], { renderer: kv, stroke: false, color: "#141110", weight: 1.6 })
    .on("click", () => rinci(i)).on("mousemove", e => petunjuk(e.originalEvent, i, P)).on("mouseout", () => petunjuk()).addTo(peta));

  const P = {
    peta, petak, darat, garisSvg, tombolNama, data: null, latar: null, tanda: [], kabupaten: null,
    titik: L.layerGroup().addTo(peta), kvTitik: L.canvas({ pane: "titik", padding: .3 })
  };
  peta.on("zoomend", () => titikHotspot(P));
  return P;
}

/* ---------- mewarnai ---------- */
function warnai(P, d, lawan) {
  P.data = d;
  const berpeta = $("latar").value !== "polos";
  P.petak.forEach((r, i) => {
    const w = warnaKotak(i, d), dalam = diWilayah(i);
    const beda = lawan && S.beda && dalam && ditandai(d.P[i], d.model, d.y) !== ditandai(lawan.P[i], lawan.model, lawan.y);
    let tebal = w ? (berpeta ? .74 : .96) : .02;
    if (berpeta && (S.lapis === "peluang" ? d.P[i] < 10 : S.lapis === "tingkat" && !tingkat(d.P[i]))) tebal = .15;
    if (!dalam) tebal *= .16;
    r.setStyle({ fillColor: w || "#888", fillOpacity: tebal, stroke: !!beda });
  });
  for (const [nama, m] of P.tombolNama) m.getElement()?.querySelector("button")?.setAttribute("aria-pressed", S.wilayah?.kunci === "p:" + nama);
  titikHotspot(P);
}
function titikHotspot(P) {
  P.titik.clearLayers();
  const d = P.data; if (!d || !d.ada || !S.titik || S.lapis === "cocok") return;
  const lebar = Math.abs(P.peta.latLngToLayerPoint([0, .25]).x - P.peta.latLngToLayerPoint([0, 0]).x);   // lebar kotak di layar
  const jari = Math.min(5, Math.max(1.7, lebar * .19));
  for (let i = 0; i < meta.kotak; i++) if (d.H[i] > 0 && diWilayah(i))
    L.circleMarker([kotak.lat[i], kotak.lon[i]], { renderer: P.kvTitik, pane: "titik", radius: jari, color: "#fff", weight: jari > 2.5 ? 1.2 : .7, fillColor: "#141110", fillOpacity: 1, interactive: false }).addTo(P.titik);
}

/* ---------- garis penanda ---------- */
function tandaiKotak(P) {                                    // bingkai hitam di dalam bingkai putih, terlihat di semua warna
  P.tanda.forEach(g => g.remove()); P.tanda = [];
  if (S.kotak === null) return;
  const s = meta.sisi / 2, la = kotak.lat[S.kotak], lo = kotak.lon[S.kotak];
  for (const [color, weight] of [["#fff", 6], ["#141110", 3]])
    P.tanda.push(L.rectangle([[la - s, lo - s], [la + s, lo + s]], { fill: false, color, weight, interactive: false, renderer: P.garisSvg, pane: "garis" }).addTo(P.peta));
}
function garisKabupaten(P) {
  P.kabupaten?.remove(); P.kabupaten = null;
  if (S.wilayah?.bentuk) P.kabupaten = L.geoJSON(S.wilayah.bentuk, { pane: "garis", interactive: false, renderer: P.garisSvg, style: { className: "tepikab", fill: false, weight: 2.6 } }).addTo(P.peta);
}

/* ---------- letak pandangan ---------- */
const SELURUHNYA = [[-4.35, 108.75], [4.45, 119.1]];
function bingkai(P = petaA) {
  P.peta.invalidateSize({ animate: false });
  const pendek = LAYAR_KECIL.matches || S.banding || P.peta.getSize().y < 510;               // nama lengkap hanya kalau muat
  P.tombolNama.forEach(([nama, m], i) => { m.getElement().querySelector("button").textContent = pendek ? NAMA_PROVINSI[i][1] : nama; });
  // Di laptop, sisakan tempat untuk kartu rincian di kanan dan legenda di kiri
  const buka = !$("rinci").hidden, lebar = P.peta.getSize().x;
  const ruang = LAYAR_KECIL.matches ? { padding: [6, 6] } : S.banding ? { paddingTopLeft: [16, 14], paddingBottomRight: [16, 28] }
    : { paddingTopLeft: [S.wilayah && !buka && lebar > 800 ? 344 : 24, 14], paddingBottomRight: [buka ? 352 : 24, 24] };
  P.peta.fitBounds(S.wilayah ? S.wilayah.batas : SELURUHNYA, { ...ruang, maxZoom: 9, animate: false });
  P.awal = [P.peta.getZoom(), P.peta.getCenter()];
}
// Atur ulang pandangan hanya kalau pengunjung belum menggeser atau memperbesar sendiri
function bingkaiUlang() {
  const [z, c] = petaA.awal || [];
  if (z === petaA.peta.getZoom() && c.equals(petaA.peta.getCenter(), .01)) return bingkai(), true;
}

// Di HP, tombolnya ada di bawah peta. Setelah ditekan, layar kembali ke peta supaya perubahannya terlihat
function lihatPeta() { if (LAYAR_KECIL.matches && $("kanvas").getBoundingClientRect().bottom < 260) scrollTo({ top: 0, behavior: "smooth" }); }

/* ---------- latar jalan dan satelit ---------- */
const LATAR = {
  osm: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png", '© kontributor <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'],
  satelit: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", "Citra: Esri, Maxar, Earthstar Geographics"]
};
function pasangLatar(P) {
  P.latar?.remove(); P.latar = null;
  const pilih = LATAR[$("latar").value];
  if (!pilih) return void P.darat.addTo(P.peta);
  P.darat.remove();
  P.latar = L.tileLayer(pilih[0], { attribution: pilih[1], maxZoom: 18 }).on("tileerror", () => kabari("Sebagian gambar latar tidak bisa dimuat. Pilih latar Polos kalau peta terlihat kosong.")).addTo(P.peta);
}

/* ---------- keterangan kecil di dekat kursor ---------- */
function petunjuk(e, i, P) {
  let t = $("tip");
  if (!e) { if (t) t.hidden = true; return; }
  if (!t) { t = document.createElement("div"); t.id = "tip"; document.body.append(t); }
  const d = P.data; if (!d) return;
  t.innerHTML = `<b>${pct(d.P[i] / 200)}</b> peluang api, tingkat ${TINGKAT[tingkat(d.P[i])][0].toLowerCase()}<br>${d.ada ? (d.H[i] ? `${f(d.H[i])}${d.H[i] === 255 ? "+" : ""} hotspot` : "Tidak ada hotspot") + "<br>" : ""}${kotak.provinsi[i]}`;
  t.hidden = false;
  t.style.left = Math.min(innerWidth - t.offsetWidth - 8, e.clientX + 14) + "px";
  t.style.top = Math.max(8, e.clientY - t.offsetHeight - 10) + "px";
}

/* ---------- membandingkan dua model ---------- */
async function aturBanding(model) {
  S.banding = model;
  $("bingkaiB").hidden = $("l-beda").hidden = !model; $("kepalaA").hidden = !model;
  $("area").classList.toggle("berdua", !!model);
  $("bandingkan").setAttribute("aria-pressed", !!model);
  if (model && !petaB) {
    petaB = buatPeta("kanvasB"); pasangLatar(petaB);
    // Kedua peta bergerak bersama
    let sibuk = false;
    const ikut = (dari, ke) => dari.on("move", () => { if (sibuk || !S.banding) return; sibuk = true; ke.setView(dari.getCenter(), dari.getZoom(), { animate: false }); sibuk = false; });
    ikut(petaA.peta, petaB.peta); ikut(petaB.peta, petaA.peta);
  }
  if (model) { garisKabupaten(petaB); tandaiKotak(petaB); }
  await gambar();                                            // isi dulu judul dan legendanya, baru ukur ruang petanya
  bingkai(); if (model) bingkai(petaB);
  lihatPeta();
}
