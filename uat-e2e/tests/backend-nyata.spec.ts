// AR-01..AR-05: alur inti antarmuka (build produksi) terhadap backend ASLI (main.py, FastAPI) dengan
// data Supabase produksi, port 8002. Tidak ada tiruan data: semua /api/* diteruskan apa adanya.
// Satu pengecualian demi keselamatan: POST /api/print/tiket TIDAK diteruskan (dicegat dan dicatat)
// agar tidak ada yang tercetak di printer fisik; port printer backend juga dipalsukan (PRINTER_PORT=COM99).
// Karena data nyata/simulasi berubah, pernyataan dibuat terhadap respons backend yang sama (bukan angka tetap).
import { expect, test, type Page } from '@playwright/test';

import { bukaBeranda, cariRute, rekam } from './bantu';

const BACKEND = 'http://127.0.0.1:8002';
const TUJUAN = 'Dukuh Atas';

type Naik = {
  tipe: 'naik';
  koridor_id: number | string;
  naik_di: string;
  turun_di: string;
  waktu_menit: number;
  bus_rekomendasi?: { label_kepadatan?: string; eta_menit: number } | null;
};
type Rute = { estimasi_menit: number; rata_kepadatan: number; segmen: ({ tipe: string } & Partial<Naik>)[] };

async function pasangBackendNyata(page: Page) {
  const tercetak: { baris: string[] }[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'bluetooth', { get: () => undefined, configurable: true });
  });
  // Layanan luar (tile peta, dll.) diblokir; hanya localhost.
  await page.route(
    (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
    (route) => route.abort('blockedbyclient'),
  );
  await page.route(/:8000\/api\//, async (route) => {
    const req = route.request();
    if (req.method() === 'POST' && req.url().includes('/api/print/')) {
      tercetak.push(req.postDataJSON());
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ status: 'ok' }),
      });
    }
    const response = await route.fetch({ url: req.url().replace(/^http:\/\/localhost:8000/, BACKEND) });
    await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
  });
  return tercetak;
}

// Menjalankan pencarian dan menangkap respons rekomendasi asli yang diterima antarmuka.
async function cariDanTangkap(page: Page): Promise<{ rute: Rute[]; detik: number }> {
  const mulai = Date.now();
  const resp = page.waitForResponse((r) => r.url().includes('/api/rute/rekomendasi') && r.request().method() === 'POST');
  await cariRute(page);
  const rute = (await (await resp).json()) as Rute[];
  await expect(page.getByRole('button', { name: /^Rencana koridor/ }).first()).toBeVisible();
  return { rute, detik: (Date.now() - mulai) / 1000 };
}

