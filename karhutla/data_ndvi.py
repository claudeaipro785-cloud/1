"""NDVI per kotak dari NOAA Climate Data Record (VIIRS, harian, 0,05 derajat), tanpa akun.

Dipilih karena lengkap dari 2018 sampai sekarang. Arsip MODIS 16 harian yang terbuka tanpa akun
kosong pada Juli sampai November 2025. Hanya bagian Kalimantan yang dibaca dari tiap berkas.

    python -m karhutla.data_ndvi
"""
from __future__ import annotations

import io
import re
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd
import requests

from .konfigurasi import LAT, LON, MENTAH, SISI

URL = "https://noaa-cdr-ndvi-pds.s3.amazonaws.com/"
FOLDER = MENTAH / "ndvi"
NY, NX = (int(round((b - a) / SISI)) + 1 for a, b in (LAT, LON))


class Jauh(io.RawIOBase):
    """Berkas di internet yang dibaca sepotong-sepotong."""

    def __init__(self, url, blok=1 << 18):
        self.s, self.url, self.p, self.b, self.c = requests.Session(), url, 0, blok, {}
        self.n = int(self.s.head(url, timeout=60).headers["Content-Length"])

    readable = seekable = lambda self: True

    def tell(self):
        return self.p

    def seek(self, o, w=0):
        self.p = (0, self.p, self.n)[w] + o
        return self.p

    def _isi(self, a, z):
        kurang = [i for i in range(a, z + 1) if i not in self.c]
        if kurang:
            x, y = kurang[0], kurang[-1]
            for coba in range(4):
                try:
                    r = self.s.get(self.url, headers={"Range": f"bytes={x * self.b}-{(y + 1) * self.b - 1}"}, timeout=90)
                    r.raise_for_status()
                    break
                except requests.RequestException:
                    if coba == 3:
                        raise
            for i in range(x, y + 1):
                self.c[i] = r.content[(i - x) * self.b : (i - x + 1) * self.b]
        return b"".join(self.c[i] for i in range(a, z + 1))

    def readinto(self, buf):
        n = min(len(buf), self.n - self.p)
        if n <= 0:
            return 0
        a = self.p // self.b
        d = self._isi(a, (self.p + n - 1) // self.b)
        o = self.p - a * self.b
        buf[:n] = d[o : o + n]
        self.p += n
        return n


def satu_hari(kunci):
    """Jumlah NDVI dan jumlah piksel bersih per kotak untuk satu hari."""
    import h5py

    with h5py.File(Jauh(URL + kunci), "r") as h:
        lat, lon = 90 - 0.025 - 0.05 * np.arange(3600), -180 + 0.025 + 0.05 * np.arange(7200)
        iy = np.floor((lat - LAT[0]) / SISI + 0.5).astype(int)
        ix = np.floor((lon - LON[0]) / SISI + 0.5).astype(int)
        b, k = np.flatnonzero((iy >= 0) & (iy < NY)), np.flatnonzero((ix >= 0) & (ix < NX))
        r, c = slice(b[0], b[-1] + 1), slice(k[0], k[-1] + 1)
        v, q = h["NDVI"][0, r, c].astype(np.int32), h["QA"][0, r, c].astype(np.int32) & 0xFFFF
    # Bersih = tidak berawan, tanpa bayangan awan, tanpa sirus, dan di darat
    bersih = (v >= -1000) & (v <= 10000) & ((q & 3) <= 1) & ((q & 4) == 0) & ((q & 1024) == 0) & ((q >> 3 & 7) <= 1)
    f = (iy[r][:, None] * NX + ix[c][None])[bersih]
    m = NY * NX
    return np.bincount(f, v[bersih] * 1e-4, m).astype(np.float32), np.bincount(f, minlength=m).astype(np.int16)


def unduh(mulai="2017-10-01", akhir="2026-12-16", pekerja=6):
    FOLDER.mkdir(parents=True, exist_ok=True)
    for y in range(pd.Timestamp(mulai).year, pd.Timestamp(akhir).year + 1):
        p = FOLDER / f"{y}.npz"
        if p.exists():
            continue
        t = requests.get(f"{URL}?list-type=2&prefix=data/{y}/&max-keys=1000", timeout=60).text
        kunci = {}
        for k in re.findall("<Key>([^<]+\\.nc)", t):
            tgl = re.search(r"_(\d{8})_c", k)[1]
            if mulai.replace("-", "") <= tgl <= akhir.replace("-", ""):
                kunci[tgl] = k
        with ProcessPoolExecutor(pekerja) as ex:
            out = list(ex.map(satu_hari, kunci.values(), chunksize=4))
        np.savez_compressed(p, hari=np.array(list(kunci)), jumlah=np.stack([o[0] for o in out]), banyak=np.stack([o[1] for o in out]))
        print(p.name, len(kunci), "hari", flush=True)


def gabung(hari, kotak, lebar=16):
    """NDVI rata-rata 16 hari terakhir per kotak, dan selisihnya dari rata-rata kotak itu di periode latih."""
    z = [np.load(p) for p in sorted(FOLDER.glob("*.npz"))]
    t = pd.to_datetime(np.concatenate([a["hari"] for a in z]))
    semua = pd.date_range(t[0], hari[-1])
    ke = semua.get_indexer(t)
    j, n = (np.zeros((len(semua), len(kotak)), np.float64) for _ in range(2))
    f = kotak.iy.to_numpy() * NX + kotak.ix.to_numpy()
    j[ke], n[ke] = np.concatenate([a["jumlah"] for a in z])[:, f], np.concatenate([a["banyak"] for a in z])[:, f]
    kum = lambda a: np.vstack([np.zeros((1, a.shape[1])), np.cumsum(a, 0)])
    J, N = kum(j), kum(n)
    # Berkas hari ini baru terbit sekitar dua hari kemudian, jadi yang dipakai berakhir dua hari sebelum hari input
    akhir = np.maximum(semua.get_indexer(hari) - 2 + 1, 0)
    awal = np.maximum(akhir - lebar, 0)
    a, b = J[akhir] - J[awal], N[akhir] - N[awal]
    v = np.where(b >= 5, a / np.maximum(b, 1), np.nan)
    return pd.DataFrame(v).ffill().bfill().to_numpy(np.float32), b


if __name__ == "__main__":
    unduh(*sys.argv[1:3])
