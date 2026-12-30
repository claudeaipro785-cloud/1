/* 8. PERINGATAN
   Lima lokasi paling rawan, peringatan suara, dan pesan yang bisa dibagikan ke Telegram.
   Kalimatnya disusun dari tebakan model untuk hari yang sedang dilihat. */

const pendek = nama => nama.replace(/^Kabupaten /, "");
const rangkai = a => a.length > 1 ? a.slice(0, -1).join(", ") + ", dan " + a.at(-1) : a[0];

// Kalimat yang dibacakan, sekitar 10 sampai 20 detik
function kalimatPeringatan(lokasi) {
  const t = hitungTingkat(kini.P)[2], rawan = lokasi.filter(l => l.tinggi);
  return `Peringatan dini kebakaran hutan Kalimantan untuk ${tgl(S.t)}. `
    + (t ? `Tingkat tinggi di ${f(t)} dari ${f(meta.kotak)} kotak. ${rawan.length > 1 ? "Paling banyak di" : "Letaknya di"} ${rangkai(rawan.map(l => pendek(l.nama)))}. ` : `Tidak ada kotak dengan tingkat tinggi. Peluang terbesar ada di ${rangkai(lokasi.slice(0, 3).map(l => pendek(l.nama)))}. `)
    + "Ini hasil riset, bukan peringatan resmi.";
}

function daftarLokasi(wadah, lokasi) {
  wadah.innerHTML = lokasi.map(l => {
    const w = l.tinggi ? "var(--merah)" : TINGKAT[tingkat(l.rata * 200)][2];
    return `<li><button data-k="${l.nama}"><b>${pendek(l.nama)}</b><span>${l.tinggi ? `${f(l.tinggi)} dari ${f(l.kotak)} kotak tinggi` : `rata-rata ${pct(l.rata, 0)}`}</span><span class="bl"><i style="width:${(l.tinggi ? l.tinggi / l.kotak : l.rata) * 100}%;background:${w}"></i></span></button></li>`;
  }).join("");
  wadah.onclick = e => { const k = e.target.closest("button")?.dataset.k; if (k) keLokasi(k); };
}
// Buka room Peta langsung di kabupaten itu
async function keLokasi(nama) { S.kotak = null; S.wilayah = await buatWilayah("k:" + nama).catch(() => null); bukaRoom("peta"); }

/* ---------- isi room ---------- */
async function isiPeringatan() {
  const hari = S.t, lokasi = lokasiRawan(kini.P, await kabupaten()); if (hari !== S.t) return;
  const teks = kalimatPeringatan(lokasi), c = hitungTingkat(kini.P);
  if ($("w-teks").dataset.isi !== teks) { diam(); $("w-teks").dataset.isi = teks; $("w-teks").innerHTML = teks.split(" ").map(k => `<span>${k}</span>`).join(" "); }
  $("w-tanggal").value = iso(S.t); $("w-model").value = S.model;
  $("w-ketlokasi").textContent = `Menurut ${S.model}: ${f(c[2])} kotak tinggi, ${f(c[1])} sedang, ${f(c[0])} rendah. Tekan satu lokasi untuk membuka petanya.`;
  daftarLokasi($("w-lokasi").querySelector(".lokasi"), lokasi);

  const link = new URL(`${location.pathname}?tgl=${iso(S.t)}&model=${meta.model[S.model]}#peringatan`, location.href).href;
  const pesan = `Peringatan dini kebakaran hutan Kalimantan\n${tgl(S.t)}\n\n${lokasi.map((l, i) => `${i + 1}. ${pendek(l.nama)}: ${l.tinggi ? `${f(l.tinggi)} dari ${f(l.kotak)} kotak tingkat tinggi` : `peluang rata-rata ${pct(l.rata, 0)}`}`).join("\n")}\n\nHasil riset, bukan peringatan resmi. Cek juga SiPongi dan BMKG.`;
  $("w-isipesan").textContent = pesan + "\n" + link;
  $("w-kirim").href = "https://t.me/share/url?url=" + encodeURIComponent(link) + "&text=" + encodeURIComponent(pesan);
  $("w-salin").onclick = () => salinTeks(pesan + "\n" + link, "Pesan disalin");
  $("w-akhir").textContent = tgl(akhir());

  // Bukti tiap tingkat, dihitung dari kedua masa uji dan ketiga model
  $("w-arti").innerHTML = `<div class="arti">${TINGKAT.map(([n, , w], i) => { const [a, b] = ringkas.tingkat[i].map(v => f(v * 100)); return `<div><i style="background:${i === 2 ? "var(--merah)" : w}"></i><b>${n}</b><span>Peluang ${["di bawah 20%", "20 sampai 50%", "50% ke atas"][i]}. Dari 100 kotak seperti ini, ${a} sampai ${b} benar terbakar.</span></div>`; }).reverse().join("")}</div><p class="kecil">Dihitung dari dua masa uji dan ketiga model. Batas tingkatnya masih usulan.</p>`;
}

