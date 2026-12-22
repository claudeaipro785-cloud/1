"""Unduh hotspot harian Kalimantan dari SiPongi (Kementerian Kehutanan), tanpa akun.

Alamat ini sama dengan tombol Unduh di https://sipongi.gakkum.kehutanan.go.id/sebaran-titik-panas.
Situsnya mewajibkan sumber dicantumkan: SIPONGI KEMENHUT.

    python -m karhutla.data_sipongi 2018-01-01 2026-12-16
"""
from __future__ import annotations

import sys
import time

import pandas as pd
import requests

from .konfigurasi import MENTAH

URL = "https://opsroom.sipongidata.my.id/api/sebaran/download"
PROVINSI = {11: "kalbar", 12: "kalsel", 13: "kalteng", 14: "kaltim", 15: "kaltara", 123: "ikn"}
JEDA = 0.7                               # detik antar permintaan, supaya tidak membebani server
KOLOM = ["provinsi", "kabkota", "kecamatan", "desa", "tanggal", "waktu", "satelit", "kepercayaan", "lat", "lon"]


def ambil(prov, a, b):
    """Satu rentang. Kalau server gagal karena datanya terlalu banyak, rentangnya dibelah dua."""
    q = dict(startdate=f"{a:%Y-%m-%d} 00:00:00", enddate=f"{b:%Y-%m-%d} 00:00:00", provinsi=prov,
             confidence="all", satelit="all", tipe="txt")
    for coba in range(3):
        try:
            r = requests.get(URL, params=q, timeout=300)
            time.sleep(JEDA)
            if r.status_code == 200 and r.text.startswith("Provinsi"):
                return [x.rsplit(",", 9) for x in r.text.splitlines()[1:] if x.count(",") >= 9]
            if r.status_code == 500 and b > a:
                break
        except requests.RequestException:
            pass
        time.sleep(5 * (coba + 1))
    if b == a:
        raise RuntimeError(f"SiPongi gagal: provinsi {prov}, {a:%Y-%m-%d}")
    t = a + (b - a) // 2
    t = t.normalize()
    return ambil(prov, a, t) + ambil(prov, t + pd.Timedelta(days=1), b)


def unduh(mulai, akhir):
    (MENTAH / "sipongi").mkdir(parents=True, exist_ok=True)
    for a in pd.date_range(pd.Timestamp(mulai).to_period("Q").start_time, akhir, freq="QS"):
        b = min((a + pd.offsets.QuarterEnd()).normalize(), pd.Timestamp(akhir))
        p = MENTAH / "sipongi" / f"{a.year}q{a.quarter}.csv"
        if p.exists():
            continue
        d = pd.concat([pd.DataFrame(ambil(k, a, b), columns=KOLOM) for k in PROVINSI], ignore_index=True)
        d["tanggal"] = pd.to_datetime(d.tanggal.str.strip(), format="%d-%m-%Y").dt.strftime("%Y-%m-%d")
        d.to_csv(p, index=False)
        print(p.name, len(d), d.satelit.value_counts().to_dict(), flush=True)


if __name__ == "__main__":
    unduh(*(sys.argv[1:3] if len(sys.argv) == 3 else ("2018-01-01", "2026-12-16")))
