"""Ambil cuaca harian ERA5-Land dan ERA5 untuk Kalimantan.

Sumbernya salinan terbuka di AWS (bucket `openmeteo`, tanpa akun), berisi ERA5-Land
0,1 derajat dan ERA5 0,25 derajat dari Copernicus. Hujan diambil dari ERA5 karena
salinan ERA5-Land di sana tidak memuat hujan.

    python -m karhutla.data_cuaca
"""
from __future__ import annotations

import collections
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import omfiles
import pandas as pd
import requests

from .konfigurasi import LAT, LON, MENTAH, SISI

URL = "https://openmeteo.s3.amazonaws.com/data/"
JAM_PER_BERKAS = 504                     # berkas "chunk_N" berisi 21 hari
SUMBER = {
    "t2m": ("copernicus_era5_land/temperature_2m", 0.1),
    "d2m": ("copernicus_era5_land/dew_point_2m", 0.1),
    "tanah": ("copernicus_era5_land/soil_moisture_0_to_7cm", 0.1),
    "hujan": ("copernicus_era5/precipitation", 0.25),
}


class BerkasJauh:
    """Pembaca byte lewat HTTP dengan tembolok, supaya ribuan bacaan kecil jadi sedikit unduhan."""

    def __init__(self, blok: int):
        self.blok, self.sesi, self.isi = blok, requests.Session(), collections.OrderedDict()
        self.panjang: dict[str, int] = {}

    def size(self, path):
        if path not in self.panjang:
            r = self.sesi.head(URL + path, timeout=60)
            r.raise_for_status()
            self.panjang[path] = int(r.headers["Content-Length"])
        return self.panjang[path]

    def _ambil(self, jalur, i):
        k = (jalur, i)
        if k in self.isi:
            self.isi.move_to_end(k)
            return self.isi[k]
        a = i * self.blok
        b = min(self.size(jalur), a + self.blok) - 1
        for coba in range(5):
            try:
                r = self.sesi.get(URL + jalur, headers={"Range": f"bytes={a}-{b}"}, timeout=60)
                r.raise_for_status()
                break
            except requests.RequestException:
                if coba == 4:
                    raise
        self.isi[k] = r.content
        if len(self.isi) > 64:
            self.isi.popitem(last=False)
        return r.content

    def cat_file(self, path, start=None, end=None, **_):
        start = start or 0
        end = self.size(path) if end is None else end
        i0, i1 = start // self.blok, (end - 1) // self.blok
        gab = b"".join(self._ambil(path, i) for i in range(i0, i1 + 1))
        return gab[start - i0 * self.blok : end - i0 * self.blok]


def indeks(langkah):
    """Indeks baris dan kolom wilayah di grid global."""
    tepi = SISI / 2 if langkah < SISI else 0
    y0, y1 = (round((v + 90) / langkah) for v in (LAT[0] - tepi, LAT[1] + tepi))
    x0, x1 = (round((v + 180) / langkah) for v in (LON[0] - tepi, LON[1] + tepi))
    return slice(y0, y1 + 1), slice(x0, x1 + 1)


def baca_kotak(r, langkah):
    """Baca per baris kotak dan langsung rata-ratakan titik 0,1 derajat ke kotak 0,25 derajat."""
    sy, sx = indeks(langkah)
    if langkah == SISI:
        return np.concatenate([r[y : y + 1, sx, :] for y in range(sy.start, sy.stop)]).astype(np.float32)
    lat = np.arange(sy.start, sy.stop) * langkah - 90
    lon = np.arange(sx.start, sx.stop) * langkah - 180
    ny, nx = round((LAT[1] - LAT[0]) / SISI) + 1, round((LON[1] - LON[0]) / SISI) + 1
    iy = np.floor((lat - LAT[0]) / SISI + 0.5 + 1e-6).astype(int)
    ix = np.floor((lon - LON[0]) / SISI + 0.5 + 1e-6).astype(int)
    out = np.full((ny, nx, r.shape[2]), np.nan, np.float32)
    for y in range(ny):
        b = np.flatnonzero(iy == y)
        a = r[sy.start + int(b[0]) : sy.start + int(b[-1]) + 1, sx, :]
        for x in range(nx):
            p = a[:, ix == x].reshape(-1, r.shape[2])
            if np.isfinite(p[:, 0]).any():
                out[y, x] = np.nanmean(p, axis=0)
    return out


