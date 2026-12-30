/* 4. WAKTU
   Tanggal, tombol Putar, dan garis waktu satu tahun. */

const ke = t => { S.t = batasi(t); return gambar(); };

function putarHenti() {
  if (S.putar) return hentikan(true);
  if (S.t >= akhir()) S.t = utc(meta.tahun[tahunnya(S.t)].mulai);
  $("main").textContent = "Berhenti";
  const langkah = async () => { if (!S.putar) return; if (S.t >= akhir()) return hentikan(true); await ke(S.t + HARI); if (S.putar) S.putar = setTimeout(langkah, 240); };
  S.putar = setTimeout(langkah, 60);
}
function hentikan(simpan) {
  clearTimeout(S.putar); S.putar = 0; $("main").textContent = "Putar"; if (simpan) simpanAlamat();
}

// Jumlah kotak per hari: [ada hotspot, ditandai model] di wilayah yang dipilih
function hitungHarian(p, h, model, y) {
  const kunci = ["g", model, y, S.wilayah?.kunci].join(" ");
  return simpanan[kunci] ||= Array.from({ length: meta.tahun[y].hari }, (_, d) => {
    let api = 0, tanda = 0; const o = d * meta.kotak;
    for (let i = 0; i < meta.kotak; i++) if (diWilayah(i)) { api += h[o + i] > 0; tanda += ditandai(p[o + i], model, y); }
    return [api, tanda];
  });
}

let kunciGaris = "";
async function garisWaktu() {
  const y = tahunnya(S.t), m = meta.tahun[y], [p, h, pb] = await Promise.all([peluang(S.model, y), hotspot(y), S.banding ? peluang(S.banding, y) : null]);
  if (tahunnya(S.t) !== y) return;
  const A = hitungHarian(p, h, S.model, y), B = pb && hitungHarian(pb, h, S.banding, y);
  const svg = $("garis"), W = svg.clientWidth || 800, T = 64;
  const janSatu = Date.UTC(+y, 0, 1), nHari = (Date.UTC(+y + 1, 0, 1) - janSatu) / HARI, geser = (utc(m.mulai) - janSatu) / HARI, X = d => (d + geser) / nHari * W, w = W / nHari;

  // Batang dan garis hanya digambar ulang kalau isinya berubah. Pindah hari cukup menggeser penandanya.
  const kunci = [y, S.model, S.banding, S.wilayah?.kunci, W].join(" ");
  if (kunci !== kunciGaris) {
    kunciGaris = kunci;
    const mx = Math.max(4, ...A.flat(), ...(B ? B.map(q => q[1]) : [])), Y = v => T - v / mx * 56;
    const jalur = (D, warna, putus) => `<path d="M${D.map(([, q], d) => (X(d) + w / 2).toFixed(1) + " " + Y(q).toFixed(1)).join("L")}" fill="none" stroke="${warna}" stroke-width="2" stroke-linejoin="round"${putus ? ' stroke-dasharray="5 3"' : ""}/>`;
    let s = `<line x2="${W}" y1="${T + .5}" y2="${T + .5}" stroke="var(--garis)"/>`;
    for (let b = 0; b < 12; b++) s += `<text x="${(Date.UTC(+y, b, 1) - janSatu) / HARI * w + 2}" y="80">${tgl(Date.UTC(+y, b, 1), { month: "short" })}</text>`;
    s += A.map(([q], d) => q ? `<rect x="${X(d).toFixed(1)}" width="${Math.max(.8, w - .4).toFixed(1)}" y="${Y(q).toFixed(1)}" height="${(T - Y(q)).toFixed(1)}" fill="var(--batang)"/>` : "").join("");
    s += jalur(A, "var(--modelA)") + (B ? jalur(B, "var(--modelB)", true) : "");
    svg.setAttribute("viewBox", `0 0 ${W} 84`);
    svg.innerHTML = s + `<g id="jarum"><line y1="0" y2="${T + 4}" stroke="var(--ink)" stroke-width="2"/><circle cy="5" r="5" fill="var(--ink)"/></g>`;
  }
  const d = urut(S.t);
  $("jarum").setAttribute("transform", `translate(${X(d) + w / 2} 0)`);
  svg.setAttribute("aria-valuemin", 0); svg.setAttribute("aria-valuemax", m.hari - 1); svg.setAttribute("aria-valuenow", d); svg.setAttribute("aria-valuetext", tgl(S.t));
  const kt = (warna, teks) => `<span><i style="background:${warna}"></i>${teks}</span>`;
  $("ketgaris").innerHTML = kt("var(--batang)", `Ada hotspot${terekam(S.t) ? ": " + f(A[d][0]) : ""}`) + kt("var(--modelA)", `${B ? "" : "Ditandai "}${S.model}: ${f(A[d][1])}`) + (B ? kt("var(--modelB)", `${S.banding}: ${f(B[d][1])}`) : "");

  const dariLayar = e => { const r = svg.getBoundingClientRect(); return Math.min(m.hari - 1, Math.max(0, Math.round((e.clientX - r.left) / r.width * nHari - geser - .5))); };
  const pindah = e => { const t = utc(m.mulai) + dariLayar(e) * HARI; if (t !== S.t) ke(t); };
  svg.onpointerdown = e => { hentikan(); svg.setPointerCapture(e.pointerId); pindah(e); };
  svg.onpointermove = e => e.buttons && pindah(e);
  svg.onkeydown = e => { const g = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 30, PageDown: -30 }[e.key]; if (g) { e.preventDefault(); ke(S.t + g * HARI); } };
}
