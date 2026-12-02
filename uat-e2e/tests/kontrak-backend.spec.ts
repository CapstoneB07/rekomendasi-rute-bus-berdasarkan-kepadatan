// AT-15: alur inti antarmuka terhadap backend ASLI (router FastAPI + mesin rute + pemilih bus +
// penyusun ESC/POS) yang dijalankan offline dengan data sintetis (integrasi/app_offline.py, port 8001).
// Hanya /api/rute/* dan /api/print/* yang diteruskan ke backend tersebut; endpoint sinkronisasi
// operator/waktu tetap ditiru karena di luar lingkup pengguna.
import { expect, test } from '@playwright/test';

import { bukaBeranda, cariRute, kartu, pilihTujuan, rekam } from './bantu';
import { pasangBackendTiruan } from './mock-backend';

const BACKEND = 'http://127.0.0.1:8001';

test('AT-15 Alur inti terhadap backend offline nyata: rekomendasi terurut kepadatan dan tiket sampai ke printer', async ({ page, request }) => {
  await pasangBackendTiruan(page);
  await page.route(/:8000\/api\/(rute|print)\//, async (route) => {
    const url = route.request().url().replace(/^http:\/\/localhost:8000/, BACKEND);
    const response = await route.fetch({ url });
    await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
  });
  const sebelum = (await (await request.get(`${BACKEND}/__uji/tercetak`)).json()).jumlah as number;

  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);

  // Backend menempatkan rencana transit yang sepi di atas rencana langsung yang padat.
  const k1 = kartu(page, '2 lalu 4');
  const k2 = kartu(page, '1');
  await expect(k1).toBeVisible();
  for (const t of ['17 menit', 'Rp3.500', '1× transit', 'Paling lega', '28% Sepi']) await expect(k1).toContainText(t);
  for (const t of ['10 menit', 'Tercepat', '88% Padat']) await expect(k2).toContainText(t);
  const urutan = await page.getByRole('button', { name: /^Rencana koridor/ }).evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')));
  expect(urutan).toEqual([
    'Rencana koridor 2 lalu 4, 17 menit, kepadatan Sepi',
    'Rencana koridor 1, 10 menit, kepadatan Padat',
  ]);
  await rekam(page, 'AT-15_backend_offline_daftar');

  await page.getByRole('button', { name: /^Lihat detail rencana koridor 2 lalu 4/ }).click();
  await expect(page.getByText('Pindah bus di Senen ke koridor 4')).toBeVisible();
  await page.getByRole('button', { name: 'Cetak Informasi' }).click();
  const tiket = page.getByRole('dialog', { name: 'Tiket perjalanan' });
  await tiket.getByRole('button', { name: 'Cetak' }).click();
  await expect(tiket).toBeHidden();

  const hasil = await (await request.get(`${BACKEND}/__uji/tercetak`)).json();
  expect(hasil.jumlah).toBe(sebelum + 1);
  for (const t of ['Tiket Rencana Perjalanan', 'Harmoni', 'Dukuh Atas', '17 menit', 'Pindah di Senen ke koridor 4'])
    expect(hasil.terakhir).toContain(t);
});
