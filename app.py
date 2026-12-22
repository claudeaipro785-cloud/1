"""Versi Streamlit dari peta prediksi, untuk dipakai tim di laptop atau Streamlit Community Cloud.

    streamlit run app.py
"""
import base64
import json
from pathlib import Path

import leafmap.foliumap as leafmap
import numpy as np
import pandas as pd
import streamlit as st

DATA = Path(__file__).parent / "docs" / "web" / "data"
BATAS = [0, 0.05, 0.10, 0.20, 0.40, 0.60]
RAMP = ["#fff6cf", "#fedf86", "#fbb04a", "#ee7420", "#c93a12", "#7d1207"]
GAMBUT = {"0%": "#f3ece3", "1-10%": "#d9c3a5", "10-30%": "#b08d64", "30-60%": "#7d5a3a", "60%+": "#4a2f1c"}
COCOK = {"Tertebak": "#0f8a6d", "Terlewat": "#7b3fa0", "Alarm palsu": "#e8a317"}

st.set_page_config("Prediksi Kebakaran Kalimantan", layout="wide")


@st.cache_data
def muat(nama):
    return json.loads((DATA / nama).read_text())


@st.cache_data
def larik(nama, kotak):
    return np.frombuffer(base64.b64decode(muat(nama)["b64"]), np.uint8).reshape(-1, kotak)


meta, metrik = muat("meta.json"), muat("metrik.json")
kotak = muat("kotak.json")
kotak = pd.DataFrame({k: kotak[k] for k in ("lat", "lon", "provinsi")}).join(pd.DataFrame(kotak["lahan"]))
tahun = meta["tahun"]
awal = pd.Timestamp(next(iter(tahun.values()))["mulai"])
t_akhir = list(tahun.values())[-1]
akhir = pd.Timestamp(t_akhir["mulai"]) + pd.Timedelta(days=t_akhir["hari"] - 1)

with st.sidebar:
    st.title("Prediksi Kebakaran Kalimantan")
    model = st.radio("Model", list(meta["model"]))
    tanggal = pd.Timestamp(st.date_input("Tanggal", pd.Timestamp("2026-09-15"), awal, akhir, format="DD/MM/YYYY"))
    isi = st.radio("Isi peta", ["Peluang api", "Tebakan dan kenyataan", "Lahan gambut"])
    dasar = st.selectbox("Peta dasar", ["OpenStreetMap", "Esri.WorldImagery", "CartoDB.Positron"])

y = str(tanggal.year)
baris = (tanggal - pd.Timestamp(tahun[y]["mulai"])).days
ada = tahun[y]["terekam"][baris] == "1"
d = kotak.assign(peluang=larik(f"peluang_{meta['model'][model]}_{y}.json", meta["kotak"])[baris] / 200,
                 hotspot=larik(f"hotspot_{y}.json", meta["kotak"])[baris])
d["ditandai"] = d.peluang >= tahun[y]["ambang"][model] - 0.0025
api = d.hotspot > 0
d["cocok"] = np.select([d.ditandai & api, ~d.ditandai & api, d.ditandai & ~api], list(COCOK), "")

st.subheader(f"{tanggal.day}/{tanggal.month}/{tanggal.year}, {model}")
a, b, c, e = st.columns(4)
a.metric("Kotak ditandai model", int(d.ditandai.sum()))
if ada:
    b.metric("Kotak benar ada hotspot", int(api.sum()))
    c.metric("Tertebak", int((d.cocok == "Tertebak").sum()))
    e.metric("Terlewat", int((d.cocok == "Terlewat").sum()))
else:
    st.info("Belum ada data hotspot pembanding untuk tanggal ini.")

s = meta["sisi"] / 2
fitur = []
for r in d.itertuples():
    if isi == "Peluang api":
        warna = RAMP[int(np.searchsorted(BATAS, r.peluang, side="right")) - 1]
    elif isi == "Lahan gambut":
        warna = list(GAMBUT.values())[int(np.searchsorted([1, 10, 30, 60], r.gambut, side="right"))]
    elif r.cocok and (ada or r.ditandai):
        warna = COCOK[r.cocok]
    else:
        continue
    fitur.append({"type": "Feature", "properties": {"warna": warna, "Peluang": f"{r.peluang:.0%}", "Provinsi": r.provinsi, "Gambut": f"{r.gambut}%",
                                                    "Hotspot": str(r.hotspot) if ada else "belum ada data"},
                  "geometry": {"type": "Polygon", "coordinates": [[[r.lon - s, r.lat - s], [r.lon + s, r.lat - s], [r.lon + s, r.lat + s],
                                                                   [r.lon - s, r.lat + s], [r.lon - s, r.lat - s]]]}})
peta = leafmap.Map(center=[0.1, 113.9], zoom=6, draw_control=False, measure_control=False, fullscreen_control=False)
peta.add_basemap(dasar)
if fitur:
    peta.add_geojson({"type": "FeatureCollection", "features": fitur}, layer_name=isi, zoom_to_layer=False,
                     style_function=lambda f: {"fillColor": f["properties"]["warna"], "fillOpacity": 0.75, "weight": 0})
if isi == "Peluang api":
    peta.add_legend("Peluang api", legend_dict=dict(zip(["0-5%", "5-10%", "10-20%", "20-40%", "40-60%", "60%+"], RAMP)))
elif isi == "Lahan gambut":
    peta.add_legend("Bagian gambut", legend_dict=GAMBUT)
else:
    peta.add_legend("Tebakan", legend_dict=COCOK)
peta.to_streamlit(height=620)

st.subheader("Perbandingan model di data uji")
masa = st.radio("Masa uji", ["Jul 2023 sampai 2025", "2026"], horizontal=True)
nama_versi = {"semua": "cuaca, hotspot, lahan", "tanpa_lahan": "cuaca, hotspot", "cuaca": "cuaca saja"}
baris = {f"{k} ({nama_versi[v]})": m.get("ulangan", [m]) for v, g in metrik["versi"].items() for k, m in g.items()}
baris |= {k: [m] for k, m in metrik["patokan"].items()}
ambil = lambda u, m: np.mean([(x if masa != "2026" else x["uji_2026"])[m] for x in u])
st.dataframe(pd.DataFrame({k: [ambil(u, m) for m in ("akurasi", "precision", "recall", "f1")] for k, u in baris.items()},
                          index=["Akurasi", "Precision", "Recall", "F1"]).T.sort_values("F1", ascending=False).style.format("{:.3f}"))
st.caption("Halaman riset, bukan peringatan resmi. Cuaca: ERA5-Land dan ERA5 (Copernicus). Hotspot: VIIRS S-NPP (NASA FIRMS) dan SIPONGI KEMENHUT untuk 2026. "
           "NDVI: NOAA CDR. Tutupan lahan: ESA WorldCover 2020. Gambut: Global Forest Watch.")
