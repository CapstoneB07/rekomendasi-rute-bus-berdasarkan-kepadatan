# uat-e2e

Pengujian otomatis sisi pengguna (calon penumpang) untuk kios rute bus, terletak di repo aplikasi dan menguji
`../frontend` dan `../backend` (keduanya tidak diubah; hanya dijalankan/di-import).

| Folder | Isi |
|---|---|
| `tests/*.spec.ts` | Acceptance test Playwright AT-01..AT-15 (proyek `kios`, `ponsel`, `kontrak-backend`) |
| `tests/mock-backend.ts` | Backend tiruan via `page.route`; memblokir semua permintaan ke luar localhost |
| `tests/fixtures/*.json` | Respons tiruan, dibangkitkan dari router FastAPI asli (`integrasi/buat_fixture.py`) |
| `integrasi/app_offline.py` | Router + layanan backend asli dengan data sintetis, tanpa Supabase/MQTT/printer fisik |
| `integrasi/test_integrasi_jalur_pengguna.py` | Integration test IT-01..IT-11 (pytest + FastAPI TestClient) |

## Menjalankan

Prasyarat: `npm install` di `../frontend` dan venv backend di
`../backend/venv` sudah ada.

```bash
npm install
npx playwright install chromium      # bila browser belum ada
npx playwright test --reporter=list  # menyalakan next dev (port 3100) dan uvicorn offline (port 8001)

# mode produksi: bangun dulu, lalu jalankan dengan UJI_MODE=prod (next start)
(cd ../frontend && NEXT_PUBLIC_API_URL=http://localhost:8000 NEXT_PUBLIC_MODE_DEMO=false npx next build)
UJI_MODE=prod npx playwright test --reporter=list

# integration test offline
cd integrasi && ../../backend/venv/Scripts/python.exe -m pytest -v -p no:cacheprovider

# bangkitkan ulang fixture (opsional)
cd integrasi
../../backend/venv/Scripts/python.exe buat_fixture.py halte  ../tests/fixtures/halte.json
../../backend/venv/Scripts/python.exe buat_fixture.py normal ../tests/fixtures/rekomendasi_normal.json
../../backend/venv/Scripts/python.exe buat_fixture.py batas  ../tests/fixtures/rekomendasi_batas.json
```

Tangkapan layar disimpan ke `uat-e2e/hasil/gambar` (ubah dengan
variabel `UJI_FOLDER_GAMBAR`). Log eksekusi tersimpan di `hasil/`.

Catatan: frontend dijalankan dengan `NEXT_PUBLIC_MODE_DEMO=false` dan
`NEXT_PUBLIC_API_URL=http://localhost:8000` (dicegat backend tiruan); jam kios dibekukan pada
08.00 melalui `/api/waktu` tiruan. Peta dasar (tile OpenFreeMap) sengaja diblokir, sehingga
panel peta menampilkan "Peta belum dapat dimuat". AT-14 sengaja menguji kesesuaian label
kepadatan dengan spesifikasi Bab 4 no. 5 dan saat ini gagal (temuan, bukan galat skrip).
