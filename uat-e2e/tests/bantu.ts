import fs from 'node:fs';
import path from 'node:path';

import { expect, type Page } from '@playwright/test';

// Tangkapan layar bukti per skenario (PNG) untuk laporan.
export const FOLDER_GAMBAR = process.env.UJI_FOLDER_GAMBAR ?? path.resolve(__dirname, '../hasil/gambar');

export async function rekam(page: Page, nama: string) {
  fs.mkdirSync(FOLDER_GAMBAR, { recursive: true });
  // animations: 'disabled' menuntaskan animasi masuk layar agar gambar tidak setengah transparan.
  await page.screenshot({ path: path.join(FOLDER_GAMBAR, `${nama}.png`), animations: 'disabled' });
}

export async function bukaBeranda(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Cari Rute Bus yang Nyaman' })).toBeVisible();
  // Daftar halte termuat bila tombol tujuan sudah aktif.
  await expect(page.getByRole('button', { name: 'Pilih tujuan' })).toBeEnabled();
}

export async function pilihTujuan(page: Page, nama: string, tab = '★ Utama') {
  await page.getByRole('button', { name: /^(Pilih tujuan|Tujuan: )/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Pilih halte tujuan' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: tab }).click();
  await dialog.getByRole('button', { name: nama, exact: true }).click();
  await expect(dialog).toBeHidden();
}

export async function cariRute(page: Page) {
  await page.getByRole('button', { name: 'Cari Rute' }).click();
}

export const kartu = (page: Page, awalanKoridor: string) =>
  page.getByRole('button', { name: new RegExp(`^Rencana koridor ${awalanKoridor},`) });
