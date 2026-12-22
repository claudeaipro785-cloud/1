"""Gambut dan tutupan lahan per kotak. Keduanya dianggap tetap sepanjang penelitian.

Gambut : Global Peatlands, Global Forest Watch (Miettinen dkk. 2016 digabung Gumbricht dkk. 2017), sekitar 30 m, CC BY 4.0
Lahan  : ESA WorldCover 2020, 10 m, dibaca pada ringkasan sekitar 160 m, CC BY 4.0
         Tahun 2020 dipilih karena ada di dalam periode latih, jadi tidak membocorkan masa depan.

    python -m karhutla.data_lahan
"""
from __future__ import annotations

import numpy as np
import rasterio
import requests

from .data_api import daftar_kotak
from .konfigurasi import LAT, LON, MENTAH, OLAHAN, SISI

LAYANAN = "https://services2.arcgis.com/g8WusZB13b9OegfU/arcgis/rest/services/Global_Peatlands/FeatureServer/0/query"
COVER = "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v100/2020/map/ESA_WorldCover_10m_2020_v100_{}_Map.tif"
KELAS = {"pohon": [10], "semak_rumput": [20, 30], "pertanian": [40], "terbangun": [50], "lahan_basah": [90, 95]}
NY, NX = (int(round((b - a) / SISI)) + 1 for a, b in (LAT, LON))


def nomor(lat, lon):
    """Nomor kotak untuk tiap baris dan kolom raster, -1 kalau di luar wilayah."""
    iy = np.floor((lat - LAT[0]) / SISI + 0.5).astype(int)
    ix = np.floor((lon - LON[0]) / SISI + 0.5).astype(int)
    return np.where((iy >= 0) & (iy < NY), iy, -1), np.where((ix >= 0) & (ix < NX), ix, -1)


def tengah(r, ny, nx):
    b = r.bounds
    return b.top - (np.arange(ny) + 0.5) * (b.top - b.bottom) / ny, b.left + (np.arange(nx) + 0.5) * (b.right - b.left) / nx


def gambut():
    """Bagian luas kotak yang berupa gambut, 0 sampai 1."""
    q = dict(where="1=1", geometry=f"{LON[0] - .2},{LAT[0] - .2},{LON[1] + .2},{LAT[1] + .2}", geometryType="esriGeometryEnvelope",
             inSR=4326, spatialRel="esriSpatialRelIntersects", outFields="tile_id,download_url", returnGeometry="false", f="json")
    ya, semua = np.zeros(NY * NX), np.zeros(NY * NX)
    for f in requests.get(LAYANAN, params=q, timeout=60).json()["features"]:
        a = f["attributes"]
        p = MENTAH / "lahan" / f"gambut_{a['tile_id']}.tif"
        if not p.exists():
            p.parent.mkdir(parents=True, exist_ok=True)
            r = requests.get(a["download_url"], timeout=600)
            r.raise_for_status()
            p.write_bytes(r.content)
        with rasterio.open(p) as r:
            iy, ix = nomor(*tengah(r, r.height, r.width))
            b, k = np.flatnonzero(iy >= 0), np.flatnonzero(ix >= 0)
            for m in range(b[0], b[-1] + 1, 2000):
                z = min(m + 2000, b[-1] + 1)
                v = r.read(1, window=((m, z), (k[0], k[-1] + 1))) == 1
                g = iy[m:z, None] * NX + ix[k[0] : k[-1] + 1][None]
                ya += np.bincount(g.ravel(), v.ravel(), NY * NX)
                semua += np.bincount(g.ravel(), minlength=NY * NX)
    return (ya / np.maximum(semua, 1)).reshape(NY, NX)


def tutupan():
    """Bagian luas darat tiap kotak menurut kelas tutupan lahan, 0 sampai 1."""
    jumlah = {k: np.zeros(NY * NX) for k in KELAS}
    darat = np.zeros(NY * NX)
    for lat in range(-6, 6, 3):
        for lon in range(108, 120, 3):
            nama = f"{'S' if lat < 0 else 'N'}{abs(lat):02d}E{lon:03d}"
            try:
                r = rasterio.open(COVER.format(nama))
            except rasterio.errors.RasterioIOError:
                continue                              # petak yang seluruhnya laut tidak ada berkasnya
            with r:
                v = r.read(1, out_shape=(r.height // 16, r.width // 16))
                iy, ix = nomor(*tengah(r, *v.shape))
            g = iy[:, None] * NX + ix[None]
            ok = (iy[:, None] >= 0) & (ix[None] >= 0) & (v > 0) & (v != 80)
            darat += np.bincount(g[ok], minlength=NY * NX)
            for k, kode in KELAS.items():
                jumlah[k] += np.bincount(g[ok & np.isin(v, kode)], minlength=NY * NX)
            print(nama, flush=True)
    return {k: (j / np.maximum(darat, 1)).reshape(NY, NX) for k, j in jumlah.items()}


if __name__ == "__main__":
    kotak = daftar_kotak()
    kotak["gambut"] = gambut()[kotak.iy, kotak.ix]
    for k, a in tutupan().items():
        kotak[k] = a[kotak.iy, kotak.ix]
    OLAHAN.mkdir(parents=True, exist_ok=True)
    kotak.round(4).to_csv(OLAHAN / "lahan.csv", index=False)
    print(kotak.groupby("provinsi")[["gambut", *KELAS]].mean().round(3))
