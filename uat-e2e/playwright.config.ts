import path from 'node:path';

import { defineConfig, devices } from '@playwright/test';

// Frontend kios dijalankan dari repo aplikasi TANPA mengubahnya: hanya variabel lingkungan proses
// yang diberikan (Next.js tidak menimpa variabel proses dengan isi .env.local).
const FRONTEND_DIR = path.resolve(__dirname, '../frontend');
const BACKEND_PY = process.env.UJI_PYTHON ?? path.resolve(__dirname, '../backend/venv/Scripts/python.exe');
const PORT = Number(process.env.UJI_PORT ?? 3100);

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1, // satu server dev Next.js; urutan stabil untuk pengukuran durasi
  retries: 0, // tanpa pengulangan otomatis: kegagalan dilaporkan apa adanya
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['json', { outputFile: 'hasil/hasil.json' }]],
  outputDir: 'hasil/artefak',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'kios',
      testIgnore: [/ponsel\.spec\.ts/, /kontrak-backend\.spec\.ts/, /backend-nyata\.spec\.ts/],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'ponsel',
      testMatch: /ponsel\.spec\.ts/,
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'kontrak-backend',
      testMatch: /kontrak-backend\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    // Hanya bila UJI_BACKEND_NYATA=1: memakai backend ASLI dan Supabase (lihat webServer di bawah).
    ...(process.env.UJI_BACKEND_NYATA === '1'
      ? [
          {
            name: 'backend-nyata',
            testMatch: /backend-nyata\.spec\.ts/,
            use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
          },
        ]
      : []),
  ],
  webServer: [
    {
      // UJI_MODE=prod: melayani build produksi (`next build` harus dijalankan lebih dulu dengan
      // NEXT_PUBLIC_API_URL dan NEXT_PUBLIC_MODE_DEMO yang sama, karena nilainya tertanam saat build).
      command: process.env.UJI_MODE === 'prod' ? `npm run start -- --port ${PORT}` : `npm run dev -- --port ${PORT}`,
      cwd: FRONTEND_DIR,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        NEXT_PUBLIC_API_URL: 'http://localhost:8000', // dijawab backend tiruan (page.route)
        NEXT_PUBLIC_MODE_DEMO: 'false', // kios publik: tanpa kontrol demo
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
    {
      // Backend ASLI (router + layanan) dengan data sintetis, tanpa Supabase; dipakai proyek kontrak-backend.
      command: `"${BACKEND_PY}" -m uvicorn app_offline:app --host 127.0.0.1 --port 8001`,
      cwd: path.resolve(__dirname, 'integrasi'),
      url: 'http://127.0.0.1:8001/api/rute/halte',
      reuseExistingServer: false,
      timeout: 60_000,
    },
    ...(process.env.UJI_BACKEND_NYATA === '1'
      ? [
          {
            // Backend ASLI (main.py) + Supabase dari backend/.env. Printer dipalsukan (COM99) agar tidak ada yang tercetak.
            command: `"${BACKEND_PY}" -m uvicorn main:app --host 127.0.0.1 --port 8002`,
            cwd: path.resolve(__dirname, '../backend'),
            url: 'http://127.0.0.1:8002/api/rute/halte',
            reuseExistingServer: false,
            timeout: 180_000,
            env: { PRINTER_PORT: 'COM99', ALLOWED_ORIGINS: `http://localhost:${PORT}` },
          },
        ]
      : []),
  ],
});
