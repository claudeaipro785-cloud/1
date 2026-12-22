"""Latih TCN, 1D CNN, dan Random Forest dengan tiga susunan input, lalu nilai di dua masa uji.

    python -m karhutla.latih                 # semuanya, berurutan
    python -m karhutla.latih semua           # satu susunan saja, bisa dijalankan berbarengan
    python -m karhutla.latih rangkum         # gabungkan hasilnya ke keluaran/metrik.json
"""
from __future__ import annotations

import copy
import json
import os
import sys
import time

import joblib
import numpy as np
import torch
from sklearn.metrics import average_precision_score, confusion_matrix, roc_auc_score

from .fitur import bagian, jendela, muat, nama_ringkas, ringkas
from .konfigurasi import AKHIR_LATIH, BENIH, HIJAU, JARAK, JENDELA, KELUARAN, LAHAN, UTAMA, VERSI
from .model import JARINGAN, random_forest

NEGATIF_PER_POSITIF = 3
BENIH_ULANG = [42, 7, 2026]
UJI = ("uji", "uji_2026")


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


def isi(X, L, skala, i, k):
    """Masukan jaringan untuk pasangan hari i dan kotak k, sudah dinormalkan."""
    W = torch.from_numpy((jendela(X, i, k) - skala["mu"]) / skala["sd"])
    return W, None if L is None else torch.from_numpy((L[i, k] - skala["mu_l"]) / skala["sd_l"])


def tebak_jaringan(m, X, L, skala, hari_i, n_kotak):
    m.eval()
    out = np.empty((len(hari_i), n_kotak), np.float32)
    with torch.no_grad():
        for a in range(0, len(hari_i), 16):
            ii, kk = np.meshgrid(hari_i[a : a + 16], np.arange(n_kotak), indexing="ij")
            out[a : a + 16] = torch.sigmoid(m(*isi(X, L, skala, ii.ravel(), kk.ravel()))).numpy().reshape(ii.shape)
    return out


def tebak_rf(m, X, L, hari_i, n_kotak):
    out = np.empty((len(hari_i), n_kotak), np.float32)
    for a in range(0, len(hari_i), 64):
        ii, kk = np.meshgrid(hari_i[a : a + 64], np.arange(n_kotak), indexing="ij")
        i, k = ii.ravel(), kk.ravel()
        out[a : a + 64] = m.predict_proba(ringkas(jendela(X, i, k), None if L is None else L[i, k]))[:, 1].reshape(ii.shape)
    return out


