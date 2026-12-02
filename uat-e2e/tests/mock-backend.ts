// Backend tiruan untuk acceptance test: mencegat semua panggilan /api/* dari frontend kios
// dengan page.route dan menjawab dengan data deterministik yang bentuknya sama dengan
// kontrak backend asli (fixture dibangkitkan dari router FastAPI asli, lihat integrasi/buat_fixture.py).
// Semua permintaan ke luar localhost diblokir supaya tidak ada data yang keluar dari mesin uji.
import type { Page, Request } from '@playwright/test';

import halte from './fixtures/halte.json';
import rekomendasiNormal from './fixtures/rekomendasi_normal.json';

export const JAM_SIMULASI = 8 * 3600; // 08.00, dibekukan lewat /api/waktu

export type Jawaban = { status: number; body: unknown; delayMs?: number };

export type Mock = {
  // Jawaban /api/rute/rekomendasi berikutnya (dapat diganti di tengah skenario).
  rekomendasi: Jawaban;
  cetak: Jawaban;
  permintaanRekomendasi: Record<string, unknown>[];
  permintaanCetak: { baris: Record<string, unknown>[] }[];
  diblokir: string[];
};

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify(body),
});

const tunda = (ms?: number) => (ms ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

export async function pasangBackendTiruan(page: Page, awal: Partial<Mock> = {}): Promise<Mock> {
  const mock: Mock = {
    rekomendasi: { status: 200, body: rekomendasiNormal, delayMs: 800 },
    cetak: { status: 200, body: { status: 'ok' } },
    permintaanRekomendasi: [],
    permintaanCetak: [],
    diblokir: [],
    ...awal,
  };

  // Kios di browser tanpa Web Bluetooth mencetak lewat backend (POST /api/print/tiket); jalur itu yang diuji.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'bluetooth', { get: () => undefined, configurable: true });
  });

  // Rute umum dulu; rute yang didaftarkan belakangan diprioritaskan Playwright.
  await page.route(
    (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
    (route) => {
      mock.diblokir.push(route.request().url());
      return route.abort('blockedbyclient');
    },
  );

  await page.route(/:8000\/api\//, async (route) => {
    const req: Request = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });

    if (p === '/api/rute/halte') return route.fulfill(json(halte));
    if (p === '/api/lokasi') return route.fulfill(json({ lokasi: null })); // belum dipilih operator -> bawaan Harmoni
    if (p === '/api/waktu')
      return route.fulfill(
        json({
          keadaan: { is_live: false, is_playing: false, kecepatan: 1, sim_time: JAM_SIMULASI, ts: Date.now() },
          server_now: Date.now(),
        }),
      );
    if (p === '/api/pencarian') return route.fulfill(json({ pencarian: null }));
    if (p === '/api/live/koridor') return route.fulfill(json({ route_codes: [] })); // tidak membuka MQTT
    if (p === '/api/simulation/positions' || p === '/api/live/positions')
      return route.fulfill(json({ type: 'FeatureCollection', features: [], status: 'tersambung' }));
    if (p === '/api/simulation/shapes') return route.fulfill(json({ type: 'FeatureCollection', features: [] }));

    if (p === '/api/rute/rekomendasi' && m === 'POST') {
      mock.permintaanRekomendasi.push(req.postDataJSON());
      const j = mock.rekomendasi;
      await tunda(j.delayMs);
      return route.fulfill(json(j.body, j.status));
    }
    if (p === '/api/print/tiket' && m === 'POST') {
      mock.permintaanCetak.push(req.postDataJSON());
      const j = mock.cetak;
      await tunda(j.delayMs);
      return route.fulfill(json(j.body, j.status));
    }
    return route.fulfill(json({ detail: `tidak ditiru: ${m} ${p}` }, 404));
  });

  return mock;
}
