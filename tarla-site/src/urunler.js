// Ürünler, gelişme dönemleri (fenolojik safhalar) ve dona karşı kritik sıcaklıklar.
// Yöntem MGM Zirai Don Uyarı Sistemi'ndeki gibidir: ürün + dönem seçilir, tahmin edilen en düşük sıcaklık
// o dönemin kritik eşiğiyle karşılaştırılır.
//   t10: bu sıcaklıkta tomurcuk/çiçek/bitkinin yaklaşık %10'u zarar görür
//   t90: bu sıcaklıkta yaklaşık %90'ı zarar görür (bilinmiyorsa null)
// Değerler yaklaşıktır; çeşide, bölgeye ve bitkinin sağlığına göre değişir.

const KAYNAK = {
  wsu: 'Washington State University (Ballard ve ark.) kritik sıcaklık tabloları',
  mgm: 'MGM Zirai Don Uyarı Sistemi makalesi (Şimşek ve ark.)',
  genel: 'Genel tarım yayım kaynakları (yaklaşık değer)',
}

export const URUNLER = {
  elma: {
    ad: 'Elma',
    tur: 'agac',
    kaynak: KAYNAK.wsu,
    donemler: {
      uyku: { ad: 'Kış uykusu', t10: -15, t90: null, kaynak: KAYNAK.mgm },
      uyanma: { ad: 'Tomurcuk uyanması', t10: -7.8, t90: -12.2 },
      pembe: { ad: 'Pembe tomurcuk', t10: -2.2, t90: -4.4 },
      cicek: { ad: 'Çiçeklenme', t10: -2.2, t90: -3.9 },
      tutum: { ad: 'Meyve tutumu', t10: -2.2, t90: -3.9 },
      meyve: { ad: 'Meyve gelişimi', t10: -2, t90: -4, kaynak: KAYNAK.genel },
    },
    takvim: { 1: 'uyku', 2: 'uyku', 3: 'uyanma', 4: 'cicek', 5: 'tutum', 6: 'meyve', 7: 'meyve', 8: 'meyve', 9: 'meyve', 10: 'meyve', 11: 'uyku', 12: 'uyku' },
  },
  kiraz: {
    ad: 'Kiraz',
    tur: 'agac',
    kaynak: KAYNAK.wsu,
    donemler: {
      uyku: { ad: 'Kış uykusu', t10: -15, t90: null, kaynak: KAYNAK.mgm },
      uyanma: { ad: 'Tomurcuk uyanması', t10: -3.9, t90: -8.9 },
      cicek: { ad: 'Çiçeklenme', t10: -2.2, t90: -2.8 },
      tutum: { ad: 'Meyve tutumu', t10: -2.2, t90: -2.5 },
      meyve: { ad: 'Meyve gelişimi', t10: -2, t90: -4, kaynak: KAYNAK.genel },
    },
    takvim: { 1: 'uyku', 2: 'uyku', 3: 'uyanma', 4: 'cicek', 5: 'tutum', 6: 'meyve', 7: 'meyve', 8: 'uyku', 9: 'uyku', 10: 'uyku', 11: 'uyku', 12: 'uyku' },
  },
  zeytin: {
    ad: 'Zeytin',
    tur: 'agac',
    kaynak: KAYNAK.genel,
    donemler: {
      kis: { ad: 'Kış dinlenmesi', t10: -7, t90: -10, kaynak: KAYNAK.mgm },
      cicek: { ad: 'Sürgün ve çiçek', t10: -2, t90: -4 },
      meyve: { ad: 'Meyve gelişimi', t10: -2, t90: -5 },
    },
    takvim: { 1: 'kis', 2: 'kis', 3: 'kis', 4: 'cicek', 5: 'cicek', 6: 'meyve', 7: 'meyve', 8: 'meyve', 9: 'meyve', 10: 'meyve', 11: 'kis', 12: 'kis' },
  },
  yonca: {
    ad: 'Yonca',
    tur: 'tarla',
    kaynak: KAYNAK.genel,
    donemler: {
      kis: { ad: 'Kış dinlenmesi', t10: -15, t90: null },
      surgun: { ad: 'İlkbahar sürgünü', t10: -2, t90: -4.5 },
      buyume: { ad: 'Büyüme / biçim', t10: -3, t90: -6 },
    },
    takvim: { 1: 'kis', 2: 'kis', 3: 'surgun', 4: 'surgun', 5: 'buyume', 6: 'buyume', 7: 'buyume', 8: 'buyume', 9: 'buyume', 10: 'buyume', 11: 'kis', 12: 'kis' },
  },
  pancar: {
    ad: 'Şeker pancarı',
    tur: 'tarla',
    kaynak: KAYNAK.genel,
    donemler: {
      bos: { ad: 'Tarla boş (ekim öncesi)', t10: null, t90: null },
      fide: { ad: 'Fide (ilk yapraklar)', t10: -1.5, t90: -3 },
      gelisme: { ad: 'Gelişme', t10: -3, t90: -6 },
      hasat: { ad: 'Hasat dönemi', t10: -3, t90: -5 },
    },
    takvim: { 1: 'bos', 2: 'bos', 3: 'bos', 4: 'fide', 5: 'fide', 6: 'gelisme', 7: 'gelisme', 8: 'gelisme', 9: 'gelisme', 10: 'hasat', 11: 'hasat', 12: 'bos' },
  },
}

