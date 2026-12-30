"""Uji yang menjaga hal paling rawan salah: urutan waktu, posisi kotak, dan angka metrik di web."""
import base64
import json

import numpy as np
import pandas as pd
import pytest
import torch

from karhutla import data_api, data_ndvi, fitur
from karhutla.konfigurasi import JENDELA, LAT, LON, SISI, WEB
from karhutla.latih import ambang_terbaik, koreksi, nilai
from karhutla.model import CNN1D, TCN


def test_jendela_tidak_melihat_masa_depan():
    X = np.arange(100, dtype=float)[:, None, None].repeat(3, 1).repeat(4, 2)
    W = fitur.jendela(X, [50], [1])
    assert W.shape == (1, JENDELA, 4)
    assert W[0, -1, 0] == 50 and W[0, 0, 0] == 50 - JENDELA + 1


def test_pembagian_waktu_tidak_bocor():
    hari = pd.date_range("2017-12-01", "2025-12-31")
    X = np.zeros((len(hari), 1, 4))
    B = fitur.bagian(hari, np.ones(len(hari), bool), X)
    assert hari[B["latih"].max() + 1] < hari[B["uji"].min() + 1]
    assert not len(B["uji_2026"]) and hari[B["uji"].max() + 1] <= pd.Timestamp("2025-12-31")
    assert not set(B["latih"]) & set(B["uji"]) and not set(B["validasi"]) & set(B["latih"])


def test_hotspot_masuk_kotak_yang_benar():
    d = pd.DataFrame({"lat": [-2.51, 1.0], "lon": [113.76, 150.0], "tanggal": ["2020-01-02", "2020-01-02"]})
    n = data_api.hitung(d, pd.date_range("2020-01-01", periods=3), 36, 43)
    assert n.sum() == 1
    h, y, x = np.argwhere(n)[0]
    assert h == 1 and abs(LAT[0] + y * SISI + 2.51) <= SISI / 2 and abs(LON[0] + x * SISI - 113.76) <= SISI / 2


def test_hari_kering_dihitung_dari_hari_terakhir():
    W = np.zeros((1, JENDELA, 4), np.float32)
    W[0, -4, 1] = 10
    assert fitur.ringkas(W)[0, -1] == 3


def test_tcn_kausal_dan_bentuk_keluaran():
    x = torch.randn(5, JENDELA, 4)
    for kelas in (TCN, CNN1D):
        assert kelas()(x).shape == (5,)
        assert kelas(4, 8)(x, torch.randn(5, 8)).shape == (5,)
    m = TCN().eval()
    y = x.clone()
    y[:, 20:] = 0
    a, b = (m.blok(v.transpose(1, 2))[:, :, 19] for v in (x, y))
    assert torch.allclose(a, b)


def test_waktu_sipongi_diubah_ke_utc(tmp_path, monkeypatch):
    """Lintasan malam pukul 01.30 WIB masih tanggal kemarin menurut UTC, yang dipakai FIRMS dan ERA5."""
    (tmp_path / "sipongi").mkdir()
    (tmp_path / "sipongi" / "a.csv").write_text(
        "provinsi,kabkota,kecamatan,desa,tanggal,waktu,satelit,kepercayaan,lat,lon\n"
        "Kalimantan Barat,A,B,C,2026-09-10,01:30 WIB,NASA-SNPP,High,0.1,110\n"
        "Kalimantan Barat,A,B,C,2026-09-10,13:30 WIB,NASA-SNPP,Medium,0.1,110\n"
        "Kalimantan Barat,A,B,C,2026-09-10,13:30 WIB,NASA-SNPP,Low,0.1,110\n")
    monkeypatch.setattr(data_api, "MENTAH", tmp_path)
    assert data_api.baca_sipongi().tanggal.tolist() == ["2026-09-09", "2026-09-10"]


def test_ndvi_tidak_memakai_hari_yang_belum_terbit(tmp_path, monkeypatch):
    hari = pd.date_range("2020-01-01", periods=60)
    kotak = pd.DataFrame({"iy": [0], "ix": [0]})
    m = data_ndvi.NY * data_ndvi.NX
    j = np.zeros((60, m), np.float32)
    j[40:, 0] = 9 * 0.9                                # NDVI melonjak mulai hari ke-40
    j[:40, 0] = 9 * 0.1
    np.savez(tmp_path / "2020.npz", hari=hari.strftime("%Y%m%d").to_numpy(str), jumlah=j, banyak=np.full((60, m), 9, np.int16))
    monkeypatch.setattr(data_ndvi, "FOLDER", tmp_path)
    v, _ = data_ndvi.gabung(hari, kotak)
    assert v[41, 0] == pytest.approx(0.1) and v[42, 0] > 0.1


