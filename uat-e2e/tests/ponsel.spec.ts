// AT-12: alur inti pada tata letak ponsel (lebar < 768 px), dijalankan dengan profil perangkat Pixel 7.
import { expect, test } from '@playwright/test';

import { bukaBeranda, cariRute, kartu, rekam } from './bantu';
import { pasangBackendTiruan } from './mock-backend';

test('AT-12 Ponsel: kisi halte 2 kolom, alur inti berjalan, dan sesi tidak di-reset otomatis', async ({ page }) => {
  await page.clock.install();
  const mock = await pasangBackendTiruan(page);
  await bukaBeranda(page);
  const lebarHalaman = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(lebarHalaman[0]).toBeLessThanOrEqual(lebarHalaman[1]); // tanpa gulir horizontal
  await rekam(page, 'AT-12_ponsel_beranda');

  await page.getByRole('button', { name: 'Pilih tujuan' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Pilih halte tujuan' });
  await dialog.getByRole('tab', { name: 'S', exact: true }).tap();
  const grid = dialog.locator('[class*="grid-cols-4"]');
  const kolom = await grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
  expect(kolom).toBe(2);
  await rekam(page, 'AT-12_ponsel_pemilih_halte');
  await dialog.getByRole('tab', { name: '★ Utama' }).tap();
  await dialog.getByRole('button', { name: 'Dukuh Atas', exact: true }).tap();

  await cariRute(page);
  const k1 = kartu(page, '2 lalu 4');
  await expect(k1).toBeVisible();
  await expect(k1).toContainText('28% Sepi');
  await expect(k1).toContainText('Paling lega');
  expect(mock.permintaanRekomendasi).toHaveLength(1);
  await rekam(page, 'AT-12_ponsel_daftar');

  await page.getByRole('button', { name: /^Lihat detail rencana koridor 2 lalu 4/ }).tap();
  await expect(page.getByText('Pindah bus di Senen ke koridor 4')).toBeVisible();
  await page.getByRole('button', { name: 'Cetak Informasi' }).tap();
  await expect(page.getByRole('dialog', { name: 'Tiket perjalanan' })).toContainText('Dukuh Atas');
  await rekam(page, 'AT-12_ponsel_tiket');
  await page.getByRole('button', { name: 'Tutup' }).tap();

  // Ponsel pribadi: 70 detik tanpa sentuhan tidak memunculkan peringatan dan tidak menghapus pencarian.
  await page.clock.fastForward(70_000);
  await page.clock.runFor(1_000);
  await expect(page.getByText('Masih di sana?')).toBeHidden();
  await expect(page.getByText('Ke Dukuh Atas')).toBeVisible();
});
