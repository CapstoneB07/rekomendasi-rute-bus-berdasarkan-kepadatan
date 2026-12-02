// Acceptance test sisi pengguna (calon penumpang) pada tata letak kios layar lebar.
// Satu user story = satu skenario (AT-xx). Backend ditiru (lihat mock-backend.ts).
import { expect, test } from '@playwright/test';

import { bukaBeranda, cariRute, kartu, pilihTujuan, rekam } from './bantu';
import { pasangBackendTiruan } from './mock-backend';
import rekomendasiBatas from './fixtures/rekomendasi_batas.json';
import rekomendasiNormal from './fixtures/rekomendasi_normal.json';

test('AT-01 Beranda: tombol Cari Rute nonaktif sebelum tujuan dipilih', async ({ page }) => {
  await pasangBackendTiruan(page);
  await bukaBeranda(page);
  await expect(page.getByText('Harmoni').first()).toBeVisible(); // halte asal = lokasi kios
  await expect(page.getByText('Sentuh untuk memilih tujuan…')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cari Rute' })).toBeDisabled();
  await rekam(page, 'AT-01_beranda');

  await pilihTujuan(page, 'Dukuh Atas');
  await expect(page.getByRole('button', { name: 'Tujuan: Dukuh Atas. Sentuh untuk mengganti' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cari Rute' })).toBeEnabled();
});

test('AT-02 Pemilih halte: tab, paginasi, halte asal nonaktif, tutup dengan Kembali/Escape', async ({ page }) => {
  await pasangBackendTiruan(page);
  await bukaBeranda(page);
  await page.getByRole('button', { name: 'Pilih tujuan' }).click();
  const dialog = page.getByRole('dialog', { name: 'Pilih halte tujuan' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');

  // Dibuka di tab "Utama" (halte transit); halte asal tidak dapat dipilih dan diberi alasan.
  await expect(dialog.getByRole('tab', { name: '★ Utama' })).toHaveAttribute('aria-selected', 'true');
  const asal = dialog.getByRole('button', { name: /^Harmoni/ });
  await expect(asal).toBeDisabled();
  await expect(asal).toContainText('Halte asal');
  await rekam(page, 'AT-02_pemilih_halte_utama');

  // Tab huruf "S": 14 halte -> 2 halaman (12 per halaman).
  await dialog.getByRole('tab', { name: 'S', exact: true }).click();
  await expect(dialog.getByText('Halaman 1 dari 2')).toBeVisible();
  const grid = dialog.locator('[class*="grid-cols-4"]');
  await expect(grid.getByRole('button')).toHaveCount(12);
  await expect(dialog.getByRole('button', { name: 'Sebelumnya' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Berikutnya' }).click();
  await expect(dialog.getByText('Halaman 2 dari 2')).toBeVisible();
  await expect(grid.getByRole('button')).toHaveCount(2);
  await expect(dialog.getByRole('button', { name: 'Berikutnya' })).toBeDisabled();
  await rekam(page, 'AT-02_pemilih_halte_paginasi');

  // Kembali menutup tanpa memilih; Escape juga menutup.
  await dialog.getByRole('button', { name: 'Kembali' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Pilih tujuan' }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Cari Rute' })).toBeDisabled();
});

test('AT-03 Cari rute: tampilan memuat lalu daftar rencana dengan tarif, label, dan bar kepadatan', async ({ page }) => {
  const mock = await pasangBackendTiruan(page);
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  const t0 = Date.now();
  await cariRute(page);

  const memuat = page.getByRole('status').filter({ hasText: 'Mencari rute terbaik' });
  await expect(memuat).toContainText('Mencari rute terbaik');
  await expect(memuat).toContainText('Sebentar ya, kami cek bus dan kepadatannya.');
  await rekam(page, 'AT-03_memuat');

  const k1 = kartu(page, '2 lalu 4');
  await expect(k1).toBeVisible();
  const detikTampil = (Date.now() - t0) / 1000;
  test.info().annotations.push({ type: 'waktu_tampil_daftar_detik', description: detikTampil.toFixed(2) });
  expect(detikTampil).toBeLessThan(30); // spesifikasi Bab 4 no. 3 (dengan backend tiruan)

  // Permintaan ke backend sesuai kontrak.
  expect(mock.permintaanRekomendasi[0]).toMatchObject({
    halte_asal: 'HRM',
    halte_tujuan: 'DKA',
    jam: 8,
    sim_time: 8 * 3600,
    live: false,
  });

  await expect(page.getByRole('heading', { name: 'Rencana' })).toBeVisible();
  await expect(page.getByText('1/2')).toBeVisible(); // 3 rencana, 2 per halaman
  await expect(k1).toHaveAccessibleName('Rencana koridor 2 lalu 4, 17 menit, kepadatan Sepi');
  for (const t of ['17 menit', 'Rp3.500', '1× transit', 'Paling lega', '28% Sepi']) await expect(k1).toContainText(t);
  const k2 = kartu(page, '9');
  for (const t of ['13 menit', 'Rp3.500', '60% Sedang']) await expect(k2).toContainText(t);
  await rekam(page, 'AT-03_daftar_rencana');

  await page.getByRole('button', { name: 'Halaman berikutnya' }).click();
  const k3 = kartu(page, '1');
  for (const t of ['10 menit', 'Rp3.500', 'Tercepat', '88% Padat']) await expect(k3).toContainText(t);
  await rekam(page, 'AT-03_daftar_rencana_hal2');
});

test('AT-04 Ketuk kartu menampilkan rencana di peta; ketuk lagi membuka detail', async ({ page }) => {
  await pasangBackendTiruan(page);
  await bukaBeranda(page);
  const kolomPeta = page.locator('main > div').first();
  await expect(kolomPeta).toBeHidden(); // di beranda peta disembunyikan
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);

  const k1 = kartu(page, '2 lalu 4');
  const k2 = kartu(page, '9');
  await expect(k1).toHaveAttribute('aria-pressed', 'true'); // rencana pertama aktif secara bawaan
  await expect(kolomPeta).toBeVisible();
  await k2.click();
  await expect(k2).toHaveAttribute('aria-pressed', 'true');
  await expect(k1).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('heading', { name: 'Rencana' })).toBeVisible(); // masih di daftar
  await rekam(page, 'AT-04_kartu_aktif');
  await k2.click(); // kartu aktif diketuk lagi -> detail
  await expect(page.getByText('Ke Dukuh Atas')).toBeVisible();
  await expect(page.getByText('Naik di Harmoni')).toBeVisible();
});

test('AT-05 Detail rencana: naik, turun, pindah bus, ETA, dan label kepadatan', async ({ page }) => {
  await pasangBackendTiruan(page);
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);
  await page.getByRole('button', { name: /^Lihat detail rencana koridor 2 lalu 4/ }).click();

  await expect(page.getByText('Ke Dukuh Atas')).toBeVisible();
  const kartuLeg = page.locator('dl').filter({ hasText: 'Naik di' });
  await expect(kartuLeg).toHaveCount(2);
  await expect(kartuLeg.nth(0)).toContainText('Naik di Harmoni');
  await expect(kartuLeg.nth(0)).toContainText('08.02');
  await expect(kartuLeg.nth(0)).toContainText('Turun di Senen');
  await expect(kartuLeg.nth(0)).toContainText('08.09');
  await expect(page.getByText('Pindah bus di Senen ke koridor 4')).toBeVisible();
  await expect(kartuLeg.nth(1)).toContainText('Naik di Senen');
  await expect(kartuLeg.nth(1)).toContainText('08.15');
  await expect(kartuLeg.nth(1)).toContainText('Turun di Dukuh Atas');
  await expect(kartuLeg.nth(1)).toContainText('08.25');
  await expect(page.getByText('2 menit lagi')).toBeVisible();
  await expect(page.getByText('6 menit lagi')).toBeVisible();
  await expect(page.getByText('Bus ke-1')).toHaveCount(2);
  await expect(page.getByText('Sepi', { exact: true })).toHaveCount(2);
  await rekam(page, 'AT-05_detail_rencana');

  await page.getByRole('button', { name: 'Kembali' }).click();
  await expect(page.getByRole('heading', { name: 'Rencana' })).toBeVisible();
});

test('AT-06 Cetak Informasi: pratinjau tiket lalu Cetak mengirim baris yang benar ke /api/print/tiket', async ({ page }) => {
  const mock = await pasangBackendTiruan(page);
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);
  await page.getByRole('button', { name: /^Lihat detail rencana koridor 2 lalu 4/ }).click();
  await page.getByRole('button', { name: 'Cetak Informasi' }).click();

  const tiket = page.getByRole('dialog', { name: 'Tiket perjalanan' });
  await expect(tiket).toBeVisible();
  await expect(tiket).toHaveAttribute('aria-modal', 'true');
  for (const t of ['Tiket Rencana Perjalanan', 'Dari', 'Harmoni', 'Ke', 'Dukuh Atas', 'Berangkat', '08.02', 'Tiba (perkiraan)', '08.25', 'Estimasi', '17 menit', 'Transit', '1x', 'Koridor 2 · Bus ke-1', 'Pindah di Senen ke koridor 4', 'Koridor 4 · Bus ke-1'])
    await expect(tiket).toContainText(t);
  await rekam(page, 'AT-06_pratinjau_tiket');

  await tiket.getByRole('button', { name: 'Cetak' }).click();
  await expect(tiket).toBeHidden(); // sukses -> dialog tertutup
  expect(mock.permintaanCetak).toHaveLength(1);
  const baris = mock.permintaanCetak[0].baris;
  expect(baris[0]).toEqual({ teks: 'Tiket Rencana Perjalanan', tebal: true, besar: true, tengah: true });
  expect(baris[2]).toMatchObject({ teks: 'Dicetak' });
  expect(baris.slice(4, 10)).toEqual([
    { teks: 'Dari', kanan: 'Harmoni' },
    { teks: 'Ke', kanan: 'Dukuh Atas' },
    { teks: 'Berangkat', kanan: '08.02' },
    { teks: 'Tiba (perkiraan)', kanan: '08.25' },
    { teks: 'Estimasi', kanan: '17 menit' },
    { teks: 'Transit', kanan: '1x' },
  ]);
  expect(baris.slice(11, 18)).toEqual([
    { teks: 'Koridor 2 - Bus ke-1', tebal: true },
    { teks: 'Naik - Harmoni', kanan: '08.02' },
    { teks: 'Turun - Senen', kanan: '08.09' },
    { teks: 'Pindah di Senen ke koridor 4' },
    { teks: 'Koridor 4 - Bus ke-1', tebal: true },
    { teks: 'Naik - Senen', kanan: '08.15' },
    { teks: 'Turun - Dukuh Atas', kanan: '08.25' },
  ]);
  expect(baris.at(-1)).toEqual({ teks: 'Jam bersifat perkiraan dan dapat berubah. Selamat jalan!', tengah: true });
});

test('AT-07 Cetak gagal (printer tidak terjangkau) menampilkan galat dan pratinjau tetap terbuka', async ({ page }) => {
  const mock = await pasangBackendTiruan(page, { cetak: { status: 503, body: { detail: 'COM13 tidak dapat dibuka' } } });
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);
  await page.getByRole('button', { name: /^Lihat detail rencana koridor 2 lalu 4/ }).click();
  await page.getByRole('button', { name: 'Cetak Informasi' }).click();
  const tiket = page.getByRole('dialog', { name: 'Tiket perjalanan' });
  await tiket.getByRole('button', { name: 'Cetak' }).click();
  await expect(tiket.getByRole('alert')).toHaveText(
    'Printer tidak dapat dihubungi. Pastikan printer menyala dan sudah ter-pairing, lalu ulangi.',
  );
  await expect(tiket).toBeVisible();
  await expect(tiket.getByRole('button', { name: 'Cetak' })).toBeEnabled(); // dapat diulang
  expect(mock.permintaanCetak).toHaveLength(1);
  await rekam(page, 'AT-07_cetak_gagal');
  await tiket.getByRole('button', { name: 'Tutup' }).click();
  await expect(tiket).toBeHidden();
});

test('AT-08 Ubah tujuan dari daftar rencana mempertahankan tujuan lama dan mencari ulang', async ({ page }) => {
  const mock = await pasangBackendTiruan(page);
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);
  await expect(kartu(page, '2 lalu 4')).toBeVisible();
  await page.getByRole('button', { name: 'Ubah tujuan' }).click();
  await expect(page.getByRole('button', { name: 'Tujuan: Dukuh Atas. Sentuh untuk mengganti' })).toBeVisible();
  await pilihTujuan(page, 'Senen');
  await cariRute(page);
  await expect(page.getByRole('heading', { name: 'Rencana' })).toBeVisible();
  await expect.poll(() => mock.permintaanRekomendasi.at(-1)?.halte_tujuan).toBe('SEN');
});

test('AT-09 Galat 404: "Rute tidak ditemukan" dengan jalan keluar Ubah tujuan', async ({ page }) => {
  const pesan = "Tidak ditemukan rute dari 'Harmoni' ke 'Dukuh Atas' dalam batas 3 koridor.";
  await pasangBackendTiruan(page, { rekomendasi: { status: 404, body: { detail: pesan } } });
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);
  const galat = page.getByRole('alert').filter({ hasText: /Rute tidak ditemukan|Layanan sedang bermasalah/ });
  await expect(galat).toContainText('Rute tidak ditemukan');
  await expect(galat).toContainText(pesan);
  await expect(galat.getByRole('button', { name: 'Coba lagi' })).toHaveCount(0);
  await rekam(page, 'AT-09_galat_404');
  await galat.getByRole('button', { name: 'Ubah tujuan' }).click();
  await expect(page.getByRole('heading', { name: 'Cari Rute Bus yang Nyaman' })).toBeVisible();
});

test('AT-10 Galat 500: "Layanan sedang bermasalah" lalu Coba lagi memulihkan daftar', async ({ page }) => {
  const mock = await pasangBackendTiruan(page, { rekomendasi: { status: 500, body: { detail: 'Internal Server Error' } } });
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);
  const galat = page.getByRole('alert').filter({ hasText: /Rute tidak ditemukan|Layanan sedang bermasalah/ });
  await expect(galat).toContainText('Layanan sedang bermasalah');
  await expect(galat).toContainText('Rute belum dapat dimuat. Periksa koneksi, lalu coba lagi.');
  const jumlahGagal = mock.permintaanRekomendasi.length; // termasuk 1 percobaan ulang otomatis react-query
  test.info().annotations.push({ type: 'permintaan_sebelum_galat', description: String(jumlahGagal) });
  await rekam(page, 'AT-10_galat_500');

  mock.rekomendasi = { status: 200, body: rekomendasiNormal };
  await galat.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(kartu(page, '2 lalu 4')).toBeVisible();
  await expect(galat).toHaveCount(0);
});