/* ---------- suara ----------
   Memakai suara bawaan perangkat, jadi tidak perlu server. Browser melarang suara menyala sendiri, jadi harus ada tombolnya. */
let bicara = null, gerakOmbak = 0;                           // bicara = daftar kalimat yang sedang dibacakan
const suaraIndonesia = () => window.speechSynthesis?.getVoices().find(v => /^(id|in)([-_]|$)/i.test(v.lang));
function tombolSuara(nyala) {
  for (const b of document.querySelectorAll(".suara")) { b.querySelector("use").setAttribute("href", nyala ? "#g-henti" : "#g-suara"); b.querySelector("span").textContent = nyala ? "Hentikan suara" : "Dengarkan peringatan"; }
}
function diam() {
  if (!bicara) return;
  bicara = null; speechSynthesis.cancel(); tombolSuara(false); $("w-teks").classList.remove("baca"); cancelAnimationFrame(gerakOmbak); ombak(0);
}
const gagalBicara = pesan => {
  diam(); $("w-ketsuara").textContent = pesan + " Teksnya tetap bisa dibaca di atas.";
  if (S.room !== "peringatan") kabari(pesan + " Teksnya tetap bisa dibaca di room Peringatan.", "Buka", () => bukaRoom("peringatan"));
};

async function bacakan() {
  if (bicara) return diam();
  const s = window.speechSynthesis; if (!s) return gagalBicara("Browser ini tidak punya fitur suara.");
  const teks = kalimatPeringatan(lokasiRawan(kini.P, await kabupaten().catch(() => []))), v = suaraIndonesia();
  // Dibacakan per kalimat, karena Chrome suka berhenti sendiri kalau satu kalimatnya terlalu panjang
  let huruf = 0; const daftar = teks.split(/(?<=\.) /).map(k => { const u = new SpeechSynthesisUtterance(k); u.lang = "id-ID"; if (v) u.voice = v; u.dari = huruf; huruf += k.length + 1; return u; });
  bicara = daftar; let mulaiBunyi = false;
  const tandai = sampai => { const ke = teks.slice(0, sampai).split(" ").length; $("w-teks").classList.add("baca"); $("w-teks").querySelectorAll("span").forEach((k, i) => k.classList.toggle("sudah", i < ke)); };
  daftar.forEach((u, n) => {
    u.onstart = () => { mulaiBunyi = true; if (bicara === daftar) tandai(u.dari); };
    u.onboundary = e => { if (bicara === daftar) tandai(u.dari + e.charIndex); };
    u.onend = () => { if (bicara === daftar && n === daftar.length - 1) diam(); };
    u.onerror = e => { if (bicara === daftar && !/cancel|interrupt/.test(e.error)) gagalBicara("Suara tidak bisa diputar di perangkat ini."); };
  });
  tombolSuara(true); s.cancel(); daftar.forEach(u => s.speak(u));
  setTimeout(() => { if (bicara === daftar && !mulaiBunyi) gagalBicara("Suara tidak mulai. Perangkat ini mungkin belum punya suara bahasa Indonesia."); }, 5000);
  $("w-ketsuara").textContent = v ? "" : "Perangkat ini belum punya suara bahasa Indonesia, jadi logatnya bisa terdengar asing. Suaranya bisa dipasang lewat pengaturan Text to Speech.";
  const awal = performance.now(), jalan = w => { if (bicara !== daftar) return; ombak((w - awal) / 1000); gerakOmbak = requestAnimationFrame(jalan); };
  gerakOmbak = requestAnimationFrame(jalan);
}
// Gelombang emas di kartu suara. Diam kalau t = 0
function ombak(t) {
  const c = $("w-ombak"), W = c.clientWidth, H = c.clientHeight; if (!W) return;
  const k = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(W * k)) { c.width = W * k; c.height = H * k; }
  const g = c.getContext("2d"); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.lineWidth = 2.2; g.lineCap = "round";
  for (const [warna, kuat, laju, rapat] of [["#5a4d2c", .55, 2.1, .021], ["#a58b4c", .8, 3.4, .031], ["#e8d193", 1, 5.2, .044]]) {
    g.strokeStyle = warna; g.beginPath();
    for (let x = 0; x <= W; x += 3) {
      const tepi = Math.sin(Math.PI * x / W) ** 1.6, besar = t ? .35 + .65 * Math.abs(Math.sin(t * 3.1) * Math.sin(t * 1.7 + kuat)) : .22;
      g[x ? "lineTo" : "moveTo"](x, H / 2 + Math.sin(x * rapat + t * laju + kuat * 4) * tepi * besar * kuat * H * .44);
    }
    g.stroke();
  }
}