// ---------- Çiftçinin elle yazdığı ürün ----------
// Listede olmayan ürün için don eşiği ve hastalık bilgimiz yok: uydurmuyoruz.
// Profil: { urun: 'diger', urunAdi, urunTur: 'agac' | 'tarla', esik: çiftçinin girdiği kritik sıcaklık ya da null }
// Bütün profillerde: donemElle (çiftçi takvimden farklı bir dönem seçti), donemTarih (dönem için son kararını verdiği an, ISO)
export const URUN_TURU = { tarla: 'Tarla / sebze', agac: 'Ağaç' }
const DIGER_DONEM = {
  agac: { uyku: 'Kış uykusu', cicek: 'Çiçeklenme', meyve: 'Meyve gelişimi' },
  tarla: { bos: 'Tarla boş (ekim öncesi)', fide: 'Fide (ilk yapraklar)', gelisme: 'Gelişme', hasat: 'Hasat dönemi' },
}
const AGAC_ADI = /(^|\s)(ceviz|badem|fındık|antep|kestane|kayısı|şeftali|nektarin|erik|armut|ayva|vişne|incir|nar|dut|üzüm|portakal|mandalina|limon|greyfurt|trabzon)/

export const turTahmin = (ad) => (AGAC_ADI.test(ad.toLocaleLowerCase('tr-TR')) ? 'agac' : 'tarla')
export const digerDonem = (tur, tarih = new Date()) =>
  tur === 'agac' ? ([11, 12, 1, 2].includes(tarih.getMonth() + 1) ? 'uyku' : 'meyve') : 'gelisme'

// Yazılan ad listedeki bir ürünse onun kimliğini döner ("zeytin" -> 'zeytin')
export function listedekiUrun(ad) {
  const a = ad.trim().toLocaleLowerCase('tr-TR')
  return Object.keys(URUNLER).find((id) => URUNLER[id].ad.toLocaleLowerCase('tr-TR') === a) || (a === 'pancar' ? 'pancar' : undefined)
}

// Profildeki ürünün bilgisi: listedeki ürün ya da elle yazılan
export function urunBilgisi(profil) {
  if (profil.urun !== 'diger') return URUNLER[profil.urun]
  const donemler = Object.fromEntries(Object.entries(DIGER_DONEM[profil.urunTur]).map(([id, ad]) =>
    [id, { ad, t10: id === 'bos' ? null : profil.esik ?? null, t90: null }]))
  return { ad: profil.urunAdi, tur: profil.urunTur, kaynak: 'Çiftçinin kendi girdiği değer', donemler }
}

export const SULAMA = {
  damla: 'Damla',
  yagmurlama: 'Yağmurlama',
  salma: 'Salma / karık',
  yok: 'Sulamıyorum',
}