// Data nyata memiliki ratusan halte: pilih lewat tab huruf awal lalu telusuri halaman "Berikutnya" sampai kartunya muncul.
async function pilihTujuan(page: Page, nama: string) {
  await page.getByRole('button', { name: /^(Pilih tujuan|Tujuan: )/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Pilih halte tujuan' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: nama[0].toUpperCase(), exact: true }).click();
  const tombol = dialog.getByRole('button', { name: nama, exact: true });
  const berikut = dialog.getByRole('button', { name: 'Berikutnya' });
  for (let i = 0; i < 20 && !(await tombol.isVisible()) && (await berikut.isEnabled()); i++) await berikut.click();
  await tombol.click();
  await expect(dialog).toBeHidden();
}

const naikDari = (r: Rute) => r.segmen.filter((s): s is Naik & { tipe: 'naik' } => s.tipe === 'naik');

test.describe('Backend asli + Supabase produksi', () => {
  test('AR-01 Daftar halte nyata termuat dan asal kios Harmoni', async ({ page, request }) => {
    await pasangBackendNyata(page);
    const halte = (await (await request.get(`${BACKEND}/api/rute/halte`)).json()) as { nama: string }[];
    expect(halte.length).toBeGreaterThan(100);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Pilih tujuan' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Cari Rute' })).toBeDisabled();
    await expect(page.getByText('Harmoni').first()).toBeVisible(); // halte asal bawaan kios
    await pilihTujuan(page, TUJUAN);
    await expect(page.getByRole('button', { name: 'Cari Rute' })).toBeEnabled();
    test.info().annotations.push({ type: 'jumlah_halte_backend', description: String(halte.length) });
  });

  test('AR-02 Rekomendasi nyata: daftar rencana sesuai respons backend dan waktu respons di bawah 30 detik', async ({ page }) => {
    await pasangBackendNyata(page);
    await bukaBeranda(page);
    await pilihTujuan(page, TUJUAN);
    const { rute, detik } = await cariDanTangkap(page);
    expect(rute.length).toBeGreaterThan(0);
    const kartuUI = page.getByRole('button', { name: /^Rencana koridor/ });
    const tampil = await kartuUI.count();
    expect(tampil).toBe(Math.min(rute.length, 2)); // 2 kartu per halaman
    // Kartu pertama = rute pertama respons asli: koridor, menit, tarif, dan label kepadatan yang dikenal.
    const label = await kartuUI.first().getAttribute('aria-label');
    const koridor = naikDari(rute[0]).map((n) => n.koridor_id).join(' lalu ');
    expect(label).toContain(`koridor ${koridor}`);
    expect(label).toContain(`${rute[0].estimasi_menit} menit`);
    expect(label).toMatch(/kepadatan (Sepi|Sedang|Padat)/);
    await expect(kartuUI.first()).toContainText('Rp3.500');
    expect(detik).toBeLessThan(30); // Bab 4 no. 3
    await rekam(page, 'AR-02_daftar_rencana_backend_nyata');
    test.info().annotations.push(
      { type: 'waktu_respons_detik', description: detik.toFixed(2) },
      { type: 'jumlah_rencana', description: String(rute.length) },
    );
  });

  test('AR-03 Detail rencana nyata memuat halte naik/turun dari respons backend', async ({ page }) => {
    await pasangBackendNyata(page);
    await bukaBeranda(page);
    await pilihTujuan(page, TUJUAN);
    const { rute } = await cariDanTangkap(page);
    await page.getByRole('button', { name: /^Lihat detail rencana/ }).first().click();
    for (const n of naikDari(rute[0])) {
      await expect(page.getByText(n.naik_di!).first()).toBeVisible();
      await expect(page.getByText(n.turun_di!).first()).toBeVisible();
    }
    await rekam(page, 'AR-03_detail_rencana_backend_nyata');
  });

  test('AR-04 Tiket: isi pratinjau dan permintaan cetak memuat asal, tujuan, dan estimasi nyata (tanpa mencetak)', async ({ page }) => {
    const tercetak = await pasangBackendNyata(page);
    await bukaBeranda(page);
    await pilihTujuan(page, TUJUAN);
    const { rute } = await cariDanTangkap(page);
    await page.getByRole('button', { name: /^Lihat detail rencana/ }).first().click();
    await page.getByRole('button', { name: 'Cetak Informasi' }).click();
    const tiket = page.getByRole('dialog', { name: 'Tiket perjalanan' });
    await expect(tiket).toContainText('Harmoni');
    await expect(tiket).toContainText(TUJUAN);
    await expect(tiket).toContainText(`${rute[0].estimasi_menit} menit`);
    await tiket.getByRole('button', { name: 'Cetak' }).click();
    await expect(tiket).toBeHidden();
    expect(tercetak).toHaveLength(1);
    const teks = JSON.stringify(tercetak[0]);
    for (const t of ['Harmoni', TUJUAN, `${rute[0].estimasi_menit} menit`]) expect(teks).toContain(t);
    await rekam(page, 'AR-04_tiket_backend_nyata');
  });

  test('AR-05 Waktu respons dari ketukan Cari Rute sampai daftar tampil pada beberapa tujuan nyata', async ({ page }) => {
    await pasangBackendNyata(page);
    const tujuan = ['Dukuh Atas', 'Kampung Melayu', 'Blok M'];
    const hasil: string[] = [];
    for (const t of tujuan) {
      await bukaBeranda(page);
      await pilihTujuan(page, t);
      const { detik } = await cariDanTangkap(page);
      expect(detik, `waktu respons ${t}`).toBeLessThan(30);
      hasil.push(`${t}=${detik.toFixed(2)}`);
    }
    test.info().annotations.push({ type: 'waktu_respons_per_tujuan_detik', description: hasil.join('; ') });
  });
});