def test_metrik():
    y, p = np.array([1, 1, 0, 0, 0]), np.array([0.9, 0.4, 0.6, 0.1, 0.2])
    m = nilai(y, p, 0.5)
    assert (m["tp"], m["fp"], m["fn"], m["tn"]) == (1, 1, 1, 2) and m["f1"] == pytest.approx(0.5)
    assert ambang_terbaik(y, p) == pytest.approx(0.4)
    assert koreksi(np.array([0.5]), 0.2)[0] == pytest.approx(1 / 6)


@pytest.mark.skipif(not (WEB / "metrik.json").exists(), reason="data web belum dibuat")
def test_angka_di_web_sama_dengan_petanya():
    """Hitung ulang metrik dari berkas peta. Selisih kecil wajar karena peluang dibulatkan ke 0,5%."""
    meta, metrik = (json.loads((WEB / f).read_text()) for f in ("meta.json", "metrik.json"))
    ambil = lambda n: np.frombuffer(base64.b64decode(json.loads((WEB / n).read_text())["b64"]), np.uint8).reshape(-1, meta["kotak"])
    utama = metrik["versi"][metrik["pengaturan"]["utama"]]
    for nama, k in meta["model"].items():
        for masa in ("uji", "uji_2026"):
            tp = fp = fn = 0
            for y, t in meta["tahun"].items():
                if t["uji"] != masa:
                    continue
                r = np.array(list(t["terekam"])) == "1"
                p, h = ambil(f"peluang_{k}_{y}.json")[r] / 200, ambil(f"hotspot_{y}.json")[r] > 0
                c = p >= t["ambang"][nama] - 0.0025
                tp, fp, fn = tp + (c & h).sum(), fp + (c & ~h).sum(), fn + (~c & h).sum()
            m = utama[nama] if masa == "uji" else utama[nama]["uji_2026"]
            assert 2 * tp / (2 * tp + fp + fn) == pytest.approx(m["f1"], abs=0.01), (nama, masa)


@pytest.mark.skipif(not (WEB / "ringkas.json").exists(), reason="data web belum dibuat")
def test_ringkasan_dan_kabupaten_di_web():
    baca = lambda n: json.loads((WEB / n).read_text())
    urai = lambda b, n: np.frombuffer(base64.b64decode(b), np.uint8).reshape(-1, n)
    meta, ringkas, kab = baca("meta.json"), baca("ringkas.json"), baca("kabupaten.json")
    # Hari paling banyak hotspot dan jumlah per bulan harus sama dengan hitungan langsung dari berkas hotspot
    api = {}
    for y, t in meta["tahun"].items():
        h = (urai(baca(f"hotspot_{y}.json")["b64"], meta["kotak"]) > 0).sum(1)
        api |= {str(d.date()): int(n) for d, n, r in zip(pd.date_range(t["mulai"], periods=t["hari"]), h, t["terekam"]) if r == "1"}
    assert max(api, key=api.get) == ringkas["teramai"]
    for bulan, n, *_ in ringkas["bulanan"]["uji_2026"]:
        assert n == sum(v for d, v in api.items() if d.startswith(bulan))
    # Satu kotak tidak boleh dihitung di dua kabupaten
    isi = [i for k in kab if not k["dekat"] for i in k["kotak"]]
    assert len(isi) == len(set(isi)) and len(kab) == 56
    # Cuaca yang dipecah per 50 kotak tetap utuh
    q = baca("cuaca/2026_14.json")
    assert urai(q["b64"]["suhu"], q["hari"]).shape[0] == meta["kotak"] % 50


def test_tingkat_dan_gelombang_musim_di_web():
    baca = lambda n: json.loads((WEB / n).read_text())
    M, R = baca("meta.json"), baca("ringkas.json")
    urai = lambda n: np.frombuffer(base64.b64decode(baca(n)["b64"]), np.uint8).reshape(-1, M["kotak"])
    hasil = {}
    for y, m in M["tahun"].items():
        ada, terekam = urai(f"hotspot_{y}.json") > 0, np.array(list(m["terekam"])) == "1"
        # gelombang musim di Beranda = jumlah kotak yang ada hotspot tiap hari
        assert R["harian"][y]["mulai"] == m["mulai"]
        assert R["harian"][y]["kotak"] == [int(a) if r else None for a, r in zip(ada.sum(1), terekam)]
        for k in M["model"].values():
            P = urai(f"peluang_{k}_{y}.json")[terekam] / 200
            for i, pilih in enumerate([P < .2, (P >= .2) & (P < .5), P >= .5]):
                c = hasil.setdefault((m["uji"], k, i), [0, 0])
                c[0] += ada[terekam][pilih].sum(); c[1] += pilih.sum()
    for i in range(3):
        v = [a / b for (_, _, j), (a, b) in hasil.items() if j == i]
        assert R["tingkat"][i] == pytest.approx([min(v), max(v)], abs=.001)