export const EKIPMAN = {
  yok: 'Hiçbiri',
  ortu: 'Örtü / file',
  yagmurlama: 'Üstten yağmurlama',
  ruzgar: 'Rüzgâr makinesi',
}

// Uyku/kış/boş dönemleri: bitki aktif büyümüyor
export const PASIF = new Set(['uyku', 'kis', 'bos'])

export function onerilenDonem(urunId, tarih = new Date()) {
  return URUNLER[urunId].takvim[tarih.getMonth() + 1]
}

// ---------- Kayıtlı dönem hâlâ geçerli mi? ----------
// Dönem mevsimle değişir: kışın kaydedilen "uyku, -15 °C" nisanda kullanılırsa don uyarısı kaçar.
// Süreler (gün) temkinli seçimlerdir, kaynaklı değer değildir; ziraat mühendisine sorulacak.
export const DONEM_SURE = {
  elle: 14, // elle seçilen dönem bu kadar gün olduğu gibi korunur
  cevap: 21, // "hâlâ çiçekte mi?" sorusuna cevap gelmezse hassas dönem en çok bu kadar daha korunur
  kisa: 30, // elle yazılan üründe kısa dönemler: çiçeklenme, fide, hasat, büyüme mevsiminde boş tarla
}
const GUN = 864e5
export const gunNo = (ms) => Math.floor((ms + 3 * 36e5) / GUN) // Türkiye takvim günü (UTC+3)
const gunOrtasi = (no) => new Date(no * GUN + 9 * 36e5) // o günün 12.00'si (Türkiye)
const KIS_UYKUSU = new Set(['uyku', 'kis'])

// Eşiği daha düşük olan dönem soğuğa daha dayanıklıdır; boş tarlada zarar görecek bitki yoktur
const dahaDayanikli = (urun, a, b) => {
  const t = (d) => URUNLER[urun].donemler[d].t10 ?? -Infinity
  return t(a) < t(b)
}

// Listedeki üründe elle seçilen dönem: 'gecerli' | 'sor' (takvim daha dayanıklı bir dönem diyor) | 'takvim'
// soruldu: çiftçiye sorulduğu an, cevap süresi oradan işler; null: süre işlemez (henüz sorulmadı ya da soru ekranda duruyor);
//          undefined: sorulup sorulmadığı bilinmiyor (kurum paneli, botun anlık cevabı), süre seçim tarihinden sayılır
function secimDurumu({ urun, donem: secilen, donemTarih }, bugun, soruldu) {
  const takvimi = (no) => onerilenDonem(urun, gunOrtasi(no))
  const takvim = takvimi(bugun)
  if (KIS_UYKUSU.has(secilen) && !KIS_UYKUSU.has(takvim)) return 'takvim'
  const soruDoldu = soruldu && bugun - gunNo(Date.parse(soruldu)) > DONEM_SURE.cevap
  const secim = Date.parse(donemTarih)
  if (!Number.isFinite(secim)) {
    // Tarihi olmayan eski kayıt: iki dönemden dona daha hassas olanı kullan
    if (secilen === takvim) return 'gecerli'
    return dahaDayanikli(urun, takvim, secilen) && !soruDoldu ? 'sor' : 'takvim'
  }
  const bas = gunNo(secim)
  if (bugun - bas <= DONEM_SURE.elle) return 'gecerli'
  if (bugun - bas > 400) return 'takvim'
  // Seçimden bugüne gün gün: takvim aynı ya da daha hassas bir döneme geçtiyse seçimin işi bitmiştir
  let soruGunu = null
  for (let g = bas + DONEM_SURE.elle + 1; g <= bugun; g++) {
    const t = takvimi(g)
    if (t === secilen) { soruGunu = null; continue }
    if (!dahaDayanikli(urun, t, secilen)) return 'takvim'
    soruGunu ??= g
    if (soruldu === undefined && g - soruGunu > DONEM_SURE.cevap) return 'takvim'
  }
  if (soruGunu === null) return 'gecerli'
  return soruDoldu ? 'takvim' : 'sor'
}

