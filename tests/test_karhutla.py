"""Uji yang menjaga hal paling rawan salah: urutan waktu, posisi kotak, dan angka metrik di web."""
import base64
import json

import numpy as np
import pandas as pd
import pytest
import torch

from karhutla import data_api, fitur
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
    m = TCN().eval()
    y = x.clone()
    y[:, 20:] = 0
    a, b = (m.blok(v.transpose(1, 2))[:, :, 19] for v in (x, y))
    assert torch.allclose(a, b)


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
    for nama, k in meta["model"].items():
        tp = fp = fn = 0
        for y, t in meta["tahun"].items():
            r = np.array(list(t["terekam"])) == "1"
            p, h = ambil(f"peluang_{k}_{y}.json")[r] / 200, ambil(f"hotspot_{y}.json")[r] > 0
            if t["versi"] != "lengkap":
                continue
            c = p >= t["ambang"][nama] - 0.0025
            tp, fp, fn = tp + (c & h).sum(), fp + (c & ~h).sum(), fn + (~c & h).sum()
        assert 2 * tp / (2 * tp + fp + fn) == pytest.approx(metrik["model"][nama]["f1"], abs=0.01), nama
