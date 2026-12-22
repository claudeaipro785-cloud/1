"""Tulis hasil model ke docs/web/data supaya bisa dibaca web, Streamlit, dan QGIS.

    python -m karhutla.ekspor
"""
from __future__ import annotations

import base64
import json

import joblib
import numpy as np
import pandas as pd
import torch

from . import data_web
from .fitur import muat
from .konfigurasi import AKHIR_LATIH, AKHIR_UJI, BATAS, JARAK, JENDELA, KELUARAN, LAHAN, SATUAN, UTAMA, VARIABEL, VERSI, WEB
from .latih import berkas, koreksi, tebak_jaringan, tebak_rf
from .model import JARINGAN

RENTANG = {"suhu": (15, 45), "hujan": (0, 100), "rh": (30, 100), "tanah": (0, 0.6)}
LANGKAH_NDVI = 8                         # NDVI 16 harian berubah pelan, jadi cukup disimpan tiap 8 hari
KODE = {"TCN": "tcn", "1D CNN": "cnn", "Random Forest": "rf"}


def tulis(nama, isi):
    (WEB / nama).write_text(json.dumps(isi, ensure_ascii=False, separators=(",", ":")))


def b64(a):
    return base64.b64encode(a.astype(np.uint8).tobytes()).decode()


def main():
    torch.set_num_threads(2)
    WEB.mkdir(parents=True, exist_ok=True)
    for p in WEB.glob("*.json"):
        p.unlink()
    X, L, n, hari, terekam, kotak = muat()
    X, L, nk = X.astype(np.float32), L.astype(np.float32), len(kotak)
    i = np.arange(JENDELA - 1, len(hari))
    t = hari[i] + pd.Timedelta(days=JARAK)
    i, t = i[t > pd.Timestamp(AKHIR_LATIH)], t[t > pd.Timestamp(AKHIR_LATIH)]

    M = json.loads((KELUARAN / "metrik.json").read_text())
    variabel, lahan = VERSI[UTAMA]
    Xs, Ls, P = X[:, :, : len(variabel)], L if lahan else None, {}
    for nama, kelas in JARINGAN.items():
        z = torch.load(KELUARAN / f"{berkas(nama, UTAMA)}.pt", weights_only=False)
        m = kelas(len(variabel), L.shape[2] if lahan else 0)
        m.load_state_dict(z["bobot"])
        P[nama] = koreksi(tebak_jaringan(m, Xs, Ls, z["skala"], i, nk), z["sisa"])
    z = joblib.load(KELUARAN / f"{berkas('Random Forest', UTAMA)}.joblib")
    P["Random Forest"] = koreksi(tebak_rf(z["model"], Xs, Ls, i, nk), z["sisa"])

    # Bandingkan dengan tebakan saat penilaian, supaya web dan tabel metrik pasti dari model yang sama
    u = np.load(KELUARAN / f"tebakan_{UTAMA}.npz")
    for s in ("uji", "uji_2026"):
        ke = pd.DatetimeIndex(t).get_indexer(pd.DatetimeIndex(u[f"hari__{s}"]))
        for nama in P:
            assert np.allclose(P[nama][ke], u[f"{nama.replace(' ', '_')}__{s}"], atol=1e-4), (nama, s)

    ket = pd.Series(terekam, hari).reindex(t, fill_value=False).to_numpy()
    asli = pd.DataFrame(n, hari).reindex(t, fill_value=0).to_numpy()
    tahun = {}
    for y in sorted(set(t.year)):
        q = t.year == y
        tahun[str(y)] = {"mulai": str(t[q][0].date()), "hari": int(q.sum()), "uji": "uji" if y <= int(AKHIR_UJI[:4]) else "uji_2026",
                         "ambang": {k: M["versi"][UTAMA][k]["ambang"] for k in KODE}, "terekam": "".join("1" if v else "0" for v in ket[q])}
        for nama, k in KODE.items():
            tulis(f"peluang_{k}_{y}.json", {"b64": b64(np.round(P[nama][q] * 200))})       # langkah 0,5%
        tulis(f"hotspot_{y}.json", {"b64": b64(np.minimum(asli[q], 255))})
        # Cuaca disimpan per hari input; hari pertama mundur 30 hari supaya grafiknya utuh
        a = max(0, np.flatnonzero(hari == t[q][0])[0] - JENDELA - JARAK + 1) if (hari == t[q][0]).any() else 0
        b = np.flatnonzero(hari <= t[q][-1])[-1] + 1
        C = X[a:b]
        data_web.tulis_cuaca(y, str(hari[a].date()), {
            v: np.round((np.clip(C[:, :, j], *RENTANG[v]) - RENTANG[v][0]) / (RENTANG[v][1] - RENTANG[v][0]) * 255)
            for j, v in enumerate(VARIABEL)})

        k = i[q][::LANGKAH_NDVI]
        tulis(f"ndvi_{y}.json", {"b64": b64(np.round(np.clip(L[k, :, len(LAHAN)], 0, 1) * 250)),
                                 "selisih": b64(np.round(np.clip(L[k, :, len(LAHAN) + 1], -.5, .5) * 250 + 125))})

    tulis("metrik.json", {k: M[k] for k in ("pengaturan", "data", "versi", "patokan", "banding")})
    tulis("meta.json", {"model": KODE, "tahun": tahun, "variabel": {v: {"satuan": SATUAN[v], "rentang": RENTANG[v]} for v in VARIABEL},
                        "kotak": nk, "sisi": 0.25, "langkah_ndvi": LANGKAH_NDVI, "akhir_hotspot": str(hari[terekam][-1].date()), "akhir_cuaca": str(hari[-1].date())})
    tulis("kotak.json", {"lat": kotak.lat.tolist(), "lon": kotak.lon.tolist(), "provinsi": kotak.provinsi.tolist(),
                         "lahan": {k: (kotak[k] * 100).round().astype(int).tolist() for k in LAHAN}})
    tulis("provinsi.json", json.loads(BATAS.read_text()))
    data_web.main()
    print({p.name: p.stat().st_size // 1000 for p in sorted(WEB.glob("*.json"))})


if __name__ == "__main__":
    main()
