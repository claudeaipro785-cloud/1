"""Berkas kecil supaya web cepat dibuka dan bisa mencari kabupaten. Tidak ada angka model baru di sini.

kabupaten.json : nama, batas, dan kotak tiap kabupaten atau kota (BPS 2020 lewat geoBoundaries, CC BY 3.0 IGO)
ringkas.json   : jumlah kotak per bulan, per hari, hari paling banyak hotspot, dan
                 seberapa sering tiap tingkat peluang terbukti,
                 dihitung dari berkas yang sudah ada di docs/web/data
cuaca/         : cuaca tiap tahun dipecah per 50 kotak, supaya mengeklik satu kotak tidak perlu mengunduh semuanya.
                 Berkas ini ditulis oleh ekspor.py lewat tulis_cuaca()

    python -m karhutla.data_web
"""
from __future__ import annotations

import base64
import json

import numpy as np
import pandas as pd
import requests
from shapely.geometry import Point, mapping, shape

from .konfigurasi import MENTAH, WEB

URL = "https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM2/"
KELOMPOK = 50                            # sama dengan KELOMPOK di docs/web/js/1-data.js
# Ejaan yang dipecah di sumbernya
EJAAN = {"Kota Baru": "Kotabaru", "Kota Banjar Baru": "Kota Banjarbaru"}


def baca(nama):
    return json.loads((WEB / nama).read_text())


def tulis(nama, isi):
    (WEB / nama).write_text(json.dumps(isi, ensure_ascii=False, separators=(",", ":")))


def urai(nama, n):
    return np.frombuffer(base64.b64decode(baca(nama)["b64"]), np.uint8).reshape(-1, n)


def tulis_cuaca(tahun, mulai, isi):
    """isi[variabel] berbentuk (hari, kotak) dan sudah berupa 0 sampai 255. Disimpan kotak demi kotak."""
    (WEB / "cuaca").mkdir(parents=True, exist_ok=True)
    hari, n = next(iter(isi.values())).shape
    for g in range(0, n, KELOMPOK):
        tulis(f"cuaca/{tahun}_{g // KELOMPOK}.json", {"mulai": mulai, "hari": hari, "b64": {
            v: base64.b64encode(a[:, g:g + KELOMPOK].T.astype(np.uint8).tobytes()).decode() for v, a in isi.items()}})


def bulat(koordinat):
    if isinstance(koordinat[0], (int, float)):
        return [round(koordinat[0], 3), round(koordinat[1], 3)]
    return [bulat(k) for k in koordinat]


def kabupaten():
    p = MENTAH / "adm2.geojson"
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        info = requests.get(URL, timeout=60).json()
        r = requests.get(info["simplifiedGeometryGeoJSON"], timeout=300)
        r.raise_for_status()
        p.write_bytes(r.content)
    prov = {f["properties"]["nama"]: shape(f["geometry"]).buffer(0) for f in baca("provinsi.json")["features"]}
    kotak = baca("kotak.json")
    titik = [Point(x, y) for x, y in zip(kotak["lon"], kotak["lat"])]
    hasil = []
    for f in json.loads(p.read_text())["features"]:
        s = shape(f["geometry"]).buffer(0)
        c = s.representative_point()
        di = next((n for n, q in prov.items() if q.contains(c)), None)
        if di is None:
            continue
        nama = EJAAN.get(f["properties"]["shapeName"], f["properties"]["shapeName"])
        isi = [i for i, t in enumerate(titik) if s.contains(t)]
        # Kota kecil bisa tidak memuat satu pun titik tengah kotak. Pakai kotak terdekat dan beri tanda
        dekat = not isi
        if dekat:
            isi = [min(range(len(titik)), key=lambda i: titik[i].distance(c))]
        g = mapping(s.simplify(0.012))
        x0, y0, x1, y1 = s.bounds
        hasil.append({"nama": nama if nama.startswith("Kota ") else f"Kabupaten {nama}", "provinsi": di, "kotak": isi, "dekat": dekat,
                      "batas": [round(v, 3) for v in (y0, x0, y1, x1)], "bentuk": {"type": g["type"], "coordinates": bulat(g["coordinates"])}})
    hasil.sort(key=lambda k: k["nama"].split(" ", 1)[1])
    tulis("kabupaten.json", hasil)
    return hasil


def ringkas():
    meta = baca("meta.json")
    n, bulanan, teramai, hitung, hitung3, harian = meta["kotak"], {}, (-1, None), {}, {}, {}
    for y, m in meta["tahun"].items():
        hari = pd.date_range(m["mulai"], periods=m["hari"])
        terekam = np.array(list(m["terekam"])) == "1"
        api = (urai(f"hotspot_{y}.json", n) > 0).sum(1)
        tanda = {k: (urai(f"peluang_{k}_{y}.json", n) / 200 >= m["ambang"][nama] - 0.0025).sum(1) for nama, k in meta["model"].items()}
        # Seberapa sering benar ada api di tiap tingkat peluang (0, 5, 10, 20, 40, 60% ke atas)
        nyata = urai(f"hotspot_{y}.json", n)[terekam] > 0
        for k in meta["model"].values():
            tingkat = np.digitize(urai(f"peluang_{k}_{y}.json", n)[terekam], [10, 20, 40, 80, 120])
            c = hitung.setdefault(m["uji"], {}).setdefault(k, np.zeros((2, 6), int))
            c += [np.bincount(tingkat[nyata], minlength=6), np.bincount(tingkat.ravel(), minlength=6)]
            tiga = np.digitize(urai(f"peluang_{k}_{y}.json", n)[terekam], [40, 100])       # rendah, sedang, tinggi
            c3 = hitung3.setdefault((m["uji"], k), np.zeros((2, 3), int))
            c3 += [np.bincount(tiga[nyata], minlength=3), np.bincount(tiga.ravel(), minlength=3)]
        # Jumlah kotak yang ada hotspot tiap hari, untuk gelombang musim di Beranda. None = satelit tidak merekam
        harian[y] = {"mulai": m["mulai"], "kotak": [int(a) if r else None for a, r in zip(api, terekam)]}
        i = int(np.where(terekam, api, -1).argmax())
        if api[i] > teramai[0]:
            teramai = (int(api[i]), str(hari[i].date()))
        for b in sorted(set(hari.strftime("%Y-%m"))):
            q = np.asarray(hari.strftime("%Y-%m") == b) & terekam
            if q.any():
                bulanan.setdefault(m["uji"], []).append([b, int(api[q].sum()), *(int(tanda[k][q].sum()) for k in meta["model"].values())])
    tulis("ringkas.json", {"teramai": teramai[1], "urutan": ["hotspot", *meta["model"].values()], "bulanan": bulanan, "harian": harian,
                           # paling kecil dan paling besar dari semua masa uji dan model, untuk tingkat rendah, sedang, tinggi
                           "tingkat": [[round(min(c[0][i] / c[1][i] for c in hitung3.values()), 3), round(max(c[0][i] / c[1][i] for c in hitung3.values()), 3)] for i in range(3)],
                           "terbukti": {u: {k: (c[0] / c[1]).round(3).tolist() for k, c in v.items()} for u, v in hitung.items()}})


def main():
    k = kabupaten()
    ringkas()
    print(len(k), "kabupaten dan kota,", sum(q["dekat"] for q in k), "di antaranya memakai kotak terdekat")


if __name__ == "__main__":
    main()
