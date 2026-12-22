"""Tiga model yang dibandingkan. Deret 30 hari masuk ke konvolusi, keadaan lahan digabung di lapisan akhir."""
from __future__ import annotations

import torch
from sklearn.ensemble import RandomForestClassifier
from torch import nn


class CNN1D(nn.Module):
    """1D CNN: mencari pola pendek di deret 30 hari, lalu merangkumnya."""

    def __init__(self, n_var=4, n_lahan=0):
        super().__init__()
        self.isi = nn.Sequential(
            nn.Conv1d(n_var, 32, 5, padding=2), nn.ReLU(), nn.MaxPool1d(2),
            nn.Conv1d(32, 64, 3, padding=1), nn.ReLU(), nn.MaxPool1d(2),
            nn.Conv1d(64, 64, 3, padding=1), nn.ReLU(), nn.AdaptiveAvgPool1d(1), nn.Flatten(), nn.Dropout(0.2),
        )
        self.akhir = nn.Sequential(nn.Linear(64 + n_lahan, 32), nn.ReLU(), nn.Linear(32, 1))

    def forward(self, x, s=None):
        h = self.isi(x.transpose(1, 2))
        return self.akhir(h if s is None else torch.cat([h, s], 1)).squeeze(1)


class Blok(nn.Module):
    """Dua konvolusi kausal berdilatasi dengan jalan pintas (Bai dkk., 2018)."""

    def __init__(self, masuk, keluar, dilatasi, k=3):
        super().__init__()
        self.pad = (k - 1) * dilatasi
        self.a = nn.Conv1d(masuk, keluar, k, dilation=dilatasi)
        self.b = nn.Conv1d(keluar, keluar, k, dilation=dilatasi)
        self.pintas = nn.Conv1d(masuk, keluar, 1) if masuk != keluar else nn.Identity()
        self.buang = nn.Dropout(0.1)

    def forward(self, x):
        h = x
        for konv in (self.a, self.b):
            h = self.buang(torch.relu(konv(nn.functional.pad(h, (self.pad, 0)))))
        return torch.relu(h + self.pintas(x))


class TCN(nn.Module):
    """Temporal Convolutional Network: hanya melihat ke belakang, jangkauannya 61 hari."""

    def __init__(self, n_var=4, n_lahan=0, lebar=32):
        super().__init__()
        self.blok = nn.Sequential(*[Blok(n_var if i == 0 else lebar, lebar, 2**i) for i in range(4)])
        # Tanpa lahan: satu lapisan linear. Dengan lahan: satu lapisan tersembunyi, supaya lahan bisa berinteraksi dengan cuaca
        self.akhir = nn.Linear(lebar, 1) if not n_lahan else nn.Sequential(nn.Linear(lebar + n_lahan, 32), nn.ReLU(), nn.Linear(32, 1))

    def forward(self, x, s=None):
        h = self.blok(x.transpose(1, 2))[:, :, -1]
        return self.akhir(h if s is None else torch.cat([h, s], 1)).squeeze(1)


def random_forest(benih):
    return RandomForestClassifier(n_estimators=300, min_samples_leaf=20, max_features="sqrt", n_jobs=-1, random_state=benih)


JARINGAN = {"TCN": TCN, "1D CNN": CNN1D}