test('AT-11 Reset otomatis: peringatan pada 50 detik, sentuhan memperpanjang, beranda pada 60 detik', async ({ page }) => {
  await page.clock.install();
  await pasangBackendTiruan(page, { rekomendasi: { status: 200, body: rekomendasiNormal } });
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);
  await expect(kartu(page, '2 lalu 4')).toBeVisible();

  // Bekukan jam lalu satu sentuhan sebagai titik nol diam.
  const t0 = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(t0 + 1000);
  await page.getByRole('heading', { name: 'Rencana' }).click();
  const peringatan = page.getByText('Masih di sana?');

  await page.clock.runFor(45_000);
  await expect(peringatan).toBeHidden();
  await page.clock.runFor(5_500); // 50,5 detik diam
  await expect(peringatan).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Masih di sana?' })).toContainText('Layar kembali ke awal dalam 10 detik.');
  await rekam(page, 'AT-11_peringatan_idle');

  // Sentuhan di mana saja menutup peringatan dan memulai hitungan dari nol.
  await page.mouse.click(640, 400);
  await expect(peringatan).toBeHidden();
  await page.clock.runFor(45_000);
  await expect(peringatan).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Rencana' })).toBeVisible();

  await page.clock.runFor(15_500); // 60,5 detik sejak sentuhan terakhir
  await expect(page.getByRole('heading', { name: 'Cari Rute Bus yang Nyaman' })).toBeVisible();
  await expect(page.getByText('Sentuh untuk memilih tujuan…')).toBeVisible(); // tujuan pengguna sebelumnya dihapus
  await expect(page.getByRole('button', { name: 'Cari Rute' })).toBeDisabled();
});

