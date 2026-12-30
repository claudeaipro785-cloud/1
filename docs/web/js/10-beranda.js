/* 10. BERANDA
   Semua room dalam versi ringkas: angka hari itu, gelombang musim, lima lokasi, dan ketepatan model. */

let tahunMusim = "", kunciBeranda = "";

async function isiBeranda() {
  const y = tahunnya(S.t), kunci = [S.t, S.model].join(" "); if (kunci === kunciBeranda) return gambarPulau();
  kunciBeranda = kunci; hentiMusim(false);
  const c = hitungTingkat(kini.P), api = kini.H.reduce((a, h) => a + (h > 0), 0), terparah = S.t === utc(ringkas.teramai);
  $("b-kalimat").innerHTML = `Pada <b>${tgl(S.t)}</b>${terparah ? ", hari dengan hotspot terbanyak di data ini" : ""}, ${S.model} menandai <b>${f(c[2])} dari ${f(meta.kotak)} kotak</b> dengan tingkat tinggi.${kini.ada ? ` Hotspot benar muncul di ${f(api)} kotak.` : ""}`;
  naikkan(kini.P); ketPulau(S.t, kini.P);

  // Empat angka, masing-masing dengan garis 30 hari terakhir
  const [P, H] = await Promise.all([peluang(S.model, y), hotspot(y)]), N = meta.kotak, u = urut(S.t), dari = Math.max(0, u - 29);
  const deret = Array.from({ length: u - dari + 1 }, (_, j) => { const o = (dari + j) * N, t = hitungTingkat(P.subarray(o, o + N)); let a = 0; for (let i = o; i < o + N; i++) a += H[i] > 0; return [t[2], t[1], t[0], a]; });
  $("b-angka").innerHTML = [["Tingkat tinggi", "var(--merah)", c[2]], ["Tingkat sedang", TINGKAT[1][2], c[1]], ["Tingkat rendah", TINGKAT[0][2], c[0]], ["Ada hotspot", "var(--batang)", kini.ada ? api : null]]
    .map(([n, w, v], i) => `<div class="kartu"><h2><i class="tt" style="background:${w}"></i>${n}</h2><b data-n="${v ?? ""}">${v === null ? "belum ada" : f(v)}</b>${garisKecil(deret.map(q => q[i]), w)}</div>`).join("");
  hitungNaik($("b-angka"));

  gelombangMusim(tahunMusim && tahunMusim !== y ? tahunMusim : y);
  kabupaten().then(k => { if (kunci === kunciBeranda) daftarLokasi($("b-lokasi").querySelector(".lokasi"), lokasiRawan(kini.P, k)); }).catch(() => { $("b-lokasi").querySelector(".lokasi").innerHTML = "<li>Daftar kabupaten belum bisa dimuat.</li>"; });
  provinsiRingkas(); ukurTepat(P, H, y); f1Ringkas();
}
// Tiap provinsi dibagi menurut tingkatnya. Provinsi dengan bagian "tinggi" terbesar di atas
function provinsiRingkas() {
  const daftar = provinsi.features.map(q => { const n = q.properties.nama, P = [...kini.P].filter((_, i) => kotak.provinsi[i] === n); return [n, hitungTingkat(P), P.length]; }).sort((a, b) => b[1][2] / b[2] - a[1][2] / a[2]);
  const wadah = $("b-prov").querySelector(".provinsi");
  wadah.innerHTML = daftar.map(([n, c, t]) => `<li><button data-p="${n}"><b>${n}</b><span>${f(c[2])} dari ${f(t)} kotak tinggi</span><span class="tiga">${[2, 1, 0].filter(i => c[i]).map(i => `<i style="flex:${c[i]};background:${i === 2 ? "var(--merah)" : TINGKAT[i][2]}"></i>`).join("")}</span></button></li>`).join("");
  wadah.onclick = async e => { const p = e.target.closest("button")?.dataset.p; if (p) { S.kotak = null; S.wilayah = await buatWilayah("p:" + p); bukaRoom("peta"); } };
}
const garisKecil = (v, w) => { const mx = Math.max(1, ...v), n = v.length; return `<svg viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true"><path d="M${v.map((q, i) => ((n > 1 ? i / (n - 1) : 1) * 120).toFixed(1) + " " + (32 - q / mx * 29).toFixed(1)).join("L")}" stroke="${w}" stroke-width="2.4" vector-effect="non-scaling-stroke"/></svg>`; };

// Angka berhitung dari nol sampai nilainya
function hitungNaik(wadah) {
  if (TENANG.matches) return;
  const b = [...wadah.querySelectorAll("[data-n]")].filter(e => e.dataset.n), mulai = performance.now();
  const jalan = w => { const t = Math.min(1, (w - mulai) / 800), e = 1 - (1 - t) ** 3; for (const q of b) q.textContent = f(q.dataset.n * e); if (t < 1) requestAnimationFrame(jalan); };
  requestAnimationFrame(jalan);
}

