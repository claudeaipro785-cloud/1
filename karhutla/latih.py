"""Latih TCN, 1D CNN, dan Random Forest, lalu nilai di data uji.

    python -m karhutla.latih
"""
from __future__ import annotations

import copy
import json
import time

import joblib
import numpy as np
import torch
from sklearn.metrics import average_precision_score, confusion_matrix, roc_auc_score

from .fitur import bagian, jendela, muat, nama_ringkas, ringkas
from .konfigurasi import AKHIR_LATIH, BENIH, JARAK, JENDELA, KELUARAN, VERSI
from .model import JARINGAN, random_forest

NEGATIF_PER_POSITIF = 3
BENIH_ULANG = [42, 7, 2026]


def koreksi(p, sisa):
    """Kembalikan peluang ke skala asli setelah contoh 'tidak ada api' dikurangi saat melatih."""
    return p * sisa / (p * sisa + 1 - p)


def ambang_terbaik(y, p):
    """Ambang dengan F1 tertinggi di data validasi."""
    urut = np.argsort(-p)
    tp = np.cumsum(y[urut])
    f1 = 2 * tp / (np.arange(1, len(y) + 1) + y.sum())
    return float(p[urut][np.argmax(f1)])


def nilai(y, p, ambang):
    h = p >= ambang
    tn, fp, fn, tp = confusion_matrix(y, h, labels=[0, 1]).ravel()
    pr, rc = tp / max(tp + fp, 1), tp / max(tp + fn, 1)
    return {"akurasi": (tp + tn) / len(y), "precision": pr, "recall": rc, "f1": 2 * pr * rc / max(pr + rc, 1e-9),
            "pr_auc": average_precision_score(y, p) if len(np.unique(p)) > 2 else None,
            "roc_auc": roc_auc_score(y, p) if len(np.unique(p)) > 2 else None,
            "ambang": ambang, "tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)}


def tebak_jaringan(m, X, hari_i, n_kotak, mu, sd):
    m.eval()
    out = np.empty((len(hari_i), n_kotak), np.float32)
    with torch.no_grad():
        for a in range(0, len(hari_i), 16):
            ii, kk = np.meshgrid(hari_i[a : a + 16], np.arange(n_kotak), indexing="ij")
            W = torch.from_numpy((jendela(X, ii.ravel(), kk.ravel()) - mu) / sd)
            out[a : a + 16] = torch.sigmoid(m(W)).numpy().reshape(ii.shape)
    return out


def tebak_rf(m, X, hari_i, n_kotak):
    out = np.empty((len(hari_i), n_kotak), np.float32)
    for a in range(0, len(hari_i), 64):
        ii, kk = np.meshgrid(hari_i[a : a + 64], np.arange(n_kotak), indexing="ij")
        out[a : a + 64] = m.predict_proba(ringkas(jendela(X, ii.ravel(), kk.ravel())))[:, 1].reshape(ii.shape)
    return out


def latih_jaringan(kelas, benih, W, y, Xv, iv, yv, nk, mu, sd, epoch=12, sabar=3):
    torch.manual_seed(benih)
    g = np.random.default_rng(benih)
    m = kelas(W.shape[2])
    opt = torch.optim.AdamW(m.parameters(), lr=2e-3, weight_decay=1e-3)
    loss = torch.nn.BCEWithLogitsLoss()
    W, y = torch.from_numpy((W - mu) / sd), torch.from_numpy(y.astype(np.float32))
    terbaik, simpan, sejak, riwayat = -1, None, 0, []
    for ep in range(epoch):
        m.train()
        total = 0.0
        for idx in np.array_split(g.permutation(len(y)), max(1, len(y) // 2048)):
            opt.zero_grad()
            l = loss(m(W[idx]), y[idx])
            l.backward()
            opt.step()
            total += l.item() * len(idx)
        ap = average_precision_score(yv[::3].ravel(), tebak_jaringan(m, Xv, iv[::3], nk, mu, sd).ravel())   # tiap hari ketiga, cukup untuk memantau
        riwayat.append({"epoch": ep + 1, "loss": total / len(y), "pr_auc_validasi": ap})
        if ap > terbaik:
            terbaik, simpan, sejak = ap, copy.deepcopy(m.state_dict()), 0
        else:
            sejak += 1
            if sejak >= sabar:
                break
    m.load_state_dict(simpan)
    return m, riwayat


def berkas(nama, versi):
    return f"{nama.replace(' ', '_').lower()}_{versi}"


def main():
    torch.set_num_threads(2)
    KELUARAN.mkdir(exist_ok=True)
    X, n, hari, terekam, kotak = muat()
    X = X.astype(np.float32)
    y = (n > 0).astype(np.int8)
    B, nk = bagian(hari, terekam, X), len(kotak)
    target = {b: y[i + JARAK] for b, i in B.items()}
    yv, yu = target["validasi"].ravel(), target["uji"].ravel()

    # Contoh latih: semua kejadian api + beberapa kali lipat contoh tanpa api yang diambil acak
    g = np.random.default_rng(BENIH)
    pos = np.argwhere(target["latih"] == 1)
    neg = np.argwhere(target["latih"] == 0)
    pilih = g.choice(len(neg), min(len(neg), NEGATIF_PER_POSITIF * len(pos)), replace=False)
    sisa = len(pilih) / len(neg)
    pasang = np.vstack([pos, neg[pilih]])
    W6 = jendela(X, B["latih"][pasang[:, 0]], pasang[:, 1])
    yl = np.r_[np.ones(len(pos), np.int8), np.zeros(len(pilih), np.int8)]
    print("contoh latih", len(yl), "positif", len(pos), flush=True)

    ringkasan = {b: {"hari": len(i), "contoh": int(t.size), "ada_api": int(t.sum()), "persen": float(t.mean() * 100),
                     "dari": str(hari[i[0] + JARAK].date()), "sampai": str(hari[i[-1] + JARAK].date())}
                 for (b, i), t in zip(B.items(), target.values())}
    hasil, tebakan, latihan = {v: {} for v in VERSI}, {}, {}

    for versi, variabel in VERSI.items():
        nv = len(variabel)
        Xs, W = X[:, :, :nv], W6[:, :, :nv]
        mu, sd = W.mean((0, 1)), W.std((0, 1))
        ulangan = BENIH_ULANG if versi == "lengkap" else BENIH_ULANG[:1]

        def catat(nama, tebak, b, extra):
            pv, pu = (koreksi(tebak(B[s]), sisa) for s in ("validasi", "uji"))
            m = {**nilai(yu, pu.ravel(), ambang_terbaik(yv, pv.ravel())), **extra}
            print(versi, nama, b, {k: round(float(m[k]), 4) for k in ("akurasi", "precision", "recall", "f1", "pr_auc")}, round(extra["detik_latih"]), "dtk", flush=True)
            if versi == "lengkap" and b == BENIH_ULANG[0]:
                tebakan[nama] = pu
            return m

        for nama, kelas in JARINGAN.items():
            ulang = []
            for b in ulangan:
                t0 = time.time()
                m, r = latih_jaringan(kelas, b, W, yl, Xs, B["validasi"], target["validasi"], nk, mu, sd)
                ulang.append(catat(nama, lambda i: tebak_jaringan(m, Xs, i, nk, mu, sd), b, {"detik_latih": time.time() - t0, "epoch": len(r)}))
                if b == BENIH_ULANG[0]:
                    latihan[berkas(nama, versi)] = r
                    torch.save({"bobot": m.state_dict(), "mu": mu, "sd": sd, "sisa": sisa}, KELUARAN / f"{berkas(nama, versi)}.pt")
            hasil[versi][nama] = {**ulang[0], "parameter": sum(p.numel() for p in m.parameters()), "ulangan": ulang}

        F, ulang = ringkas(W), []
        for b in ulangan:
            t0 = time.time()
            m = random_forest(b).fit(F, yl)
            ulang.append(catat("Random Forest", lambda i: tebak_rf(m, Xs, i, nk), b, {"detik_latih": time.time() - t0}))
            if b == BENIH_ULANG[0]:
                joblib.dump({"model": m, "sisa": sisa}, KELUARAN / f"{berkas('Random Forest', versi)}.joblib", compress=3)
                penting = dict(sorted(zip(nama_ringkas(variabel), map(float, m.feature_importances_)), key=lambda x: -x[1]))
        hasil[versi]["Random Forest"] = {**ulang[0], "ulangan": ulang, "penting": penting}

    # Patokan sederhana. Model baru berguna kalau bisa mengalahkan ini.
    patokan = {"Sama seperti hari ini": nilai(yu, y[B["uji"]].ravel().astype(float), 0.5)}
    bulan = hari.month.to_numpy()
    klim = np.stack([target["latih"][bulan[B["latih"] + JARAK] == b].mean(0) for b in range(1, 13)])
    pv, pu = (klim[bulan[B[s] + JARAK] - 1] for s in ("validasi", "uji"))
    patokan["Rata-rata bulan yang sama"] = nilai(yu, pu.ravel(), ambang_terbaik(yv, pv.ravel()))
    patokan["Selalu menjawab tidak ada api"] = nilai(yu, np.zeros(len(yu)), 0.5)
    for k, v in patokan.items():
        print(k, {q: round(float(v[q]), 4) for q in ("akurasi", "precision", "recall", "f1")}, flush=True)

    np.savez_compressed(KELUARAN / "tebakan_uji.npz", hari=hari[B["uji"] + JARAK].strftime("%Y-%m-%d").to_numpy(str),
                        aktual=n[B["uji"] + JARAK], **{k.replace(" ", "_"): v for k, v in tebakan.items()})
    (KELUARAN / "metrik.json").write_text(json.dumps({
        "pengaturan": {"jendela_hari": JENDELA, "jarak_hari": JARAK, "variabel": VERSI, "akhir_latih": AKHIR_LATIH, "kotak": nk,
                       "negatif_per_positif": NEGATIF_PER_POSITIF, "benih": BENIH_ULANG},
        "data": ringkasan, "model": hasil["lengkap"], "cuaca_saja": hasil["cuaca"], "patokan": patokan, "latihan": latihan},
        indent=1, ensure_ascii=False, default=float))


if __name__ == "__main__":
    main()
