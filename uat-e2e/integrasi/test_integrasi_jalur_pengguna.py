"""Integration test jalur pengguna: HTTP -> router FastAPI -> mesin rute (Dijkstra) ->
pemilih bus (Algoritma 2) -> re-ranking kepadatan -> respons JSON, serta
HTTP -> /api/print/tiket -> penyusun ESC/POS -> printer (tiruan perekam).

Data graf sintetis dan deterministik (lihat app_offline.py); Supabase, simulasi GTFS,
Monte Carlo, CV, dan MQTT tidak dipakai. ID uji: IT-xx.
"""

import time

import pytest
from fastapi.testclient import TestClient

import app_offline

KONDISI = {"jam": 8, "hari_tipe": "weekday", "sim_time": 8 * 3600, "live": False}


@pytest.fixture(scope="module")
def client():
    with TestClient(app_offline.app) as c:
        yield c


@pytest.fixture(autouse=True)
def printer_bersih():
    app_offline.TERCETAK.clear()
    app_offline.PRINTER_MATI["aktif"] = False
    yield
    app_offline.PRINTER_MATI["aktif"] = False


def _rekomendasi(client, asal="HRM", tujuan="DKA", **extra):
    return client.post("/api/rute/rekomendasi", json={"halte_asal": asal, "halte_tujuan": tujuan, **KONDISI, **extra})


def test_it01_daftar_halte_untuk_pemilih(client):
    r = client.get("/api/rute/halte")
    assert r.status_code == 200
    data = r.json()
    assert [h["nama"] for h in data] == sorted(h["nama"] for h in data)
    harmoni = next(h for h in data if h["nama"] == "Harmoni")
    assert set(harmoni) == {"halte_id", "nama", "lat", "lng", "koridor_list"}
    assert harmoni["koridor_list"] == [1, 2]  # halte transit -> masuk tab "Utama" di kios


def test_it02_rekomendasi_berbentuk_kontrak_frontend(client):
    r = _rekomendasi(client)
    assert r.status_code == 200
    rute = r.json()
    assert len(rute) >= 2
    for x in rute:
        for kunci in ("skor", "jumlah_transit", "estimasi_menit", "rata_kepadatan", "total_jarak_meter", "segmen"):
            assert kunci in x
        for s in x["segmen"]:
            assert s["tipe"] in ("naik", "transit")
            if s["tipe"] == "naik":
                for kunci in ("naik_di", "turun_di", "naik_di_id", "turun_di_id", "koridor_id", "waktu_menit", "segmen_detail"):
                    assert kunci in s
                rek = s["bus_rekomendasi"]
                assert rek is not None
                assert rek["label_kepadatan"] in ("Sepi", "Sedang", "Padat")
                assert isinstance(rek["eta_menit"], int) and rek["eta_menit"] >= 0
            else:
                assert {"transit_di", "transit_di_id", "ke_koridor"} <= set(s)


def test_it03_rute_terurut_dari_yang_paling_lega(client):
    rute = _rekomendasi(client).json()
    pertama, kedua = rute[0], rute[1]
    assert pertama["kategori_kepadatan"] == "sepi"
    assert pertama["rata_kepadatan"] < kedua["rata_kepadatan"]
    # Rute paling lega memakai transit dan lebih lama; rute tercepat (langsung) padat.
    assert pertama["jumlah_transit"] == 1
    assert kedua["jumlah_transit"] == 0 and kedua["estimasi_menit"] < pertama["estimasi_menit"]


def test_it04_label_dan_kategori_bus_sesuai_ambang_backend(client):
    rute = _rekomendasi(client).json()
    bus = [s["bus_rekomendasi"] for x in rute for s in x["segmen"] if s["tipe"] == "naik"]
    for b in bus:
        k = b["kepadatan"]
        harap_label = "Sepi" if k < 0.5 else "Sedang" if k < 0.8 else "Padat"
        harap_kategori = "sepi" if k < 0.5 else "sedang" if k < 0.8 else "padat" if k < 1.0 else "sangat_padat"
        assert b["label_kepadatan"] == harap_label
        assert b["kategori_kepadatan"] == harap_kategori


