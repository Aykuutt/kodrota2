// Tarla + profil -> Telegram "start" koduna (en fazla 64 karakter, sadece A-Z a-z 0-9 _ -) ve geri.
// Site "Telegram'a bağla" linkine bu kodu koyar: t.me/<bot>?start=<kod>
// Bot da kodu /api/risk?kod=... ile kullanır. Böylece ayrı bir veritabanı gerekmez.
//
// Biçim: <enlem*1e4, 36'lık>_<boylam*1e4, 36'lık>_<ürün><dönem><ekipman><sulama>[<seçim günü>]
//   ürün: tek harf; dönem: dönem sırası (0-9) ya da 'a' (tarihe göre otomatik);
//   ekipman ve sulama: sıra numarası (0-9). Örnek: 8l0l_mmhm_ea00
//   seçim günü: dönem elle seçildiyse 1 Ocak 2026'dan beri geçen gün, 36'lık 3 karakter (eski kodlarda yok)

import { URUNLER, EKIPMAN, SULAMA, onerilenDonem, gecerliProfil, gunNo } from './urunler.js'

const URUN_HARF = { elma: 'e', kiraz: 'k', zeytin: 'z', yonca: 'y', pancar: 'p' }
const HARF_URUN = Object.fromEntries(Object.entries(URUN_HARF).map(([u, h]) => [h, u]))
const EKIPMANLAR = Object.keys(EKIPMAN)
const SULAMALAR = Object.keys(SULAMA)

// Düzenli ifade parçası (yakalama grubu yok): /start komutunu okurken bot da kullanır
export const KOD_BICIM = '-?[0-9a-z]{1,8}_-?[0-9a-z]{1,8}_[a-z][0-9a][0-9][0-9](?:[0-9a-z]{3})?'
const PARCA = /^(-?[0-9a-z]{1,8})_(-?[0-9a-z]{1,8})_([a-z])([0-9a])([0-9])([0-9])([0-9a-z]{3})?$/

const ILK_GUN = gunNo(Date.UTC(2026, 0, 1))
const gunKodu = (ms) => Math.min(46655, Math.max(0, gunNo(ms) - ILK_GUN)).toString(36).padStart(3, '0')
const gunCoz = (k) => new Date((parseInt(k, 36) + ILK_GUN) * 864e5).toISOString()

const sayi = (v) => (v < 0 ? '-' : '') + Math.round(Math.abs(v) * 1e4).toString(36)
const sayiCoz = (s) => (s.startsWith('-') ? -1 : 1) * (parseInt(s.replace('-', ''), 36) / 1e4)

export function kodla({ lat, lon }, profil) {
  const donemler = Object.keys(URUNLER[profil.urun].donemler)
  const d = profil.donemElle ? String(donemler.indexOf(profil.donem)) : 'a'
  const secim = Date.parse(profil.donemTarih)
  const gun = profil.donemElle && Number.isFinite(secim) ? gunKodu(secim) : ''
  return `${sayi(lat)}_${sayi(lon)}_${URUN_HARF[profil.urun]}${d}${EKIPMANLAR.indexOf(profil.ekipman)}${SULAMALAR.indexOf(profil.sulama)}${gun}`
}

// Tarihi olmayan eski kodda dönem elle seçilmişse seçim gününü ekler (ms: tarlanın bota bağlandığı an)
export function kodTarihle(kod, ms) {
  const m = PARCA.exec(kod || '')
  return m && m[4] !== 'a' && !m[7] && Number.isFinite(ms) ? kod + gunKodu(ms) : kod
}

// "Hâlâ bu dönemde mi?" cevabı: evet -> seçim bugün yenilenir, hayır -> takvim dönemi
export function kodCevapla(kod, evet, ms = Date.now()) {
  const m = PARCA.exec(kod || '')
  if (!m) return kod
  return `${m[1]}_${m[2]}_${m[3]}${evet ? m[4] : 'a'}${m[5]}${m[6]}${evet && m[4] !== 'a' ? gunKodu(ms) : ''}`
}

// Koddaki tarla ve profil, yazıldığı gibi. Hatalı kodda açıklamalı hata fırlatır
export function hamCoz(kod, tarih = new Date()) {
  const m = PARCA.exec(kod || '')
  if (!m) throw new Error('Tarla kodu geçersiz.')
  const lat = sayiCoz(m[1]), lon = sayiCoz(m[2])
  const urun = HARF_URUN[m[3]]
  if (!urun || Math.abs(lat) > 85 || Math.abs(lon) > 180) throw new Error('Tarla kodu geçersiz.')
  const donemler = Object.keys(URUNLER[urun].donemler)
  const donem = m[4] === 'a' ? onerilenDonem(urun, tarih) : donemler[+m[4]]
  const ekipman = EKIPMANLAR[+m[5]], sulama = SULAMALAR[+m[6]]
  if (!donem || !ekipman || !sulama) throw new Error('Tarla kodu geçersiz.')
  const donemElle = m[4] !== 'a'
  return { lat, lon, profil: { urun, donem, ekipman, sulama, sonSulama: '', donemElle, ...(donemElle && m[7] && { donemTarih: gunCoz(m[7]) }) } }
}

// Bugün kullanılacak haliyle: elle seçilen dönem eskidiyse takvim dönemi (urunler.js donemCoz)
export function coz(kod, tarih = new Date()) {
  const t = hamCoz(kod, tarih)
  return { ...t, profil: gecerliProfil(t.profil, tarih) }
}
