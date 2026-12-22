"""Ambil kejadian kebakaran (hotspot) harian dan hitung per kotak.

Sumber bawaan: arsip VIIRS S-NPP 375 m dari NASA FIRMS, per negara per tahun, tanpa akun.
SiPongi memakai satelit yang sama. Kalau tim sudah mengunduh CSV SiPongi, taruh di
data/mentah/sipongi/*.csv lalu jalankan dengan --sipongi.

    python -m karhutla.data_api
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd
import requests

from .konfigurasi import BATAS, LAT, LON, MENTAH, SISI, TAHUN

URL = "https://firms.modaps.eosdis.nasa.gov/data/country/viirs-snpp/{y}/viirs-snpp_{y}_Indonesia.csv"


def unduh():
    for y in TAHUN:
        p = MENTAH / "hotspot" / f"viirs_{y}.csv"
        if p.exists():
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        r = requests.get(URL.format(y=y), timeout=300)
        r.raise_for_status()
        p.write_bytes(r.content)
        print(p.name, len(r.content) // 1000, "KB", flush=True)


def baca_firms():
    """Hanya kebakaran vegetasi (type 0) dengan tingkat kepercayaan nominal atau tinggi."""
    kolom = ["latitude", "longitude", "acq_date", "confidence", "type"]
    d = pd.concat([pd.read_csv(MENTAH / "hotspot" / f"viirs_{y}.csv", usecols=kolom) for y in TAHUN])
    semua = pd.to_datetime(d.acq_date).drop_duplicates()
    d = d[(d.type == 0) & d.confidence.isin(["n", "h"])]
    return d.rename(columns={"latitude": "lat", "longitude": "lon", "acq_date": "tanggal"}), semua


def baca_sipongi():
    """CSV SiPongi: kolom lintang, bujur, dan tanggal dikenali dari namanya."""
    out = []
    for p in sorted((MENTAH / "sipongi").glob("*.csv")):
        d = pd.read_csv(p)
        cari = lambda *n: next(c for c in d.columns if any(k in c.lower() for k in n))
        out.append(pd.DataFrame({"lat": d[cari("lat", "lintang")], "lon": d[cari("lon", "bujur")],
                                 "tanggal": pd.to_datetime(d[cari("tanggal", "date")], dayfirst=True).dt.strftime("%Y-%m-%d")}))
    d = pd.concat(out)
    return d, pd.to_datetime(d.tanggal).drop_duplicates()


def _di_dalam(x, y, cincin):
    masuk, j = False, len(cincin) - 1
    for i in range(len(cincin)):
        (xi, yi), (xj, yj) = cincin[i], cincin[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            masuk = not masuk
        j = i
    return masuk


def daftar_kotak():
    """Kotak yang titik tengahnya ada di lima provinsi Kalimantan."""
    fitur = json.loads(BATAS.read_text())["features"]
    baris = []
    for iy, lat in enumerate(np.arange(LAT[0], LAT[1] + 1e-9, SISI)):
        for ix, lon in enumerate(np.arange(LON[0], LON[1] + 1e-9, SISI)):
            for f in fitur:
                g = f["geometry"]
                poli = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
                if any(_di_dalam(lon, lat, p[0]) and not any(_di_dalam(lon, lat, h) for h in p[1:]) for p in poli):
                    baris.append((iy, ix, round(lat, 3), round(lon, 3), f["properties"]["nama"]))
                    break
    return pd.DataFrame(baris, columns=["iy", "ix", "lat", "lon", "provinsi"])


def hitung(d, hari, ny, nx):
    """Jumlah hotspot per hari per kotak."""
    iy = np.floor((d.lat.to_numpy() - LAT[0]) / SISI + 0.5).astype(int)
    ix = np.floor((d.lon.to_numpy() - LON[0]) / SISI + 0.5).astype(int)
    ih = pd.DatetimeIndex(hari).get_indexer(pd.to_datetime(d.tanggal))
    ok = (iy >= 0) & (iy < ny) & (ix >= 0) & (ix < nx) & (ih >= 0)
    n = np.zeros((len(hari), ny, nx), np.int32)
    np.add.at(n, (ih[ok], iy[ok], ix[ok]), 1)
    return n


def riwayat(n, terekam):
    """Hotspot di kotak sendiri dan 8 tetangganya. Hari tanpa rekaman memakai hari terakhir yang ada."""
    n = n.copy()
    for i in range(1, len(n)):
        if not terekam[i]:
            n[i] = n[i - 1]
    p = np.pad(n, ((0, 0), (1, 1), (1, 1)))
    ny, nx = n.shape[1:]
    sekitar = sum(p[:, 1 + a : 1 + a + ny, 1 + b : 1 + b + nx] for a in (-1, 0, 1) for b in (-1, 0, 1)) - n
    return np.log1p(np.stack([n, sekitar], -1)).astype(np.float32)


if __name__ == "__main__":
    if "--sipongi" not in sys.argv:
        unduh()
