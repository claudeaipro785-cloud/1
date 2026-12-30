/* 9. PULAU
   Pulau Kalimantan 3D di Beranda, digambar di kanvas biasa tanpa pustaka 3D.
   Tiap kotak menjadi satu tiang: tingginya peluang api, warnanya tingkat kerawanan.
   Caranya: putar semua kotak, urutkan dari yang paling jauh, lalu gambar satu per satu. */

const pulau = { putar: -.42, tinggi: null, kerangka: 0, musim: 0 };
// Warna atas dan dua sisi tiap tiang. Merahnya lebih terang di mode gelap supaya tetap kelihatan
const warnaTiang = () => TINGKAT.map(([, , w], i) => i === 2 && gelap() ? "#c23a20" : w).map(w => [w, ...[.72, .54].map(k => "rgb(" + [1, 3, 5].map(i => Math.round(parseInt(w.slice(i, i + 2), 16) * k)).join() + ")")]);
const TENANG = matchMedia("(prefers-reduced-motion: reduce)");

function gambarPulau() {
  const c = $("pulau"), W = c.clientWidth, H = c.clientHeight; if (!W || !pulau.tinggi) return;
  const rapat = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(W * rapat) || c.height !== Math.round(H * rapat)) { c.width = Math.round(W * rapat); c.height = Math.round(H * rapat); }
  const g = c.getContext("2d"); g.setTransform(rapat, 0, 0, rapat, 0, 0); g.clearRect(0, 0, W, H);

  const warna = warnaTiang(), cos = Math.cos(pulau.putar), sin = Math.sin(pulau.putar), miring = .56;                 // miring: 1 dari atas, 0 dari samping
  const skala = Math.min(W / 11.2, H / 8.1), s = meta.sisi / 2 * .94, tx = W / 2, ty = H * .57, puncak = skala * 1.5;
  const X = (x, y) => tx + (x * cos - y * sin) * skala, Y = (x, y) => ty + (x * sin + y * cos) * skala * miring;
  const sudut = [[-s, -s], [s, -s], [s, s], [-s, s]];
  // Hanya dua sisi yang menghadap ke kita yang perlu digambar
  const sisi = [[0, 1, 0, -1], [1, 2, 1, 0], [2, 3, 0, 1], [3, 0, -1, 0]].filter(([, , nx, ny]) => nx * sin + ny * cos > .001).map(([a, b, nx, ny]) => [a, b, nx * cos - ny * sin > 0 ? 1 : 0]);

  const urutan = pulau.urutan ||= []; if (pulau.arahUrut !== pulau.putar) { // urutkan ulang hanya kalau diputar
    pulau.arahUrut = pulau.putar; urutan.length = 0;
    for (let i = 0; i < meta.kotak; i++) urutan.push([i, (kotak.lon[i] - 113.9) * sin - (kotak.lat[i] + .1) * cos]);
    urutan.sort((a, b) => a[1] - b[1]);
  }
  for (const [i] of urutan) {
    const x = kotak.lon[i] - 113.9, y = -(kotak.lat[i] + .1), v = pulau.tinggi[i], h = 2 + v / 200 * puncak, t = tingkat(v);
    const px = sudut.map(([a, b]) => X(x + a, y + b)), py = sudut.map(([a, b]) => Y(x + a, y + b));
    for (const [a, b, gelap] of sisi) { g.fillStyle = warna[t][1 + gelap]; g.beginPath(); g.moveTo(px[a], py[a]); g.lineTo(px[b], py[b]); g.lineTo(px[b], py[b] - h); g.lineTo(px[a], py[a] - h); g.fill(); }
    g.fillStyle = warna[t][0]; g.beginPath(); for (let k = 0; k < 4; k++) g[k ? "lineTo" : "moveTo"](px[k], py[k] - h); g.fill();
  }
}

// Gerakkan tiang dari tinggi sekarang ke tinggi baru
function naikkan(P, lama = 900) {
  const dari = pulau.tinggi || new Float32Array(meta.kotak), ke = Float32Array.from(P), mulai = performance.now(); cancelAnimationFrame(pulau.kerangka);
  if (TENANG.matches || !lama) { pulau.tinggi = ke; return gambarPulau(); }
  const jalan = w => {
    const t = Math.min(1, (w - mulai) / lama), e = 1 - (1 - t) ** 3; pulau.tinggi = dari.map((v, i) => v + (ke[i] - v) * e); gambarPulau();
    if (t < 1) pulau.kerangka = requestAnimationFrame(jalan);
  };
  pulau.kerangka = requestAnimationFrame(jalan);
}
function ketPulau(t, P) {
  const c = hitungTingkat(P); $("p-tgl").textContent = tgl(t);
  $("p-kunci").innerHTML = TINGKAT.map(([n, , w], i) => `<span><i style="background:${i === 2 ? "var(--merah)" : w}"></i>${n} ${f(c[i])}</span>`).reverse().join("");
}

/* ---------- memutar satu musim: 1 Juli sampai 30 November ---------- */
async function putarMusim() {
  if (pulau.musim) return hentiMusim(true);
  const y = tahunnya(S.t), P = await peluang(S.model, y), N = meta.kotak, mulai = urut(utc(y + "-07-01")), habis = Math.min(meta.tahun[y].hari - 1, urut(utc(y + "-11-30")));
  let d = mulai, lalu = 0; const tombol = nyala => { $("p-putar").querySelector("use").setAttribute("href", nyala ? "#g-henti" : "#g-putar"); $("p-putar").querySelector("span").textContent = nyala ? "Berhenti" : "Putar musim"; };
  cancelAnimationFrame(pulau.kerangka); tombol(true);
  pulau.hentikan = () => { cancelAnimationFrame(pulau.musim); pulau.musim = 0; tombol(false); };
  const jalan = w => {
    if (w - lalu > 75) { // sekitar 13 hari per detik
      lalu = w; const h = P.subarray(d * N, (d + 1) * N); pulau.tinggi = pulau.tinggi.map((v, i) => v + (h[i] - v) * .6); gambarPulau(); ketPulau(utc(meta.tahun[y].mulai) + d * HARI, h);
      if (++d > habis) return hentiMusim(true);
    }
    pulau.musim = requestAnimationFrame(jalan);
  };
  pulau.musim = requestAnimationFrame(jalan);
}
function hentiMusim(kembali) { if (!pulau.musim) return; pulau.hentikan(); if (kembali && kini) { naikkan(kini.P); ketPulau(S.t, kini.P); } }

function pasangPulau() {
  const c = $("pulau"); let awal = null;
  c.onpointerdown = e => { awal = [e.clientX, pulau.putar]; c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => { if (awal && e.buttons) { pulau.putar = awal[1] - (e.clientX - awal[0]) * .008; gambarPulau(); } };
  c.onpointerup = c.onpointercancel = () => { awal = null; };
  c.onkeydown = e => { const g = { ArrowLeft: .12, ArrowRight: -.12 }[e.key]; if (g) { e.preventDefault(); pulau.putar += g; gambarPulau(); } };
  $("p-putar").onclick = putarMusim;
}