def satu_berkas(tugas):
    nama, berkas = tugas
    tujuan = MENTAH / "cuaca" / f"{nama}_{berkas}.npy"
    if tujuan.exists():
        return str(tujuan)
    jalur, langkah = SUMBER[nama]
    fs = BerkasJauh(512 * 1024 if berkas.startswith("year") else 64 * 1024)
    r = omfiles.OmFileReader.from_fsspec(fs, f"{jalur}/{berkas}.om")
    a = baca_kotak(r, langkah)
    tujuan.parent.mkdir(parents=True, exist_ok=True)
    np.save(tujuan.with_suffix(".tmp.npy"), a)
    tujuan.with_suffix(".tmp.npy").rename(tujuan)
    return str(tujuan)


def daftar_berkas(mulai, akhir):
    """Tahun sampai 2021 ada di berkas tahunan, sesudahnya di berkas 21 harian."""
    out = [f"year_{y}" for y in range(pd.Timestamp(mulai).year, min(2021, pd.Timestamp(akhir).year) + 1)]
    jam = lambda t: int(pd.Timestamp(t).timestamp() // 3600)
    a, b = jam(max(pd.Timestamp(mulai), pd.Timestamp("2022-01-01"))), jam(akhir) + 23
    if b >= a:
        out += [f"chunk_{i}" for i in range(a // JAM_PER_BERKAS, b // JAM_PER_BERKAS + 1)]
    return out


def waktu(berkas):
    jenis, n = berkas.split("_")
    if jenis == "year":
        return pd.date_range(f"{n}-01-01", f"{n}-12-31 23:00", freq="h")
    return pd.date_range(pd.Timestamp(int(n) * JAM_PER_BERKAS * 3600, unit="s"), periods=JAM_PER_BERKAS, freq="h")


def gabung(mulai, akhir):
    """Jam-jaman menjadi harian (hari UTC, sama dengan 07.00 sampai 07.00 WIB)."""
    hari = pd.date_range(mulai, akhir, freq="D")
    ny, nx = round((LAT[1] - LAT[0]) / SISI) + 1, round((LON[1] - LON[0]) / SISI) + 1
    out = {v: np.full((len(hari), ny, nx), np.nan, np.float32) for v in ("suhu", "hujan", "rh", "tanah")}
    ke = {h: i for i, h in enumerate(hari)}
    for b in daftar_berkas(mulai, akhir):
        a = {n: np.load(MENTAH / "cuaca" / f"{n}_{b}.npy") for n in SUMBER}
        t = waktu(b)[: a["t2m"].shape[2]]
        e = lambda c: np.exp(17.625 * c / (243.04 + c))      # rumus Magnus
        rh = np.clip(100 * e(a["d2m"]) / e(a["t2m"]), 0, 100)
        for h in pd.unique(t.normalize()):
            if h not in ke:
                continue
            m = np.flatnonzero(t.normalize() == h)
            s, i = slice(m[0], m[-1] + 1), ke[h]
            if len(m) < 24 or not all(np.isfinite(a[n][..., s]).any() for n in SUMBER):
                continue                                     # berkas 21 harian pertama (Des 2021) kosong di sumbernya
            out["suhu"][i] = a["t2m"][..., s].max(-1)
            out["hujan"][i] = a["hujan"][..., s].sum(-1)
            out["rh"][i] = rh[..., s].mean(-1)
            out["tanah"][i] = a["tanah"][..., s].mean(-1)
    return hari, out


def unduh(mulai, akhir, pekerja=10):
    tugas = [(n, b) for b in daftar_berkas(mulai, akhir) for n in SUMBER]
    with ProcessPoolExecutor(pekerja) as ex:
        for i, _ in enumerate(ex.map(satu_berkas, tugas), 1):
            if i % 20 == 0 or i == len(tugas):
                print(f"cuaca {i}/{len(tugas)}", flush=True)


if __name__ == "__main__":
    unduh(*(sys.argv[1:3] if len(sys.argv) == 3 else ("2017-12-01", "2026-12-16")))
