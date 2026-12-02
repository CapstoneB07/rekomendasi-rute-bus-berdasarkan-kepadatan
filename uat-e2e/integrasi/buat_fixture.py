"""Bangkitkan data tiruan (fixture) untuk acceptance test Playwright dari backend ASLI (offline).

Respons /api/rute/halte dan /api/rute/rekomendasi diambil dari router FastAPI asli dengan
data sintetis app_offline.py, sehingga bentuk JSON sama persis dengan kontrak backend.
Dua tambahan yang dilakukan di sini (dan hanya ini):
  1. daftar halte ditambah 13 halte berawalan "S" (bentuk sama) agar paginasi pemilih
     halte (12 per halaman) dapat diuji;
  2. rencana ketiga (koridor 9, kepadatan "sedang") dibuat dari SALINAN rute koridor 1
     hasil backend dengan nilai diubah, supaya daftar memuat ketiga warna kepadatan.

Pemakaian (dari folder integrasi/):
    <python venv backend> buat_fixture.py normal ../tests/fixtures/rekomendasi_normal.json
    <python venv backend> buat_fixture.py batas  ../tests/fixtures/rekomendasi_batas.json
    <python venv backend> buat_fixture.py halte  ../tests/fixtures/halte.json
"""

import copy
import json
import os
import sys

set_nama, keluaran = sys.argv[1], sys.argv[2]
os.environ["UJI_KEPADATAN"] = "normal" if set_nama == "halte" else set_nama

from fastapi.testclient import TestClient  # noqa: E402

import app_offline  # noqa: E402

c = TestClient(app_offline.app)

HALTE_S = [
    "Salemba", "Sarinah", "Sawah Besar", "Semanggi", "Senayan", "Setiabudi", "Slipi Petamburan",
    "Simpang Cawang", "Stasiun Jatinegara", "Sumur Batu", "Sunter Boulevard Barat",
    "Sunter Kelapa Gading", "Suryopranoto",
]


def label(k: float) -> str:  # sama dengan services/bus_selector._label_kepadatan
    return "Sepi" if k < 0.5 else "Sedang" if k < 0.8 else "Padat"


def kategori(k: float) -> str:  # sama dengan services/bus_selector.density_category
    return "sepi" if k < 0.5 else "sedang" if k < 0.8 else "padat" if k < 1.0 else "sangat_padat"


if set_nama == "halte":
    data = c.get("/api/rute/halte").json()
    for i, nama in enumerate(HALTE_S):
        data.append({"halte_id": f"S{i:02d}", "nama": nama, "lat": -6.20 - i * 0.002, "lng": 106.80 + i * 0.002,
                     "koridor_list": [5]})
    data.sort(key=lambda h: h["nama"])
else:
    r = c.post("/api/rute/rekomendasi", json={"halte_asal": "HRM", "halte_tujuan": "DKA", "jam": 8,
                                               "hari_tipe": "weekday", "sim_time": 8 * 3600, "live": False})
    assert r.status_code == 200, r.text
    data = r.json()
    assert len(data) == 2, "backend offline diharapkan memberi 2 rencana"
    langsung = next(x for x in data if x["jumlah_transit"] == 0)
    k9 = 0.60 if set_nama == "normal" else 0.75
    ketiga = copy.deepcopy(langsung)
    naik = ketiga["segmen"][0]
    naik.update({"koridor_id": 9, "nama_koridor": "9", "waktu_menit": 13, "kepadatan": k9})
    for d in naik["segmen_detail"]:
        d["kepadatan"] = k9
    naik["bus_rekomendasi"].update({
        "bus_id": "B9-01", "kepadatan": k9, "kepadatan_raw": k9, "label_kepadatan": label(k9),
        "kategori_kepadatan": kategori(k9), "eta_menit": 4, "urutan_kedatangan": 1,
        "earliest_eta_menit": 4, "extra_wait_menit": 0, "estimated_passengers": round(k9 * 80, 1),
        "candidate_count": 1, "considered_candidate_count": 1, "candidate_debug": [],
    })
    ketiga.update({"estimasi_menit": 13, "rata_kepadatan": k9, "kategori_kepadatan": kategori(k9)})
    # Urutan mengikuti re-ranking backend: kategori kepadatan dulu (sepi, sedang, padat).
    data = sorted(data + [ketiga], key=lambda x: ["sepi", "sedang", "padat", "sangat_padat"].index(x["kategori_kepadatan"]))

with open(keluaran, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=1)
print(f"{set_nama}: {len(data)} entri -> {keluaran}")
