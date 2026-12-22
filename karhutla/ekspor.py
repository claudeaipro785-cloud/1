"""Tulis hasil model ke docs/data supaya bisa dibaca web, Streamlit, dan QGIS.

    python -m karhutla.ekspor
"""
from __future__ import annotations

import base64
import json

import joblib
import numpy as np
import pandas as pd
import torch

from .fitur import muat
from .konfigurasi import AKHIR_LATIH, BATAS, JARAK, JENDELA, KELUARAN, SATUAN, VARIABEL, VERSI, WEB
from .latih import berkas, koreksi, tebak_jaringan, tebak_rf
from .model import JARINGAN

RENTANG = {"suhu": (15, 45), "hujan": (0, 100), "rh": (30, 100), "tanah": (0, 0.6)}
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
    X, n, hari, terekam, kotak = muat()
    X, nk = X.astype(np.float32), len(kotak)
    i = np.arange(JENDELA - 1, len(hari))
    t = hari[i] + pd.Timedelta(days=JARAK)
    i, t = i[t > pd.Timestamp(AKHIR_LATIH)], t[t > pd.Timestamp(AKHIR_LATIH)]

    # Tahun yang arsip hotspotnya sudah ada memakai model lengkap, sisanya model cuaca saja
    M = json.loads((KELUARAN / "metrik.json").read_text())
    akhir_hotspot = hari[terekam][-1]
    P = {nama: np.empty((len(i), nk), np.float32) for nama in KODE}
    for versi, variabel in VERSI.items():
        q = np.flatnonzero((t.year <= akhir_hotspot.year) == (versi == "lengkap"))
        Xs = X[:, :, : len(variabel)]
        for nama, kelas in JARINGAN.items():
            z = torch.load(KELUARAN / f"{berkas(nama, versi)}.pt", weights_only=False)
            m = kelas(len(variabel))
            m.load_state_dict(z["bobot"])
            P[nama][q] = koreksi(tebak_jaringan(m, Xs, i[q], nk, z["mu"], z["sd"]), z["sisa"])
        z = joblib.load(KELUARAN / f"{berkas('Random Forest', versi)}.joblib")
        P["Random Forest"][q] = koreksi(tebak_rf(z["model"], Xs, i[q], nk), z["sisa"])

    # Bandingkan dengan tebakan saat penilaian, supaya web dan tabel metrik pasti dari model yang sama
    u = np.load(KELUARAN / "tebakan_uji.npz")
    ke = pd.DatetimeIndex(t).get_indexer(pd.DatetimeIndex(u["hari"]))
    for nama in P:
        assert np.allclose(P[nama][ke], u[nama.replace(" ", "_")], atol=1e-4), nama

    ket = pd.Series(terekam, hari).reindex(t, fill_value=False).to_numpy()
    asli = pd.DataFrame(n, hari).reindex(t, fill_value=0).to_numpy()
    tahun = {}
    for y in sorted(set(t.year)):
        q = t.year == y
        versi = "lengkap" if y <= akhir_hotspot.year else "cuaca"
        asal = M["model"] if versi == "lengkap" else M["cuaca_saja"]
        tahun[str(y)] = {"mulai": str(t[q][0].date()), "hari": int(q.sum()), "versi": versi, "ambang": {k: asal[k]["ambang"] for k in KODE},
                         "terekam": "".join("1" if v else "0" for v in ket[q])}
        for nama, k in KODE.items():
            tulis(f"peluang_{k}_{y}.json", {"b64": b64(np.round(P[nama][q] * 200))})       # langkah 0,5%
        tulis(f"hotspot_{y}.json", {"b64": b64(np.minimum(asli[q], 255))})
        # Cuaca disimpan per hari input; hari pertama mundur 30 hari supaya grafiknya utuh
        a = max(0, np.flatnonzero(hari == t[q][0])[0] - JENDELA - JARAK + 1) if (hari == t[q][0]).any() else 0
        b = np.flatnonzero(hari <= t[q][-1])[-1] + 1
        C = X[a:b]
        tulis(f"cuaca_{y}.json", {"mulai": str(hari[a].date()), "hari": len(C), "b64": {
            v: b64(np.round((np.clip(C[:, :, j], *RENTANG[v]) - RENTANG[v][0]) / (RENTANG[v][1] - RENTANG[v][0]) * 255))
            for j, v in enumerate(VARIABEL)}})

    tulis("metrik.json", {k: M[k] for k in ("pengaturan", "data", "model", "cuaca_saja", "patokan")})
    tulis("meta.json", {"model": KODE, "tahun": tahun, "variabel": {v: {"satuan": SATUAN[v], "rentang": RENTANG[v]} for v in VARIABEL},
                        "kotak": nk, "sisi": 0.25, "akhir_hotspot": str(akhir_hotspot.date()), "akhir_cuaca": str(hari[-1].date())})
    tulis("kotak.json", {"lat": kotak.lat.tolist(), "lon": kotak.lon.tolist(), "provinsi": kotak.provinsi.tolist()})
    tulis("provinsi.json", json.loads(BATAS.read_text()))
    print({p.name: p.stat().st_size // 1000 for p in sorted(WEB.glob("*.json"))})


if __name__ == "__main__":
    main()
