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

// Kayıtlı profil eski olabilir: dönemi çiftçi elle seçmediyse bugünün tarihine göre güncelle
// (kurum paneli ve otomatik don uyarısı kullanır)
export function gecerliProfil(p) {
  if (!p) return null
  if (p.urun === 'diger') return p.urunAdi && p.urunTur ? p : null
  if (!URUNLER[p.urun]) return null
  return { ...p, donem: p.donemElle && URUNLER[p.urun].donemler[p.donem] ? p.donem : onerilenDonem(p.urun) }
}

export function varsayilanProfil() {
  return { urun: 'elma', donem: onerilenDonem('elma'), sulama: 'damla', sonSulama: '', ekipman: 'yok', donemElle: false }
}

const ANAHTAR = 'tarlaProfili'
export function profilOku() {
  try {
    const p = JSON.parse(localStorage.getItem(ANAHTAR))
    if (p?.urun === 'diger') return p.urunAdi && DIGER_DONEM[p.urunTur]?.[p.donem] ? p : null
    if (p && URUNLER[p.urun] && URUNLER[p.urun].donemler[p.donem]) {
      // Dönemi çiftçi elle seçmediyse bugünün tarihine göre güncelle
      if (!p.donemElle) p.donem = onerilenDonem(p.urun)
      return p
    }
  } catch {}
  return null
}
export function profilYaz(p) {
  localStorage.setItem(ANAHTAR, JSON.stringify(p))
}