def test_it05_transit_memakai_jam_tiba_leg_sebelumnya(client):
    rute = _rekomendasi(client).json()
    transit = next(x for x in rute if x["jumlah_transit"] == 1)
    naik = [s for s in transit["segmen"] if s["tipe"] == "naik"]
    leg1, leg2 = naik[0], naik[1]
    tiba_leg1 = leg1["bus_rekomendasi"]["leg_clock_detik"] + (leg1["bus_rekomendasi"]["eta_menit"] + leg1["waktu_menit"]) * 60
    assert leg2["bus_rekomendasi"]["leg_clock_detik"] >= tiba_leg1 - 60  # toleransi pembulatan menit
    assert any(s["tipe"] == "transit" and s["transit_di"] == "Senen" for s in transit["segmen"])


def test_it06_halte_tidak_dikenal_404_dan_halte_sama_400(client):
    r404 = _rekomendasi(client, asal="TIDAK-ADA")
    assert r404.status_code == 404 and isinstance(r404.json()["detail"], str)
    r400 = _rekomendasi(client, asal="HRM", tujuan="HRM")
    assert r400.status_code == 400


def test_it07_halte_tidak_terhubung_404_berpesan_indonesia(client):
    r = _rekomendasi(client, asal="HRM", tujuan="TSP")
    assert r.status_code == 404
    assert r.json()["detail"].startswith("Tidak ditemukan rute dari 'Harmoni'")


@pytest.mark.parametrize("ubah", [{"jam": 24}, {"hari_tipe": "libur"}, {"sim_time": 86400}])
def test_it08_masukan_tidak_valid_422(client, ubah):
    assert _rekomendasi(client, **ubah).status_code == 422


def test_it09_deterministik_dan_waktu_respons(client):
    durasi = []
    hasil = []
    for _ in range(5):
        t0 = time.perf_counter()
        hasil.append(_rekomendasi(client).json())
        durasi.append(time.perf_counter() - t0)
    assert all(h == hasil[0] for h in hasil)
    print(f"durasi_respons_detik maks={max(durasi):.4f} rata={sum(durasi) / len(durasi):.4f}")
    assert max(durasi) < 30  # spesifikasi Bab 4 no. 3 (graf sintetis kecil)


def _baris_tiket():
    # Bentuk sama dengan barisCetakTiket() di frontend/src/lib/tiket.ts.
    return [
        {"teks": "Tiket Rencana Perjalanan", "tebal": True, "besar": True, "tengah": True},
        {"garis": True},
        {"teks": "Dari", "kanan": "Harmoni"},
        {"teks": "Ke", "kanan": "Dukuh Atas"},
        {"teks": "Estimasi", "kanan": "17 menit"},
        {"teks": "Transit", "kanan": "1x"},
        {"garis": True},
        {"teks": "Koridor 2 - Bus ke-1", "tebal": True},
        {"teks": "Naik - Harmoni", "kanan": "08.02"},
        {"teks": "Pindah di Senen ke koridor 4"},
        {"garis": True},
        {"teks": "Jam bersifat perkiraan dan dapat berubah. Selamat jalan!", "tengah": True},
    ]


def test_it10_cetak_tiket_sampai_ke_printer(client):
    r = client.post("/api/print/tiket", json={"baris": _baris_tiket()})
    assert r.status_code == 200 and r.json() == {"status": "ok"}
    assert len(app_offline.TERCETAK) == 1
    data = app_offline.TERCETAK[0]
    assert data.startswith(b"\x1b\x40")  # ESC @ (inisialisasi printer)
    for teks in (b"Tiket Rencana Perjalanan", b"Harmoni", b"Dukuh Atas", b"Pindah di Senen ke koridor 4"):
        assert teks in data


def test_it11_printer_gagal_503_dan_tiket_kosong_422(client):
    app_offline.PRINTER_MATI["aktif"] = True
    r = client.post("/api/print/tiket", json={"baris": _baris_tiket()})
    assert r.status_code == 503
    assert client.post("/api/print/tiket", json={"baris": []}).status_code == 422
    assert app_offline.TERCETAK == []