def latih_jaringan(kelas, benih, X, L, skala, il, kl, y, iv, yv, nk, epoch=12, sabar=3):
    torch.manual_seed(benih)
    g = np.random.default_rng(benih)
    m = kelas(X.shape[2], 0 if L is None else L.shape[2])
    opt = torch.optim.AdamW(m.parameters(), lr=2e-3, weight_decay=1e-3)
    loss = torch.nn.BCEWithLogitsLoss()
    W, S = isi(X, L, skala, il, kl)
    y = torch.from_numpy(y.astype(np.float32))
    terbaik, simpan, sejak, riwayat = -1, None, 0, []
    for ep in range(epoch):
        m.train()
        total = 0.0
        for idx in np.array_split(g.permutation(len(y)), max(1, len(y) // 2048)):
            opt.zero_grad()
            l = loss(m(W[idx], None if S is None else S[idx]), y[idx])
            l.backward()
            opt.step()
            total += l.item() * len(idx)
        # Tiap hari ketiga, cukup untuk memantau
        ap = average_precision_score(yv[::3].ravel(), tebak_jaringan(m, X, L, skala, iv[::3], nk).ravel())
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


def siapkan():
    X, L, n, hari, terekam, kotak = muat()
    X, L = X.astype(np.float32), L.astype(np.float32)
    B = bagian(hari, terekam, X)
    target = {b: (n[i + JARAK] > 0).astype(np.int8) for b, i in B.items()}
    # Contoh latih: semua kejadian api + beberapa kali lipat contoh tanpa api yang diambil acak
    g = np.random.default_rng(BENIH)
    pos, neg = np.argwhere(target["latih"] == 1), np.argwhere(target["latih"] == 0)
    pilih = g.choice(len(neg), min(len(neg), NEGATIF_PER_POSITIF * len(pos)), replace=False)
    pasang = np.vstack([pos, neg[pilih]])
    contoh = B["latih"][pasang[:, 0]], pasang[:, 1], np.r_[np.ones(len(pos), np.int8), np.zeros(len(pilih), np.int8)]
    return X, L, n, hari, kotak, B, target, contoh, len(pilih) / len(neg)


def latih_versi(versi):
    torch.set_num_threads(int(os.environ.get("UTAS", 2)))
    KELUARAN.mkdir(exist_ok=True)
    X, L, n, hari, kotak, B, target, (il, kl, yl), sisa = siapkan()
    variabel, lahan = VERSI[versi]
    X, L, nk = X[:, :, : len(variabel)], L if lahan else None, len(kotak)
    W = jendela(X, il, kl)
    skala = {"mu": W.mean((0, 1)), "sd": W.std((0, 1))}
    if lahan:
        skala |= {"mu_l": L[il, kl].mean(0), "sd_l": L[il, kl].std(0)}
    print(versi, "contoh latih", len(yl), "positif", int(yl.sum()), flush=True)
    yv = target["validasi"].ravel()
    ulangan = BENIH_ULANG[:1] if versi == "cuaca" else BENIH_ULANG
    hasil, tebakan, latihan = {}, {}, {}

    def catat(nama, tebak, b, extra):
        p = {s: koreksi(tebak(B[s]), sisa) for s in ("validasi", *UJI)}
        amb = ambang_terbaik(yv, p["validasi"].ravel())
        m = {**nilai(target["uji"].ravel(), p["uji"].ravel(), amb), "uji_2026": nilai(target["uji_2026"].ravel(), p["uji_2026"].ravel(), amb),
             "pr_auc_validasi": average_precision_score(yv, p["validasi"].ravel()), **extra}
        print(versi, nama, b, "| validasi", round(m["pr_auc_validasi"], 4), *(
            f"| {j} " + " ".join(f"{k}={float(q[k]):.4f}" for k in ("akurasi", "precision", "recall", "f1", "pr_auc")) for j, q in (("uji", m), ("2026", m["uji_2026"]))),
            f"| {extra['detik_latih']:.0f} dtk", flush=True)
        if b == BENIH_ULANG[0]:
            tebakan.update({f"{nama.replace(' ', '_')}__{s}": p[s] for s in UJI})
        return m

    for nama, kelas in JARINGAN.items():
        ulang = []
        for b in ulangan:
            t0 = time.time()
            m, r = latih_jaringan(kelas, b, X, L, skala, il, kl, yl, B["validasi"], target["validasi"], nk)
            ulang.append(catat(nama, lambda i: tebak_jaringan(m, X, L, skala, i, nk), b, {"detik_latih": time.time() - t0, "epoch": len(r)}))
            if b == BENIH_ULANG[0]:
                latihan[berkas(nama, versi)] = r
                torch.save({"bobot": m.state_dict(), "skala": skala, "sisa": sisa}, KELUARAN / f"{berkas(nama, versi)}.pt")
        hasil[nama] = {**ulang[0], "parameter": sum(p.numel() for p in m.parameters()), "ulangan": ulang}

    F, ulang = ringkas(W, L[il, kl] if lahan else None), []
    del W
    for b in ulangan:
        t0 = time.time()
        m = random_forest(b).fit(F, yl)
        ulang.append(catat("Random Forest", lambda i: tebak_rf(m, X, L, i, nk), b, {"detik_latih": time.time() - t0}))
        if b == BENIH_ULANG[0]:
            joblib.dump({"model": m, "sisa": sisa}, KELUARAN / f"{berkas('Random Forest', versi)}.joblib", compress=3)
            penting = dict(sorted(zip(nama_ringkas(variabel, lahan), map(float, m.feature_importances_)), key=lambda x: -x[1]))
    hasil["Random Forest"] = {**ulang[0], "ulangan": ulang, "penting": penting}

    np.savez_compressed(KELUARAN / f"tebakan_{versi}.npz", **tebakan, **{f"hari__{s}": hari[B[s] + JARAK].strftime("%Y-%m-%d").to_numpy(str) for s in UJI})
    (KELUARAN / f"hasil_{versi}.json").write_text(json.dumps({"hasil": hasil, "latihan": latihan}, default=float))


def selisih(y, a, b, amb_a, amb_b, hari, ulang=1000):
    """Selisih F1 dua model dengan rentang 95%. Minggu diambil ulang secara utuh karena hari berdekatan mirip."""
    mg = np.unique(((hari - hari[0]).days // 7).to_numpy(), return_inverse=True)[1]
    h = []
    for p, amb in ((a, amb_a), (b, amb_b)):
        c = p >= amb
        h.append([np.bincount(mg, v.sum(1)) for v in (c & (y == 1), c & (y == 0), ~c & (y == 1))])
    h = np.array(h)                                   # [model, tp/fp/fn, minggu]
    f1 = lambda q: 2 * q[:, 0] / (2 * q[:, 0] + q[:, 1] + q[:, 2])
    g = np.random.default_rng(BENIH)
    s = [np.subtract(*f1(h[:, :, g.integers(0, h.shape[2], h.shape[2])].sum(2))) for _ in range(ulang)]
    return {"selisih_f1": float(np.subtract(*f1(h.sum(2)))), "rentang95": [float(v) for v in np.percentile(s, [2.5, 97.5])]}


def rangkum():
    X, L, n, hari, kotak, B, target, contoh, sisa = siapkan()
    H = {v: json.loads((KELUARAN / f"hasil_{v}.json").read_text()) for v in VERSI}
    T = {v: np.load(KELUARAN / f"tebakan_{v}.npz") for v in VERSI}
    data = {b: {"hari": len(i), "contoh": int(target[b].size), "ada_api": int(target[b].sum()), "persen": float(target[b].mean() * 100),
                "dari": str(hari[i[0] + JARAK].date()), "sampai": str(hari[i[-1] + JARAK].date())} for b, i in B.items()}

    # Patokan sederhana. Model baru berguna kalau bisa mengalahkan ini.
    y, bulan = (n > 0).astype(np.int8), hari.month.to_numpy()
    klim = np.stack([target["latih"][bulan[B["latih"] + JARAK] == b].mean(0) for b in range(1, 13)])
    pk = {s: klim[bulan[B[s] + JARAK] - 1].ravel() for s in ("validasi", *UJI)}
    amb = ambang_terbaik(target["validasi"].ravel(), pk["validasi"])
    dua = lambda f: {**f("uji"), "uji_2026": f("uji_2026")}
    patokan = {"Sama seperti hari ini": dua(lambda s: nilai(target[s].ravel(), y[B[s]].ravel().astype(float), 0.5)),
               "Rata-rata bulan yang sama": dua(lambda s: nilai(target[s].ravel(), pk[s], amb)),
               "Selalu menjawab tidak ada api": dua(lambda s: nilai(target[s].ravel(), np.zeros(target[s].size), 0.5))}

    # Apakah menambah lahan benar-benar menolong, dan apakah model mengalahkan patokan terbaik
    banding = {}
    for nama, m in H[UTAMA]["hasil"].items():
        k = nama.replace(" ", "_")
        banding[nama] = {s: {
            "lawan_tanpa_lahan": selisih(target[s], T["semua"][f"{k}__{s}"], T["tanpa_lahan"][f"{k}__{s}"], H["semua"]["hasil"][nama]["ambang"],
                                         H["tanpa_lahan"]["hasil"][nama]["ambang"], hari[B[s] + JARAK]),
            "lawan_sama_seperti_hari_ini": selisih(target[s], T[UTAMA][f"{k}__{s}"], y[B[s]].astype(float), m["ambang"], 0.5, hari[B[s] + JARAK])} for s in UJI}
    (KELUARAN / "metrik.json").write_text(json.dumps({
        "pengaturan": {"jendela_hari": JENDELA, "jarak_hari": JARAK, "versi": {k: {"deret": a, "lahan": LAHAN + HIJAU if b else []} for k, (a, b) in VERSI.items()},
                       "utama": UTAMA, "akhir_latih": AKHIR_LATIH, "kotak": len(kotak), "negatif_per_positif": NEGATIF_PER_POSITIF, "benih": BENIH_ULANG},
        "data": data, "versi": {v: h["hasil"] for v, h in H.items()}, "patokan": patokan, "banding": banding,
        "latihan": {k: r for h in H.values() for k, r in h["latihan"].items()}}, indent=1, ensure_ascii=False, default=float))
    rata = lambda m, *j: np.mean([(u[j[0]][j[1]] if len(j) > 1 else u[j[0]]) for u in m["ulangan"]])
    for v, h in H.items():
        for nama, m in h["hasil"].items():
            print(f"{v:12s} {nama:14s} validasi {rata(m, 'pr_auc_validasi'):.4f}  uji F1 {rata(m, 'f1'):.4f} AP {rata(m, 'pr_auc'):.4f}  2026 F1 {rata(m, 'uji_2026', 'f1'):.4f} AP {rata(m, 'uji_2026', 'pr_auc'):.4f}")
    for k, m in patokan.items():
        print(f"{k:30s} uji F1 {m['f1']:.4f}  2026 F1 {m['uji_2026']['f1']:.4f}")
    print(json.dumps(banding, indent=1))


if __name__ == "__main__":
    pilih = sys.argv[1:] or [*VERSI, "rangkum"]
    for v in pilih:
        rangkum() if v == "rangkum" else latih_versi(v)
