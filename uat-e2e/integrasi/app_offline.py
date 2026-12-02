"""Aplikasi FastAPI *offline* untuk pengujian integrasi sisi pengguna.

Memakai router dan layanan ASLI dari ../backend (routers.rute,
routers.cetak, services.dijkstra, services.bus_selector, services.thermal_printer)
tanpa Supabase, MQTT, kamera, atau printer fisik:

- data graf, jadwal bus, dan kepadatan per bus diganti DATA SINTETIS kecil yang
  deterministik (lihat GRAPH_DATA, JADWAL di bawah);
- simulation_context = None, sehingga cabang simulasi GTFS/Monte Carlo/CV tidak dipakai
  (sesuai lingkup: kode simulasi dan CV dikecualikan);
- thermal_printer.kirim diganti perekam, sehingga isi ESC/POS bisa diperiksa tanpa port COM.

Tidak ada berkas di repo aplikasi yang diubah; modul backend hanya di-import.
Jalankan sebagai server (untuk proyek Playwright "kontrak-backend"):
    <backend venv python> -m uvicorn app_offline:app --port 8001   (dari folder ini)
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Kredensial sengaja dikosongkan SEBELUM modul backend di-import: supabase_client memanggil
# load_dotenv() tanpa override, jadi nilai kosong ini tidak tertimpa isi backend/.env.
for _k in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"):
    os.environ[_k] = ""

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

from routers import cetak, rute  # noqa: E402
from services import supabase_client, thermal_printer  # noqa: E402


def _tanpa_supabase():
    raise RuntimeError("Supabase sengaja tidak dipakai pada pengujian offline")


supabase_client.get_client = _tanpa_supabase
rute.get_client = _tanpa_supabase

JAM = 3600

# Halte sintetis (nama halte nyata, koordinat perkiraan). Koridor 1 langsung tetapi padat;
# koridor 2 + 4 lewat transit di Senen, lebih lama tetapi sepi.
HALTE = {
    "HRM": ("Harmoni", -6.1657, 106.8204),
    "MNS": ("Monas", -6.1757, 106.8230),
    "BHI": ("Bundaran HI", -6.1935, 106.8230),
    "DKA": ("Dukuh Atas", -6.2010, 106.8225),
    "JND": ("Juanda", -6.1668, 106.8300),
    # Koordinat disederhanakan agar jalur memutar < 3 km lebih panjang (batas Pareto rerank_routes).
    "SEN": ("Senen", -6.1800, 106.8330),
    "MGR": ("Matraman", -6.1950, 106.8300),
    "TSP": ("Terminal Pulo Gadung", -6.1830, 106.9090),  # tidak terhubung (uji 404)
}

SEGMEN_DEF = [
    # (koridor, asal, tujuan, urutan, detik)
    (1, "HRM", "MNS", 1, 180),
    (1, "MNS", "BHI", 2, 240),
    (1, "BHI", "DKA", 3, 180),
    (2, "HRM", "JND", 1, 180),
    (2, "JND", "SEN", 2, 240),
    (4, "SEN", "MGR", 1, 300),
    (4, "MGR", "DKA", 2, 300),
]

# Kepadatan (load factor) per bus; berlaku untuk semua jam layanan dan kedua hari_tipe.
# Set "batas" dipakai untuk menguji nilai di sekitar ambang kategori (0,45).
KEPADATAN_SET = {
    "normal": {"B1-01": (1, 0.92), "B1-02": (1, 0.88), "B2-01": (2, 0.30), "B4-01": (4, 0.25)},
    "batas": {"B1-01": (1, 0.92), "B1-02": (1, 0.88), "B2-01": (2, 0.45), "B4-01": (4, 0.45)},
}
KEPADATAN_BUS = KEPADATAN_SET[os.getenv("UJI_KEPADATAN", "normal")]


def _graph_data() -> dict:
    halte = {hid: {"halte_id": hid, "nama": n, "lat": la, "lng": lo} for hid, (n, la, lo) in HALTE.items()}
    halte_to_koridor: dict[str, set[int]] = {hid: set() for hid in HALTE}
    segmen = []
    for kor, a, b, urut, detik in SEGMEN_DEF:
        segmen.append({
            "segmen_id": f"K{kor}_{a}_{b}", "koridor_id": kor, "halte_asal": a,
            "halte_tujuan": b, "urutan": urut, "waktu_tempuh_detik": detik,
        })
        halte_to_koridor[a].add(kor)
        halte_to_koridor[b].add(kor)
    koridor_ids = sorted({s[0] for s in SEGMEN_DEF})
    return {
        "segmen": segmen,
        "kepadatan_bus": [
            {"bus_id": bid, "koridor_id": kor, "jam": j, "hari_tipe": ht, "kepadatan": k}
            for bid, (kor, k) in KEPADATAN_BUS.items()
            for j in range(5, 23)
            for ht in ("weekday", "weekend")
        ],
        "halte": halte,
        "koridor_halte": [],
        "koridor": {k: {"koridor_id": k, "nama_pendek": str(k), "nama_panjang": f"Koridor {k}"} for k in koridor_ids},
        "halte_to_koridor": halte_to_koridor,
    }


def _jadwal() -> dict[str, list[dict]]:
    """Jadwal tiba tiap bus di tiap halte (detik dalam hari), dibangun dari waktu tempuh segmen."""
    berangkat = {
        "B1-01": 8 * JAM + 180, "B1-02": 8 * JAM + 780, "B2-01": 8 * JAM + 120,
        "B4-01": 8 * JAM + 900,
    }
    jadwal: dict[str, list[dict]] = {}
    for bid, (kor, _) in KEPADATAN_BUS.items():
        seg = sorted((s for s in SEGMEN_DEF if s[0] == kor), key=lambda s: s[3])
        t = berangkat[bid]
        stops = [{"halte_id": seg[0][1], "koridor_id": kor, "waktu_tiba_detik": t}]
        for _, _, b, _, detik in seg:
            t += detik
            stops.append({"halte_id": b, "koridor_id": kor, "waktu_tiba_detik": t})
        jadwal[bid] = stops
    return jadwal


# Perekam pengganti printer termal: menyimpan byte ESC/POS yang akan dikirim ke port COM.
TERCETAK: list[bytes] = []
PRINTER_MATI = {"aktif": False}


def _kirim_rekam(data: bytes, **_: object) -> None:
    if PRINTER_MATI["aktif"]:
        raise thermal_printer.PrinterGagal("printer tiruan dimatikan untuk pengujian")
    TERCETAK.append(data)


thermal_printer.kirim = _kirim_rekam


def buat_app() -> FastAPI:
    app = FastAPI(title="backend-offline-uji")
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
    app.include_router(rute.router)
    app.include_router(cetak.router)
    gd = _graph_data()
    app.state.graph_data = gd
    app.state.jadwal = _jadwal()
    app.state.halte = list(gd["halte"].values())
    app.state.simulation_context = None

    # Endpoint uji (bukan bagian aplikasi): melihat/mengatur printer tiruan.
    @app.get("/__uji/tercetak")
    def tercetak():
        return {"jumlah": len(TERCETAK), "terakhir": TERCETAK[-1].decode("ascii", "replace") if TERCETAK else ""}

    @app.post("/__uji/printer/{status}")
    def atur_printer(status: str):
        PRINTER_MATI["aktif"] = status == "mati"
        return {"printer_mati": PRINTER_MATI["aktif"]}

    return app


app = buat_app()