// Elle yazılan ürünün takvimi yok; iki mevsim var: kış (Kasım–Şubat) ve büyüme (Mart–Ekim)
const mevsimi = (no) => {
  const d = gunOrtasi(no), ay = d.getUTCMonth() + 1, yil = d.getUTCFullYear()
  return ay >= 11 ? `${yil + 1}-kis` : ay <= 2 ? `${yil}-kis` : `${yil}-buyume`
}
function digerEskidi({ donem, donemTarih, donemEski }, bugun) {
  if (donemEski) return true
  const mevsim = mevsimi(bugun), kis = mevsim.endsWith('kis')
  const secim = Date.parse(donemTarih)
  if (!Number.isFinite(secim)) return !(kis && (donem === 'uyku' || donem === 'bos'))
  const yas = bugun - gunNo(secim)
  if (yas <= DONEM_SURE.elle) return false
  if (donem === 'uyku') return !kis
  if (['cicek', 'fide', 'hasat'].includes(donem)) return yas > DONEM_SURE.kisa
  const ayniMevsim = mevsimi(gunNo(secim)) === mevsim
  return donem === 'bos' ? !ayniMevsim || (!kis && yas > DONEM_SURE.kisa) : !ayniMevsim
}

// Kayıtlı profilden bugün kullanılacak profil. Dönüş:
//   profil: null ise ürün bilgisi yok
//   sor + takvim: elle seçilen hassas dönem korunuyor, ama takvim daha dayanıklı bir dönem diyor; çiftçiye sorulmalı
//   eski: elle yazılan üründe dönem eskidi. Eski eşik yeni döneme uygulanmaz (esik: null, donemEski: true)
export function donemCoz(p, tarih = new Date(), soruldu) {
  const bugun = gunNo(+tarih)
  if (p?.urun === 'diger') {
    if (!p.urunAdi || !DIGER_DONEM[p.urunTur]?.[p.donem]) return { profil: null }
    if (!digerEskidi(p, bugun)) return { profil: p }
    return { profil: { ...p, donem: digerDonem(p.urunTur, gunOrtasi(bugun)), esik: null, donemEski: true }, eski: true }
  }
  if (!p || !URUNLER[p.urun]) return { profil: null }
  const takvim = onerilenDonem(p.urun, gunOrtasi(bugun))
  const durum = p.donemElle && URUNLER[p.urun].donemler[p.donem] ? secimDurumu(p, bugun, soruldu) : 'takvim'
  if (durum === 'takvim') return { profil: { ...p, donem: takvim, donemElle: false } }
  return { profil: p, sor: durum === 'sor', takvim }
}
export const gecerliProfil = (p, tarih) => donemCoz(p, tarih).profil
// Çiftçinin kendi ekranı: soru cevaplanana kadar ekranda durur, hassas dönem süre dolunca sessizce değişmez
export const ekranDurumu = (p) => donemCoz(p, new Date(), null)

// Aynı kayıt için aynı soru / hatırlatma bir kez gitsin diye (sunucu/don-sorulari.mjs)
const secimGunu = (p) => (Number.isFinite(Date.parse(p.donemTarih)) ? gunOrtasi(gunNo(Date.parse(p.donemTarih))).toISOString().slice(0, 10) : 'tarihsiz')
export const soruAnahtari = (p) => `${p.donem}:${secimGunu(p)}`
export const guncelleAnahtari = (p, tarih = new Date()) => `${secimGunu(p)}:${mevsimi(gunNo(+tarih))}`

export function varsayilanProfil() {
  return { urun: 'elma', donem: onerilenDonem('elma'), sulama: 'damla', sonSulama: '', ekipman: 'yok', donemElle: false }
}

const ANAHTAR = 'tarlaProfili'
export function profilOku() {
  try {
    return ekranDurumu(JSON.parse(localStorage.getItem(ANAHTAR))).profil
  } catch {}
  return null
}
export function profilYaz(p) {
  localStorage.setItem(ANAHTAR, JSON.stringify(p))
}