test('AT-13 Aksesibilitas dasar: dialog berperan modal dan semua tombol bernama', async ({ page }) => {
  await pasangBackendTiruan(page);
  await bukaBeranda(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');

  const tanpaNama = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter((b) => b.offsetParent !== null || getComputedStyle(b).position === 'fixed')
        .filter((b) => !(b.getAttribute('aria-label') || b.textContent || '').trim())
        .map((b) => b.outerHTML.slice(0, 80)),
    );

  expect(await tanpaNama()).toEqual([]);
  await page.getByRole('button', { name: 'Pilih tujuan' }).click();
  await expect(page.getByRole('dialog', { name: 'Pilih halte tujuan' })).toHaveAttribute('aria-modal', 'true');
  await expect(page.getByRole('tablist', { name: 'Kelompok halte' })).toBeVisible();
  expect(await tanpaNama()).toEqual([]);
  await page.getByRole('dialog').getByRole('button', { name: 'Dukuh Atas', exact: true }).click();
  await cariRute(page);
  await expect(kartu(page, '2 lalu 4')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Halaman berikutnya' })).toBeVisible();
  expect(await tanpaNama()).toEqual([]);
  await page.getByRole('button', { name: /^Lihat detail rencana koridor 2 lalu 4/ }).click();
  await page.getByRole('button', { name: 'Cetak Informasi' }).click();
  await expect(page.getByRole('dialog', { name: 'Tiket perjalanan' })).toHaveAttribute('aria-modal', 'true');
  expect(await tanpaNama()).toEqual([]);
});

test('AT-14 Label kepadatan di antarmuka sesuai kategori spesifikasi Bab 4 no. 5', async ({ page }) => {
  // Nilai di sekitar ambang: 0,45 (spesifikasi: Sepi) dan 0,75 (spesifikasi: Sedang).
  await pasangBackendTiruan(page, { rekomendasi: { status: 200, body: rekomendasiBatas } });
  await bukaBeranda(page);
  await pilihTujuan(page, 'Dukuh Atas');
  await cariRute(page);
  const k1 = kartu(page, '2 lalu 4');
  const k2 = kartu(page, '9');
  await expect(k1).toBeVisible();
  await rekam(page, 'AT-14_label_kepadatan_batas');

  const teks = async (l: typeof k1) => (await l.innerText()).replace(/\s+/g, ' ');
  const t1 = await teks(k1);
  const t2 = await teks(k2);
  test.info().annotations.push({ type: 'kartu_0.45', description: t1 }, { type: 'kartu_0.75', description: t2 });
  // Label bus di halaman detail berasal dari backend (ambang 0,50/0,80).
  await page.getByRole('button', { name: /^Lihat detail rencana koridor 2 lalu 4/ }).click();
  const labelDetail = await page.locator('span.font-bold', { hasText: /^(Sepi|Sedang|Padat)$/ }).allInnerTexts();
  test.info().annotations.push({ type: 'detail_0.45', description: labelDetail.join(', ') });
  await rekam(page, 'AT-14_label_kepadatan_detail');

  expect.soft(t1, 'kartu rencana 0,45 harus berlabel Sepi').toContain('45% Sepi');
  expect.soft(t2, 'kartu rencana 0,75 harus berlabel Sedang').toContain('75% Sedang');
  expect.soft(labelDetail, 'detail bus 0,45 berlabel Sepi').toEqual(['Sepi', 'Sepi']);
});
