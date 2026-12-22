"""Susun data menjadi contoh latih: 30 hari cuaca dan hotspot -> ada api besok atau tidak."""
from __future__ import annotations

import json

import numpy as np
import pandas as pd

from . import data_api, data_cuaca
from .konfigurasi import AKHIR_LATIH, JARAK, JENDELA, OLAHAN, RIWAYAT, VARIABEL

MULAI = "2017-12-01"


def olah(akhir_cuaca="2026-12-16", sipongi=False):
    """Simpan satu berkas ringkas: X [hari, kotak, 4 cuaca + 2 riwayat hotspot] dan jumlah hotspot n [hari, kotak]."""
    hari, c = data_cuaca.gabung(MULAI, akhir_cuaca)
    kotak = data_api.daftar_kotak()
    X = np.stack([c[v][:, kotak.iy, kotak.ix] for v in VARIABEL], -1)
    lengkap = np.isfinite(X).any((1, 2))              # hari yang cuacanya ada di sumber
    baik = np.isfinite(X[lengkap]).all((0, 2))        # kotak pesisir tanpa data darat dibuang
    kotak, X = kotak[baik].reset_index(drop=True), X[:, baik]
    d, ada = data_api.baca_sipongi() if sipongi else data_api.baca_firms()
    ny, nx = c["suhu"].shape[1:]
    grid = data_api.hitung(d, hari, ny, nx)
    # Hari tanpa satu pun hotspot se-Indonesia berarti satelitnya padam, bukan berarti tidak ada api
    terekam = np.isin(hari, pd.DatetimeIndex(ada))
    X = np.concatenate([X, data_api.riwayat(grid, terekam)[:, kotak.iy, kotak.ix]], -1)
    n = grid[:, kotak.iy, kotak.ix]
    OLAHAN.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(OLAHAN / "harian.npz", X=X, n=n, hari=hari.strftime("%Y-%m-%d").to_numpy(str), terekam=terekam)
    kotak.to_csv(OLAHAN / "kotak.csv", index=False)
    return X, n, hari, terekam, kotak


def muat():
    z = np.load(OLAHAN / "harian.npz")
    return z["X"], z["n"], pd.DatetimeIndex(z["hari"]), z["terekam"], pd.read_csv(OLAHAN / "kotak.csv")


def utuh(X):
    """True untuk hari yang 30 hari cuaca di belakangnya lengkap."""
    kosong = np.isnan(X[:, 0, 0]).astype(int)
    return np.convolve(kosong, np.ones(JENDELA, int))[: len(X)] == 0


def bagian(hari, terekam, X):
    """Indeks hari input (hari t). Targetnya hari t+JARAK, dan bagiannya ditentukan oleh hari target.

    latih    : Jan 2019 sampai Jun 2023
    validasi : 2018, untuk memilih kapan berhenti melatih dan ambang peluang
    uji      : Jul 2023 sampai akhir data, tidak pernah dilihat saat melatih
    """
    i = np.arange(JENDELA - 1, len(hari) - JARAK)
    i = i[terekam[i + JARAK] & terekam[i]]           # hari input dan targetnya sama-sama terekam satelit
    i = i[utuh(X)[i]]                                # 30 hari cuacanya lengkap
    t = hari[i + JARAK]
    akhir = pd.Timestamp(AKHIR_LATIH)
    return {"latih": i[(t >= "2019-01-01") & (t <= akhir)], "validasi": i[t.year == 2018], "uji": i[t > akhir]}


def jendela(X, i, k):
    """[contoh, 30 hari, variabel] untuk pasangan hari i dan kotak k."""
    lag = np.arange(-JENDELA + 1, 1)
    return X[np.asarray(i)[:, None] + lag, np.asarray(k)[:, None]]


def nama_ringkas(variabel):
    return [f"{v}_{r}" for v in variabel for r in ("hari_ini", "3hari", "7hari", "14hari", "30hari")] + ["hari_kering"]


def ringkas(W):
    """Untuk Random Forest: nilai hari ini, rata-rata 3/7/14/30 hari, dan lama tanpa hujan >= 1 mm."""
    kol = []
    for v in range(W.shape[2]):
        a = W[:, :, v]
        kol += [a[:, -1]] + [a[:, -h:].mean(1) for h in (3, 7, 14, 30)]
    hujan = W[:, ::-1, VARIABEL.index("hujan")] >= 1
    kering = np.where(hujan.any(1), hujan.argmax(1), W.shape[1])
    return np.column_stack(kol + [kering]).astype(np.float32)


if __name__ == "__main__":
    import sys

    X, n, hari, terekam, kotak = olah(sys.argv[1] if len(sys.argv) > 1 else "2026-12-16")
    print(X.shape, "kotak", len(kotak), "hari", hari[0].date(), "-", hari[-1].date())
    print(json.dumps({k: len(v) for k, v in bagian(hari, terekam, X).items()}))
