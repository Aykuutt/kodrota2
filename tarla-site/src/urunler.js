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

export function varsayilanProfil() {
  return { urun: 'elma', donem: onerilenDonem('elma'), sulama: 'damla', sonSulama: '', ekipman: 'yok', donemElle: false }
}

const ANAHTAR = 'tarlaProfili'
export function profilOku() {
  try {
    const p = JSON.parse(localStorage.getItem(ANAHTAR))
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