/* ---------- gelombang musim: jumlah kotak yang ada hotspot tiap hari ---------- */
function gelombangMusim(y) {
  tahunMusim = y; const m = ringkas.harian[y], v = m.kotak, ada = v.filter(q => q !== null), svg = $("b-gelombang"), W = svg.clientWidth || 640, bawah = 160;
  for (const b of $("b-tahun").children) b.setAttribute("aria-pressed", b.dataset.v === y);
  const jan = utc(y + "-01-01"), geser = (utc(m.mulai) - jan) / HARI, mx = Math.max(...Object.values(ringkas.harian).flatMap(q => q.kotak)), X = d => (d + geser) / 365 * W, Yy = q => bawah - q / mx * 146;
  let s = `<line x2="${W}" y1="${bawah}" y2="${bawah}" stroke="#ffffff26"/>`;
  for (let b = 0; b < 12; b += W < 480 ? 2 : 1) s += `<text x="${((Date.UTC(+y, b, 1) - jan) / HARI / 365 * W + 1).toFixed(1)}" y="180">${tgl(Date.UTC(+y, b, 1), { month: "short" })}</text>`;
  const titik = v.map((q, d) => q === null ? null : `${X(d).toFixed(1)} ${Yy(q).toFixed(1)}`), garis = titik.filter(Boolean).join("L");
  s += `<path d="M${X(0)} ${bawah}L${garis}L${X(v.length - 1)} ${bawah}Z" fill="#d9bd7226" stroke="none"/><path class="jejak" pathLength="1" d="M${garis}" stroke="#e8d193" stroke-width="2.2"/>`;
  if (y === tahunnya(S.t) && terekam(S.t)) { const d = urut(S.t); s += `<circle cx="${X(d)}" cy="${Yy(v[d])}" r="5.500" fill="#ee7420"/><text class="lb" x="${Math.min(X(d) + 10, W - 96)}" y="${Math.max(12, Yy(v[d]) + 4)}">${tgl(S.t, { day: "numeric", month: "short" })}: ${f(v[d])} kotak</text>`; }
  svg.setAttribute("viewBox", `0 0 ${W} 190`); svg.innerHTML = s;
  const puncak = Math.max(...ada), hari = utc(m.mulai) + v.indexOf(puncak) * HARI;
  svg.setAttribute("aria-label", `Jumlah kotak yang ada hotspot tiap hari di ${y}. Terbanyak ${f(puncak)} kotak pada ${tgl(hari)}`);
  $("b-baca").innerHTML = [["Hari terparah", tgl(hari, { day: "numeric", month: "short" })], ["Kotak di hari itu", f(puncak)], ["Rata-rata per hari", f(rata(ada))], ["Hari tanpa hotspot", f(ada.filter(q => !q).length)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("");
}

/* ---------- ketepatan di tahun yang sedang dilihat ---------- */
function ukurTepat(P, H, y) {
  const kunci = ["u", S.model, y].join(" "), c = simpanan[kunci] ||= (() => { const r = { tp: 0, fp: 0, fn: 0 }, N = meta.kotak, T = meta.tahun[y].terekam; for (let d = 0; d < meta.tahun[y].hari; d++) if (T[d] === "1") for (let i = d * N; i < (d + 1) * N; i++) { const g = golong(P[i], H[i], S.model, y); if (g) r[g]++; } return r; })();
  const tangkap = c.tp / (c.tp + c.fn), benar = c.tp / (c.tp + c.fp), L = Math.PI * 90, busur = "M20 110A90 90 0 0 1 200 110";
  $("b-ukur").innerHTML = `<div class="ukur"><svg viewBox="0 0 220 122" aria-hidden="true"><path d="${busur}" stroke="var(--isi)" stroke-width="18"/><path d="${busur}" stroke="var(--emas)" stroke-width="18" stroke-dasharray="${tangkap * L} ${L * 2}"/></svg><b data-n="">${pct(tangkap, 0)}</b><p>Kebakaran di ${y} yang ditandai ${S.model} sehari sebelumnya. Dari kotak yang ditandai, ${pct(benar, 0)} benar terbakar.</p></div>`;
}
function f1Ringkas() {
  if (!metrik) return;
  const V = metrik.versi[metrik.pengaturan.utama], pt = Object.entries(metrik.patokan).map(([n, m]) => [n, m.uji_2026.f1, 1]).sort((a, b) => b[1] - a[1])[0];
  const baris = [...Object.entries(V).map(([n, m]) => [n, rata((m.ulangan?.length > 1 ? m.ulangan : [m]).map(q => q.uji_2026.f1)), 0]).sort((a, b) => b[1] - a[1]), pt];
  $("b-f1").innerHTML = `<div class="f1">${baris.map(([n, v, p]) => `<div${p ? ' class="pt"' : ""}><span>${n}</span><b>${f(v, 3)}</b><span class="bl"><i style="width:${v * 100}%"></i></span></div>`).join("")}</div><p class="kecil">Nilai F1 di tahun 2026, dari 0 sampai 1. Makin tinggi makin baik. "${pt[0]}" adalah patokan tanpa model. Di masa uji Juli 2023 sampai 2025 nilai terbaiknya ${f(Math.max(...Object.values(V).map(m => m.f1)), 2)}.</p>`;
}
