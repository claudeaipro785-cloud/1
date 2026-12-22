"""Kejadian kebakaran (hotspot) harian, dihitung per kotak.

2017 sampai 2025 : arsip VIIRS S-NPP 375 m dari NASA FIRMS (arsip akhir, satu satelit yang sama sepanjang tahun)
2026             : S-NPP yang sama dari SiPongi, karena arsip tahunan FIRMS untuk 2026 belum terbit.
                   Hari S-NPP padam diisi NOAA-20 dari SiPongi

    python -m karhutla.data_api          # unduh FIRMS dan cetak ringkasannya
    python -m karhutla.data_api banding  # bandingkan SiPongi dengan FIRMS di tahun yang sama-sama ada
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd
import requests

from .konfigurasi import BATAS, KELUARAN, LAT, LON, MENTAH, SISI, TAHUN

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


def baca_sipongi(satelit="NASA-SNPP", mulai="2018-01-01"):
    """Hotspot SiPongi dari satu satelit. Tanggalnya diubah ke UTC supaya sama dengan FIRMS dan ERA5."""
    d = pd.concat([pd.read_csv(p, dtype={"waktu": str}, usecols=["tanggal", "waktu", "satelit", "kepercayaan", "lat", "lon"])
                   for p in sorted((MENTAH / "sipongi").glob("*.csv"))])
    d = d[(d.tanggal >= mulai)]
    jam = d.waktu.str.strip().str.extract(r"(\d+:\d+)\s*(\w+)?")
    beda = jam[1].map({"WIB": 7, "WITA": 8, "WIT": 9}).fillna(7)
    utc = pd.to_datetime(d.tanggal + " " + jam[0]) - pd.to_timedelta(beda, "h")
    d = d.assign(tanggal=utc.dt.strftime("%Y-%m-%d"), satelit=d.satelit.str.strip(), kepercayaan=d.kepercayaan.str.strip().str.lower())
    return d[d.kepercayaan.isin(["medium", "high"]) & (d.satelit == satelit)].drop_duplicates(["tanggal", "waktu", "lat", "lon"])


def semua_hotspot(hari, ny, nx):
    """Jumlah hotspot per hari per kotak, dan tanda hari yang direkam satelit."""
    firms, ada = baca_firms()
    batas = f"{max(TAHUN) + 1}-01-01"
    n = hitung(firms, hari, ny, nx)
    # Hari tanpa satu pun hotspot se-Indonesia berarti satelitnya padam, bukan berarti tidak ada api
    terekam = np.isin(hari, pd.DatetimeIndex(ada))
    baru = np.asarray(hari >= batas)
    if baru.any() and list((MENTAH / "sipongi").glob("*.csv")):
        a, b = (hitung(baca_sipongi(s, batas), hari, ny, nx) for s in ("NASA-SNPP", "NASA-NOAA20"))
        # Di 2026 S-NPP beberapa kali padam dan berhenti sejak 2 November. Hari itu diisi NOAA-20, yang sensornya sama
        padam = (a.sum((1, 2)) == 0) & (b.sum((1, 2)) >= 10)
        n[baru] = np.where(padam[:, None, None], b, a)[baru]
        terekam[baru] = True
    return n, terekam


def banding(tahun=range(2018, 2026)):
    """Seberapa mirip SiPongi dan FIRMS: bagian kotak-hari ada api yang sama-sama tercatat."""
    hari = pd.date_range(f"{min(tahun)}-01-01", f"{max(tahun)}-12-31")
    kotak = daftar_kotak()
    ny, nx = kotak.iy.max() + 2, kotak.ix.max() + 2
    f = hitung(baca_firms()[0], hari, ny, nx)[:, kotak.iy, kotak.ix] > 0
    baris = []
    for s in ("NASA-SNPP", "SNPP", "NASA-MODIS"):
        q = hitung(baca_sipongi(s), hari, ny, nx)[:, kotak.iy, kotak.ix] > 0
        for y in tahun:
            r = np.asarray(hari.year == y)
            sama = (f[r] & q[r]).sum()
            baris.append({"satelit_sipongi": s, "tahun": y, "hari_ada_data": int(q[r].any(1).sum()), "kotak_hari_sipongi": int(q[r].sum()),
                          "kotak_hari_firms": int(f[r].sum()), "firms_juga_di_sipongi": round(float(sama / max(f[r].sum(), 1)), 3),
                          "sipongi_juga_di_firms": round(float(sama / max(q[r].sum(), 1)), 3)})
    return pd.DataFrame(baris)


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
    if sys.argv[1:] == ["banding"]:
        t = banding()
        KELUARAN.mkdir(exist_ok=True)
        t.to_csv(KELUARAN / "banding_sipongi_firms.csv", index=False)
        print(t.to_string(index=False))
    else:
        unduh()
        print(f"{len(baca_firms()[0]):,} hotspot vegetasi se-Indonesia")
