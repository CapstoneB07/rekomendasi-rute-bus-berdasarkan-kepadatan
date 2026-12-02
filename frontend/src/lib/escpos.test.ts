import { describe, expect, it } from 'vitest';

import { bungkus, susunEscposTeks } from './escpos';

// Acuan dibangkitkan dari backend/services/thermal_printer.py (susun_escpos_teks)
// dengan masukan yang sama, jadi cetak lewat BLE dan lewat backend menghasilkan byte identik.
const hex = (u: Uint8Array) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');

const BARIS = [
  {
    "teks": "Tiket Rencana Perjalanan",
    "tebal": true,
    "besar": true,
    "tengah": true
  },
  {
    "garis": true
  },
  {
    "teks": "Dari",
    "kanan": "Harmoni"
  },
  {
    "teks": "Tiba (perkiraan)",
    "kanan": "16.55"
  },
  {
    "teks": "Halte Tujuan Yang Namanya Sangat Panjang Sekali Sampai Harus Dibungkus Beberapa Baris Karena Melebihi Lebar",
    "kanan": "Pulo Gadung Terminal Utama"
  },
  {
    "teks": "Koridor 1 - Blok M",
    "tebal": true
  },
  {
    "teks": "Naik di Harmoni lalu turun di Kota selama kira-kira dua puluh lima menit perjalanan bus Transjakarta hari ini",
    "tengah": true
  },
  {
    "teks": "Café ganjil",
    "tengah": true
  },
  {
    "teks": "Verylongwordwithoutanyspacesthatexceedsfortyeightcharactersforsureyesindeed"
  },
  {
    "teks": ""
  }
];

const TEKS_ACUAN = '1b401b45011d210120202020202020202020202054696b65742052656e63616e61205065726a616c616e616e1d21001b45000a2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d0a44617269202020202020202020202020202020202020202020202020202020202020202020202020204861726d6f6e690a5469626120287065726b697261616e2920202020202020202020202020202020202020202020202020202031362e35350a48616c74652054756a75616e2059616e67204e616d616e79612053616e6761742050616e6a616e672053656b616c690a53616d70616920486172757320446962756e676b7573204265626572617061204261726973204b6172656e610a4d656c6562696869204c656261720a2020202020202020202020202020202020202020202050756c6f20476164756e67205465726d696e616c205574616d610a1b45014b6f7269646f722031202d20426c6f6b204d1b45000a4e61696b206469204861726d6f6e69206c616c7520747572756e206469204b6f74612073656c616d61206b6972612d0a202020206b697261206475612070756c7568206c696d61206d656e6974207065726a616c616e616e206275730a202020202020202020202020205472616e736a616b61727461206861726920696e690a2020202020202020202020202020202020204361663f2067616e6a696c0a566572796c6f6e67776f7264776974686f7574616e797370616365737468617465786365656473666f727479656967680a7463686172616374657273666f7273757265796573696e646565640a0a0a0a0a0a';

describe('susunEscposTeks', () => {
  it('identik dengan keluaran backend', () => {
    expect(hex(susunEscposTeks(BARIS))).toBe(TEKS_ACUAN);
  });
});

describe('bungkus', () => {
  it('string kosong menjadi tanpa baris', () => {
    expect(bungkus('', 10)).toEqual([]);
  });
});
