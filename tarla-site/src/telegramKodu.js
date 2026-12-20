// Tarla + profil -> Telegram "start" koduna (en fazla 64 karakter, sadece A-Z a-z 0-9 _ -) ve geri.
// Site "Telegram'a bağla" linkine bu kodu koyar: t.me/<bot>?start=<kod>
// Bot da kodu /api/risk?kod=... ile kullanır. Böylece ayrı bir veritabanı gerekmez.
//
// Biçim: <enlem*1e4, 36'lık>_<boylam*1e4, 36'lık>_<ürün><dönem><ekipman><sulama>
//   ürün: tek harf; dönem: dönem sırası (0-9) ya da 'a' (tarihe göre otomatik);
//   ekipman ve sulama: sıra numarası (0-9). Örnek: 8l0l_mmhm_ea00

import { URUNLER, EKIPMAN, SULAMA, onerilenDonem } from './urunler.js'

const URUN_HARF = { elma: 'e', kiraz: 'k', zeytin: 'z', yonca: 'y', pancar: 'p' }
const HARF_URUN = Object.fromEntries(Object.entries(URUN_HARF).map(([u, h]) => [h, u]))
const EKIPMANLAR = Object.keys(EKIPMAN)
const SULAMALAR = Object.keys(SULAMA)

const sayi = (v) => (v < 0 ? '-' : '') + Math.round(Math.abs(v) * 1e4).toString(36)
const sayiCoz = (s) => (s.startsWith('-') ? -1 : 1) * (parseInt(s.replace('-', ''), 36) / 1e4)

export function kodla({ lat, lon }, profil) {
  const donemler = Object.keys(URUNLER[profil.urun].donemler)
  const d = profil.donemElle ? String(donemler.indexOf(profil.donem)) : 'a'
  return `${sayi(lat)}_${sayi(lon)}_${URUN_HARF[profil.urun]}${d}${EKIPMANLAR.indexOf(profil.ekipman)}${SULAMALAR.indexOf(profil.sulama)}`
}

// Hatalı kodda açıklamalı hata fırlatır
export function coz(kod, tarih = new Date()) {
  const m = /^(-?[0-9a-z]{1,8})_(-?[0-9a-z]{1,8})_([a-z])([0-9a])([0-9])([0-9])$/.exec(kod || '')
  if (!m) throw new Error('Tarla kodu geçersiz.')
  const lat = sayiCoz(m[1]), lon = sayiCoz(m[2])
  const urun = HARF_URUN[m[3]]
  if (!urun || Math.abs(lat) > 85 || Math.abs(lon) > 180) throw new Error('Tarla kodu geçersiz.')
  const donemler = Object.keys(URUNLER[urun].donemler)
  const donem = m[4] === 'a' ? onerilenDonem(urun, tarih) : donemler[+m[4]]
  const ekipman = EKIPMANLAR[+m[5]], sulama = SULAMALAR[+m[6]]
  if (!donem || !ekipman || !sulama) throw new Error('Tarla kodu geçersiz.')
  return { lat, lon, profil: { urun, donem, ekipman, sulama, sonSulama: '', donemElle: m[4] !== 'a' } }
}
