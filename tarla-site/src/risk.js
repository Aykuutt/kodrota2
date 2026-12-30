// Canlı hava verisi (Open-Meteo) ve açıklanabilir, çiftçiye özel risk kuralları.
// Her karar; ürün ve dönem (profil), tarlanın arazisi (çukur mu, rakım) ve o koordinatın hava verisine dayanır,
// ve hangi veriye dayandığını "nedenler" listesinde söyler.
// Open-Meteo: ücretsiz, hesapsız, ticari olmayan kullanım. Kaynak gösterilmeli (CC BY 4.0).

import { URUNLER, urunBilgisi, PASIF, EKIPMAN, SULAMA } from './urunler.js'
import { YON_ADI } from './tarlaAnalizi.js'
import { gunEkle, araligaKes, buGece } from './gece.js'

export const HAVA_KAYNAK = 'Hava verisi: Open-Meteo.com (CC BY 4.0)'

const ALANLAR = [
  'temperature_2m', 'relative_humidity_2m', 'cloud_cover', 'wind_speed_10m',
  'precipitation', 'precipitation_probability', 'soil_moisture_3_to_9cm', 'et0_fao_evapotranspiration',
]

// Geçmiş bir gün için aynı biçimde saatlik veri (Open-Meteo geçmiş tahmin arşivi).
// Canlı hesapta kullanılmaz; sadece "Geçmiş don gecesi" tekrar oynatması içindir.
// "simdi", o günün 14:00'ı kabul edilir: o öğleden sonra Verimo'ya bakılsaydı ne derdi?
export async function havaGetirTarih(lat, lon, gun) {
  const g = (k) => new Date(Date.parse(gun + 'T12:00:00Z') + k * 864e5).toISOString().slice(0, 10)
  const url = new URL('https://historical-forecast-api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: lat, longitude: lon, hourly: ALANLAR.join(','),
    start_date: g(-2), end_date: g(4), timezone: 'auto',
  })
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Geçmiş hava verisi alınamadı (HTTP ${res.status}).`)
  const j = await res.json()
  const h = j.hourly
  const saatler = h.time.map((t, i) => ({
    t,
    sicaklik: h.temperature_2m[i],
    nem: h.relative_humidity_2m[i],
    bulut: h.cloud_cover[i],
    ruzgar: h.wind_speed_10m[i],
    yagis: h.precipitation[i] ?? 0,
    yagisOlasilik: h.precipitation_probability[i],
    toprakNem: h.soil_moisture_3_to_9cm[i],
    et0: h.et0_fao_evapotranspiration[i] ?? 0,
  }))
  const simdi = Math.max(0, saatler.findIndex((s) => s.t === `${gun}T14:00`))
  return { saatler, simdi, anlik: saatler[simdi].sicaklik, rakim: j.elevation, gecmis: gun }
}

// Saatlik veri: son 2 gün + önümüzdeki 5 gün, tarlanın yerel saatiyle.
export async function havaGetir(lat, lon) {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: lat, longitude: lon, hourly: ALANLAR.join(','), current: 'temperature_2m',
    past_days: 2, forecast_days: 5, timezone: 'auto',
  })
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Hava verisi alınamadı (HTTP ${res.status}).`)
  const j = await res.json()
  const h = j.hourly
  const saatler = h.time.map((t, i) => ({
    t,
    sicaklik: h.temperature_2m[i],
    nem: h.relative_humidity_2m[i],
    bulut: h.cloud_cover[i],
    ruzgar: h.wind_speed_10m[i],
    yagis: h.precipitation[i], // boş gelirse boş kalır: "veri yok", "yağmur yok" sanılmasın
    yagisOlasilik: h.precipitation_probability[i],
    toprakNem: h.soil_moisture_3_to_9cm[i],
    et0: h.et0_fao_evapotranspiration[i],
  }))
  const simdiSaat = j.current.time.slice(0, 13) + ':00'
  let simdi = saatler.findIndex((s) => s.t === simdiSaat)
  if (simdi < 0) simdi = 48
  return { saatler, simdi, anlik: j.current.temperature_2m, rakim: j.elevation }
}

// ---- Yardımcılar ----
const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']
const GUN_KISA = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt']
const gunOf = (t) => new Date(t.slice(0, 10) + 'T12:00:00').getDay()
function ne(t, simdiT) {
  // "bu gece 03:00", "yarın 14:00", "Perşembe 09:00"
  const g = (x) => x.slice(0, 10)
  const saat = t.slice(11, 16)
  const fark = Math.round((Date.parse(g(t)) - Date.parse(g(simdiT))) / 864e5)
  const h = +t.slice(11, 13)
  if (fark === 0) return `${h >= 18 ? 'bu akşam' : h < 7 ? 'bu gece' : h < 10 ? 'bu sabah' : 'bugün'} ${saat}`
  // Gece yarısından sonra sorulursa ertesi günün 03.00'ü artık "bu gece" değildir
  if (fark === 1 && h < 7 && +simdiT.slice(11, 13) >= 7) return `bu gece ${saat}`
  if (fark === 1) return `${h >= 7 && h < 10 ? 'yarın sabah' : 'yarın'} ${saat}`
  return `${GUNLER[gunOf(t)]} ${saat}`
}
const gunAdi = (t, simdiT) => {
  const fark = Math.round((Date.parse(t.slice(0, 10)) - Date.parse(simdiT.slice(0, 10))) / 864e5)
  return fark === 0 ? 'bugün' : fark === 1 ? 'yarın' : GUNLER[gunOf(t)]
}
const itibariyla = (t) => `${t.slice(11, 16)} itibarıyla`
const top = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0)
const r1 = (v) => (Math.round(v * 10) / 10).toLocaleString('tr-TR')
const derece = (v) => `${r1(v)} °C`
export const buyuk = (s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1)
const r2 = (v) => v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// seviye: 'kritik' > 'yuksek' > 'orta' > 'dusuk'
export const SEVIYE_ADI = { kritik: 'Çok yüksek', yuksek: 'Yüksek', orta: 'Dikkat', dusuk: 'Düşük', bilgi: 'Eşik yok' }
const SIRA = { kritik: 0, yuksek: 1, orta: 2, bilgi: 2.5, dusuk: 3 }
// Ajanın kendi tahminine ne kadar güvendiği (açıklanabilirlik: her güvenin nedeni de söylenir)
export const GUVEN_ADI = { yuksek: 'Yüksek', orta: 'Orta', dusuk: 'Düşük' }
const GUVEN_SIRA = ['yuksek', 'orta', 'dusuk']
const guvenDusur = (g) => GUVEN_SIRA[Math.min(2, GUVEN_SIRA.indexOf(g) + 1)]

// ---- Don (MGM yöntemi: dönemin kritik eşiğiyle karşılaştırma, 4 gün) ----

// Başlangıç saatinden itibaren her gün için en düşük sıcaklık ve o saatteki gökyüzü/rüzgâr
function gunlukEnDusuk(saatler, bas, gunSayisi = 4) {
  const gunler = []
  for (let k = bas; k < saatler.length; k++) {
    const s = saatler[k]
    const tarih = s.t.slice(0, 10)
    let g = gunler.at(-1)
    if (!g || g.tarih !== tarih) {
      if (gunler.length === gunSayisi) break
      g = { tarih, en: s }
      gunler.push(g)
    } else if (s.sicaklik < g.en.sicaklik) g.en = s
  }
  return gunler
}

// En riskli gün; eşitse bitki seviyesi en soğuk olan
const enKotuGun = (gunler) => [...gunler].sort((a, b) => SIRA[a.seviye] - SIRA[b.seviye] || a.etkin - b.etkin)[0]

function donSeviyesi(etkin, d) {
  if (d.t10 == null) return 'dusuk'
  const t90 = d.t90 ?? d.t10 - 3
  if (etkin <= t90) return 'kritik'
  if (etkin <= d.t10) return 'yuksek'
  if (etkin <= d.t10 + 2) return 'orta'
  return 'dusuk'
}

// Önlemlerin sınırı. Kaynak: Snyder ve de Melo-Abreu (2005), FAO, "Frost Protection: fundamentals, practice, and
// economics", cilt 1 (fao.org/4/y7223e): üstten yağmurlama yeterli debiyle yaklaşık -7 °C'ye kadar korur (bölüm 7);
// örtü ince plastikte 1 °C, kalın plastikte 5 °C korur (bölüm 6), tarlayı suyla basma 3-4 °C (bölüm 7).
// Bitki seviyesi ağır zarar eşiğinin 5 °C'den fazla altındaysa en iyi örtüyle bile ağır zarar eşiği aşılır.
const YAGMURLAMA_SINIR = -7
const ORTU_EN_FAZLA = 5
const ONLEM_KAYNAK = `Önlemlerin sınırı: örtü en fazla yaklaşık ${ORTU_EN_FAZLA} °C korur, üstten yağmurlama yaklaşık ${YAGMURLAMA_SINIR} °C'ye kadar işe yarar (FAO, Frost Protection, 2005)`
const agirEsik = (d) => d.t90 ?? d.t10
const onlemYetmez = (ekipman, en, etkin, d) =>
  ekipman === 'yagmurlama' ? en.sicaklik < YAGMURLAMA_SINIR : etkin < agirEsik(d) - ORTU_EN_FAZLA

function ekipmanTavsiyesi(ekipman, { en, simdiT, anlik, radyasyon, etkin, d }) {
  const baslangic = ne(en.t, simdiT)
  if (onlemYetmez(ekipman, en, etkin, d)) {
    return ekipman === 'yagmurlama'
      ? `Beklenen ${derece(en.sicaklik)}, üstten yağmurlamanın koruyabildiği sınırın (yaklaşık ${YAGMURLAMA_SINIR} °C) altında: yağmurlama yetmeyebilir, yanlış kullanım zararı artırabilir. Açmadan önce hemen ziraat mühendisine danış.`
      : `Bu soğukta ${ekipman === 'ruzgar' ? 'rüzgâr makinesi, ' : ''}sulama ve örtü yetmeyebilir: bitki seviyesi ${d.t90 != null ? 'ağır zarar' : 'zarar'} eşiğinin ${r1(agirEsik(d) - etkin)} °C altında, en iyi örtü bile yaklaşık ${ORTU_EN_FAZLA} °C korur. Masrafa girmeden önce hemen ziraat mühendisine danış.`
  }
  // En soğuk andan önceki akşam geçtiyse akşam yapılacak iş önerilmez
  const aksam = +en.t.slice(11, 13) >= 18 ? en.t.slice(0, 10) : new Date(Date.parse(en.t.slice(0, 10) + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10)
  if (simdiT >= `${aksam}T21:00`) {
    if (ekipman === 'yok') return `Toprağı sulamak için artık geç; ıslak toprağın ısı tutması için sulama dondan önce yapılır. Şimdi küçük ve hassas bitkileri elindeki örtüyle ört, en soğuk ana kadar (${baslangic}) tarlayı takip et, gün ısınınca zararı kontrol et.`
    if (ekipman === 'ortu') return `Örtüyü daha sermediysen hemen ser; geç serilen örtü daha az ısı tutar. Sabah sıcaklık 0 °C'nin üstüne çıkınca kaldır (en soğuk an: ${baslangic}).`
    if (ekipman === 'yagmurlama' && anlik <= 0) return `Hava şu an ${derece(anlik)}. Yağmurlama çalışıyorsa kapatma; sıcaklık yeniden 0 °C'nin üstüne çıkıp buz eriyene kadar sürdür. Daha açmadıysan geç başlamak zarar verebilir: açmadan önce ziraat mühendisine danış (en soğuk an: ${baslangic}).`
  }
  switch (ekipman) {
    case 'yagmurlama':
      return `Sıcaklık 0 °C'ye inmeden üstten yağmurlamayı aç ve sıcaklık yeniden 0 °C'nin üstüne çıkıp buz eriyene kadar kapatma (en soğuk an: ${baslangic}).`
    case 'ruzgar':
      return radyasyon
        ? `Gece açık ve rüzgârsız: rüzgâr makinesini sıcaklık eşiğe yaklaşmadan çalıştır; üstteki ılık havayı aşağı indirir (en soğuk an: ${baslangic}).`
        : `Rüzgârlı/bulutlu soğukta rüzgâr makinesinin etkisi azdır; örtü veya yağmurlama gibi ek önlem düşün (en soğuk an: ${baslangic}).`
    case 'ortu':
      return 'Örtüyü akşam güneş batmadan ser; toprağın gündüz biriktirdiği ısıyı korur. Sabah sıcaklık yükselince kaldır.'
    default:
      return 'Akşamdan tarlayı sula (nemli toprak daha çok ısı tutar), mümkünse hassas bitkileri ört ve en soğuk saatlerde tarlayı takip et.'
  }
}

// hava.bas: bakılacak ilk saatin sırası (verilmezse şimdi); hava.aralik: bakılan sürenin adı ("Bu gece"). İkisi de
// sadece kısaltılmış aralık içindir (gece.js); "şimdi" ve güven hesabı her zaman gerçek saate göredir.
function don(hava, profil, analiz) {
  const urun = urunBilgisi(profil)
  const d = urun.donemler[profil.donem]
  const { saatler, simdi, bas = simdi, aralik } = hava
  const sure = aralik || '4 gün içinde'
  const simdiT = saatler[simdi].t
  const cukur = analiz?.arazi?.cukur

  const gunler = gunlukEnDusuk(saatler, bas).map((g) => {
    const radyasyon = g.en.bulut < 30 && g.en.ruzgar < 8
    // Açık ve rüzgârsız gecede bitki seviyesi 2 m'deki ölçümden daha soğuktur; çukurda soğuk hava birikir.
    const etkin = g.en.sicaklik - (radyasyon ? 1.5 : 0) - (cukur ? 1 : 0)
    return { ...g, radyasyon, etkin, seviye: donSeviyesi(etkin, d), kisa: GUN_KISA[gunOf(g.tarih)] }
  })
  gunler.forEach((g) => {
    const k = Math.round((Date.parse(g.tarih) - Date.parse(simdiT.slice(0, 10))) / 864e5)
    g.etiket = k === 0 ? 'Bugün' : k === 1 ? 'Yarın' : g.kisa
    g.etiketUzun = gunAdi(g.tarih, simdiT)
  })

  const enKotu = enKotuGun(gunler)
  const en = enKotu.en
  const seviye = enKotu.seviye
  const enSoguk = { t: en.t, ad: ne(en.t, simdiT) }
  const neZaman = aralik ? en.t.slice(11, 16) : enKotu.etiketUzun
  const nedenler = []

  if (d.t10 == null) {
    return {
      id: 'don', ad: 'Don', seviye: 'dusuk', gunler, enSoguk,
      ozet: `${urun.ad} için tarlan şu an boş (ekim öncesi); dondan zarar görecek bitki yok. ${sure} en düşük ${derece(en.sicaklik)} (${neZaman}).`,
      nedenler: [`${sure} en düşük sıcaklık ${enSoguk.ad}: ${derece(en.sicaklik)}`],
      guven: { seviye: 'yuksek', kisa: 'Bitki yok', neden: 'Tarlada dondan etkilenecek bitki yok.' },
    }
  }

  nedenler.push(`${urun.ad}, ${d.ad.toLocaleLowerCase('tr-TR')} döneminde: ${derece(d.t10)} ve altında zarar başlar${d.t90 != null ? `, ${derece(d.t90)} ve altında ağır zarar` : ''}`)
  nedenler.push(`En soğuk an ${enSoguk.ad}: hava ${derece(en.sicaklik)}`)
  if (enKotu.radyasyon) nedenler.push(`O saatte gökyüzü açık (bulut %${en.bulut}) ve rüzgâr zayıf (${r1(en.ruzgar)} km/s): bitki seviyesi yaklaşık 1,5 °C daha soğuk olur`)
  else if (en.bulut < 30) nedenler.push(`O saatte gökyüzü açık (bulut %${en.bulut}) ama rüzgâr ${r1(en.ruzgar)} km/s: rüzgâr havayı karıştırdığı için bitki seviyesi havaya yakın`)
  else nedenler.push(`O saatte bulut %${en.bulut}, rüzgâr ${r1(en.ruzgar)} km/s: bulut ısı kaybını yavaşlatır, bitki seviyesi havaya yakın`)
  if (cukur) nedenler.push(`Tarlan çevresinden ${r1(Math.abs(analiz.arazi.fark))} m aşağıda (çukur): soğuk hava burada birikir, yaklaşık 1 °C ekledik`)
  else if (analiz?.arazi?.yuksekte) nedenler.push(`Tarlan çevresinden ${r1(analiz.arazi.fark)} m yukarıda: soğuk hava aşağı akar, bu iyi bir şey`)
  nedenler.push(`Tahmini bitki seviyesi sıcaklığı: ${derece(enKotu.etkin)}`)

  // Hava ile bitki seviyesi farklıysa (açık-rüzgârsız gece ya da çukur) bunu da söyle
  const bitki = enKotu.etkin < en.sicaklik - 0.05 ? ` (bitki seviyesinde yaklaşık ${derece(enKotu.etkin)})` : ''
  let ozet, oneri = null
  if (seviye === 'kritik' || seviye === 'yuksek') {
    ozet = `${ne(en.t, simdiT)} civarı ${derece(en.sicaklik)}${bitki} bekleniyor. ${d.ad} dönemindeki ${urun.ad.toLocaleLowerCase('tr-TR')} için eşik ${derece(d.t10)}: ${seviye === 'kritik' ? 'ağır zarar riski var.' : 'zarar riski var.'}`
    oneri = ekipmanTavsiyesi(profil.ekipman, { en, simdiT, anlik: saatler[simdi].sicaklik, radyasyon: enKotu.radyasyon, etkin: enKotu.etkin, d })
    if (onlemYetmez(profil.ekipman, en, enKotu.etkin, d)) nedenler.push(ONLEM_KAYNAK)
  } else if (seviye === 'orta') {
    ozet = `${ne(en.t, simdiT)} civarı ${derece(en.sicaklik)}${bitki} bekleniyor; ${urun.ad.toLocaleLowerCase('tr-TR')} için kritik eşik ${derece(d.t10)}'ye yakın.`
    oneri = `O gece tarlayı takip et${profil.ekipman !== 'yok' ? `, ${EKIPMAN[profil.ekipman].toLocaleLowerCase('tr-TR')} hazır olsun` : ''}.`
  } else {
    const pay = enKotu.etkin - d.t10
    ozet = PASIF.has(profil.donem)
      ? `${urun.ad} şu an ${d.ad.toLocaleLowerCase('tr-TR')} döneminde ve ${derece(d.t10)}'ye kadar dayanır. ${sure} en düşük ${derece(en.sicaklik)} (${neZaman}); eşiğin ${r1(pay)} °C üstünde, don riski yok.`
      : `${sure} en düşük ${derece(en.sicaklik)} (${neZaman}). ${d.ad} dönemindeki ${urun.ad.toLocaleLowerCase('tr-TR')} için eşiğin ${r1(pay)} °C üstünde; don riski yok.`
  }

  // Hesap zinciri: hava sıcaklığından bitki seviyesine, oradan eşiğe
  const hesap = [{ ad: 'Hava sıcaklığı (2 m, tahmin)', deger: en.sicaklik }]
  if (enKotu.radyasyon) hesap.push({ ad: 'Açık ve rüzgârsız gece', deger: -1.5, fark: true })
  if (cukur) hesap.push({ ad: 'Çukur arazi, soğuk hava birikir', deger: -1, fark: true })
  hesap.push({ ad: 'Bitki seviyesinde tahmini', deger: enKotu.etkin, toplam: true })
  const esik = { t10: d.t10, t90: d.t90 }

  // Güven: tahmin ne kadar ileride ve eşiğe ne kadar yakın. Donda düzey ("Yüksek") çiftçiye yazılmaz, yerine kisa ve
  // neden gösterilir: ölçtüğümüz doğruluk "güvenilir" demeye yetmiyor (docs/dogruluk-testi.md).
  const saatSonra = Math.max(0, saatler.indexOf(en) - simdi)
  let guven = saatSonra <= 36 ? 'yuksek' : saatSonra <= 72 ? 'orta' : 'dusuk'
  const gNeden = [saatSonra <= 36 ? 'Tahmin yakın saat için; yine de yanılabilir' : `En soğuk an yaklaşık ${Math.round(saatSonra / 24)} gün sonra; ileri günlerde tahmin değişebilir`]
  if (Math.abs(enKotu.etkin - d.t10) < 1) {
    guven = guvenDusur(guven)
    gNeden.push(`Tahmin eşiğe çok yakın (fark ${r1(Math.abs(enKotu.etkin - d.t10))} °C), küçük bir sapma sonucu değiştirir`)
  }

  return { id: 'don', ad: 'Don', seviye, ozet, oneri, nedenler, gunler, hesap, esik, enSoguk, guven: { seviye: guven, kisa: 'Tahmin yanılabilir', neden: gNeden.join('. ') + '.' }, kaynak: d.kaynak || urun.kaynak }
}

// ---- Hastalık ----
const HASTALIK = {
  elma: { ad: 'karaleke', min: 6, max: 24, orta: 9, yuksek: 14 },
  kiraz: { ad: 'monilya (çiçek ve meyve çürüklüğü)', min: 10, max: 25, orta: 8, yuksek: 14 },
  zeytin: { ad: 'halkalı leke', min: 10, max: 20, orta: 10, yuksek: 18 },
  yonca: { ad: 'yaprak lekesi hastalıkları', min: 10, max: 25, orta: 10, yuksek: 18 },
  pancar: { ad: 'Cercospora yaprak lekesi', min: 20, max: 32, orta: 8, yuksek: 14 },
}

function hastalik({ saatler, simdi }, profil) {
  const urun = urunBilgisi(profil)
  const d = urun.donemler[profil.donem]
  const h = HASTALIK[profil.urun]
  const pencere = saatler.slice(Math.max(0, simdi - 48), simdi + 24)
  const nemli = pencere.filter((s) => s.nem >= 90)
  const uygun = nemli.filter((s) => s.sicaklik >= h.min && s.sicaklik <= h.max)
  const ortSic = top(pencere, (s) => s.sicaklik) / pencere.length
  const nedenler = [
    `Son 48 saat + yarın: ${nemli.length} saat boyunca nem %90 ve üstü (yaprak ıslaklığı belirtisi)`,
    `Bunların ${uygun.length} saati ${h.ad} için uygun sıcaklıkta (${h.min}–${h.max} °C)`,
    `Ortalama sıcaklık ${derece(ortSic)}`,
  ]
  if (PASIF.has(profil.donem)) {
    return {
      id: 'hastalik', ad: 'Hastalık', seviye: 'dusuk', nedenler,
      ozet: profil.donem === 'bos'
        ? `Tarlan şu an boş (ekim öncesi): ${h.ad} riski yok.`
        : `${urun.ad} ${d.ad.toLocaleLowerCase('tr-TR')} döneminde; bitki büyümediği için ${h.ad} riski düşük.${nemli.length >= 12 ? ` Yine de son günlerde ${nemli.length} saat nem %90'ın üstündeydi; hava ısınıp bitki uyanınca risk hızla artar.` : ''}`,
      guven: { seviye: 'yuksek', neden: profil.donem === 'bos' ? 'Tarlada şu an bitki yok.' : 'Bitki şu an aktif değil; hastalık için yaprak ya da çiçek yok.' },
    }
  }
  let seviye = 'dusuk'
  if (uygun.length >= h.yuksek) seviye = 'yuksek'
  else if (uygun.length >= h.orta) seviye = 'orta'
  const ozet = {
    yuksek: `${uygun.length} saat boyunca nemli ve ${h.min}–${h.max} °C arası: ${h.ad} için uygun koşullar oluştu.`,
    orta: `${uygun.length} saat boyunca nemli ve ılık: ${h.ad} için koşullar oluşmaya başladı.`,
    dusuk: ortSic < h.min
      ? `Ortalama ${derece(ortSic)}: ${h.ad} bu sıcaklıkta yavaş gelişir. ${nemli.length} saat yüksek nem var ama risk düşük.`
      : `Nemli saatler kısa (${uygun.length} saat): ${h.ad} riski düşük.`,
  }[seviye]
  const oneri = { yuksek: 'Yaprakları kontrol et; ilaçlama gerekip gerekmediğini ziraat mühendisine danış.', orta: 'Önümüzdeki günlerde yaprakları gözden geçir.', dusuk: null }[seviye]
  const guven = {
    seviye: 'orta',
    neden: 'Hesabın çoğu son 48 saatin gerçekleşen hava verisine dayanıyor; ama yaprak ıslaklığı doğrudan ölçülmüyor, nemden tahmin ediliyor.',
  }
  return { id: 'hastalik', ad: 'Hastalık', seviye, ozet, oneri, nedenler, guven, kaynak: 'Nem ve sıcaklık eşikleri yaklaşıktır; ziraat mühendisiyle doğrulanmalı.' }
}

// ---- Elle yazılan ürün: eşiğini bilmediğimiz yerde "risk yok" demek yanlış olur, bilmediğimizi söyleriz ----
function donEsiksiz(hava, profil, r) {
  const simdiT = hava.saatler[hava.simdi].t
  const g = [...r.gunler].sort((a, b) => a.etkin - b.etkin)[0]
  const ad = profil.urunAdi
  // Dönem eskidiyse eski eşik kullanılmaz (urunler.js donemCoz)
  const neden = profil.donemEski ? 'dönem bilgin eskidi, eski don eşiğini kullanmıyoruz' : 'don eşiğini bilmiyoruz'
  return {
    id: r.id, ad: r.ad, seviye: 'bilgi', ...(profil.donemEski && { seviyeAdi: 'Dönem eski' }), gunler: r.gunler.map((x) => ({ ...x, seviye: 'bilgi' })),
    ozet: `${ad} için ${neden}, o yüzden risk seviyesi veremiyoruz. 4 gün içinde en düşük ${derece(g.en.sicaklik)} (${ne(g.en.t, simdiT)}) bekleniyor${g.etkin <= 0 ? '; bitki seviyesinde sıfırın altına inebilir, ürünün dona hassassa önlem al' : ''}. ${profil.donemEski ? 'Profilinden dönemi ve eşiği güncelle.' : 'Eşiği biliyorsan profiline yaz.'}`,
    nedenler: [
      `En soğuk an ${ne(g.en.t, simdiT)}: hava ${derece(g.en.sicaklik)}, tahmini bitki seviyesi ${derece(g.etkin)}`,
      profil.donemEski ? 'Dönem mevsimle değişir; kışın geçerli olan eşik ilkbaharda don riskini gizleyebilir' : `${ad} listemizde yok: kritik sıcaklığını ziraat mühendisine sorup profiline ekleyebilirsin`,
    ],
  }
}

function hastalikBilinmeyen({ saatler, simdi }, profil) {
  const pencere = saatler.slice(Math.max(0, simdi - 48), simdi + 24)
  const nemli = pencere.filter((s) => s.nem >= 90).length
  return {
    id: 'hastalik', ad: 'Hastalık', seviye: 'bilgi', seviyeAdi: 'Bilgi yok',
    ozet: `${profil.urunAdi} hastalıkları için kuralımız yok. Son 48 saat ve yarın toplam ${nemli} saat nem %90 ve üstü${nemli >= 12 ? '; uzun süre ıslak kalan yaprakta mantar riski artar, yaprakları kontrol et' : ''}.`,
    nedenler: [`Nem %90 ve üstü: ${nemli} saat (yaprak ıslaklığı belirtisi)`],
  }
}

// ---- Yağış miktarını anlaşılır yazma ----
// mm gerçek ölçüdür: 1 mm = metrekareye 1 litre = dönüm başına 1 ton su. Tür sınıfları yaklaşıktır (toplam miktara göre).
export function yagisTuru(mm) {
  if (mm < 1) return 'çok hafif, toprağı ancak ıslatır'
  if (mm < 5) return 'hafif yağmur'
  if (mm < 15) return 'orta yağmur'
  if (mm < 30) return 'kuvvetli yağmur'
  return 'çok kuvvetli yağmur'
}
export const enYuksekOlasilik = (saatler) => {
  const o = saatler.map((s) => s.yagisOlasilik).filter((v) => v != null)
  return o.length ? Math.max(...o) : null
}
export const yagisAnlat = (mm, olasilik) =>
  `${r1(mm)} mm (${yagisTuru(mm)}${mm >= 1 ? `, dönüm başına ~${Math.round(mm)} ton su` : ''}${olasilik != null ? `; en yüksek olasılık %${olasilik}` : ''})`
export const YAGIS_OLCU = 'Yağış ölçüsü: 1 mm = metrekareye 1 litre = dönüm başına 1 ton su. Olasılık, o saatlerde yağış görülme ihtimali (Open-Meteo)'

// ---- Yağmur ----
function yagmur({ saatler, simdi }, profil) {
  const urun = urunBilgisi(profil)
  const ileri = saatler.slice(simdi, simdi + 48)
  const toplam = top(ileri, (s) => s.yagis)
  const ilk = ileri.find((s) => s.yagis >= 0.2)
  const enOlasi = enYuksekOlasilik(ileri)
  const nedenler = [`Önümüzdeki 48 saatte toplam yağış: ${yagisAnlat(toplam, enOlasi)}`]
  if (ilk) {
    nedenler.push(`Yağış ${ne(ilk.t, saatler[simdi].t)} civarı başlıyor`)
    if (ilk.yagisOlasilik != null) nedenler.push(`O saatte yağış olasılığı %${ilk.yagisOlasilik}`)
  }
  nedenler.push(YAGIS_OLCU)
  // Bu ürün ve dönemde yağmurun neyi etkileyeceği
  const is = {
    hasat: 'hasat', meyve: 'ilaçlama ve hasat', tutum: 'ilaçlama', cicek: 'ilaçlama', pembe: 'ilaçlama', uyanma: 'ilaçlama',
    buyume: 'biçim ve kurutma', surgun: 'ilaçlama', gelisme: 'ilaçlama', fide: 'ilaçlama',
  }[profil.donem] || 'kış ilaçlaması ve bahçe işleri'
  let seviye = 'dusuk'
  const saatSonra = ilk ? ileri.indexOf(ilk) : Infinity
  if (ilk && (toplam >= 5 || saatSonra <= 12)) seviye = 'yuksek'
  else if (ilk) seviye = 'orta'
  const ozet = ilk
    ? `${ne(ilk.t, saatler[simdi].t)} civarı yağmur başlıyor: 48 saatte ${r1(toplam)} mm, ${yagisTuru(toplam)}${enOlasi != null ? `, olasılık %${enOlasi}` : ''}.`
    : `48 saat yağış beklenmiyor: ${is} için uygun günler.`
  const oneri = ilk ? `${is[0].toLocaleUpperCase('tr-TR') + is.slice(1)} planın varsa yağmurdan önce bitir ya da ertele.` : null
  const olasilik = ilk?.yagisOlasilik
  const guven = !ilk
    ? { seviye: 'orta', neden: '48 saatlik tahminde yağış yok; yaz sağanakları gibi yerel yağışlar yine de çıkabilir.' }
    : olasilik >= 70
      ? { seviye: 'yuksek', neden: `Yağış olasılığı yüksek (%${olasilik}).` }
      : olasilik >= 40
        ? { seviye: 'orta', neden: `Yağış olasılığı orta (%${olasilik}); yağmur gelebilir de gelmeyebilir de.` }
        : { seviye: 'dusuk', neden: `Yağış olasılığı düşük (%${olasilik ?? '?'}); tahmin modeli az miktarda yağış görüyor.` }
  return { id: 'yagmur', ad: 'Yağmur', seviye, ozet, oneri, nedenler, guven, urunAd: urun.ad }
}

// ---- Sulama ----
function sulama({ saatler, simdi }, profil) {
  const urun = urunBilgisi(profil)
  const d = urun.donemler[profil.donem]
  const ileri = saatler.slice(simdi, simdi + 72)
  const simdiT = saatler[simdi].t
  const nem = saatler[simdi].toprakNem
  const et0 = top(ileri, (s) => s.et0)
  const yagis = top(ileri, (s) => s.yagis)
  const eksik = nem == null || ileri.some((s) => s.yagis == null || s.et0 == null)
  const nedenler = [
    `Toprak nemi (3–9 cm): ${nem != null ? `%${r1(nem * 100)}` : 'bilinmiyor'}`,
    `3 günde bitkinin kaybedeceği su (buharlaşma): ${r1(et0)} mm`,
    `3 günde beklenen yağış: ${yagisAnlat(yagis, enYuksekOlasilik(ileri))}`,
    YAGIS_OLCU,
  ]
  const olas = enYuksekOlasilik(ileri)
  let gecen = null
  if (profil.sonSulama) {
    gecen = Math.max(0, Math.round((Date.now() - Date.parse(profil.sonSulama + 'T12:00:00')) / 864e5))
    nedenler.push(`Son sulamadan bu yana ${gecen} gün geçti (${SULAMA[profil.sulama].toLocaleLowerCase('tr-TR')})`)
  }
  const yontem = {
    damla: 'Damla sistemini sabah erken çalıştır.',
    yagmurlama: 'Rüzgârsız sabah ya da akşam saatinde sula; gündüz buharlaşma kaybı yüksek.',
    salma: 'Akşam serinliğinde sula, suyu tarlada bekletme.',
    yok: '',
  }[profil.sulama]
  const fazla = urun.tur === 'agac' ? ' Fazla su köklere zarar verir, bodur ağaçlarda yatmaya yol açabilir.' : ' Fazla su kök çürümesine yol açabilir.'
  const adlar = { yuksek: 'Gerekli', orta: 'Yakında', dusuk: 'Gerek yok', bilgi: 'Bilgi yok' }

  let seviye = 'dusuk', ozet, oneri = null
  // "Bugün ne yapayım?" kartının satırı (bugunNeYapayim)
  let satir = { karar: 'Gerekmez', renk: 'dusuk', zaman: itibariyla(simdiT) }
  if (profil.sulama === 'yok') {
    satir = { ...satir, karar: 'Sulanmıyor', renk: 'bilgi', neden: 'Profilinde sulama yapmadığını seçmişsin.' }
    ozet = `Kuru tarım yapıyorsun; bilgi için toprak nemi %${nem != null ? r1(nem * 100) : '?'}, 3 günde ${r1(yagis)} mm yağış bekleniyor (${yagisTuru(yagis)}${olas != null ? `, olasılık %${olas}` : ''}).`
  } else if (PASIF.has(profil.donem) && nem >= 0.12) {
    satir.neden = profil.donem === 'bos' ? 'Tarla boş, su isteyen bitki yok.' : `${d.ad} döneminde su ihtiyacı çok az.`
    ozet = profil.donem === 'bos'
      ? `Tarlan şu an boş (ekim öncesi): sulama gerekmez. Toprak nemi %${r1(nem * 100)}; ekimden önce bu değeri takip et.`
      : `${d.ad} döneminde bitkinin su ihtiyacı çok az; toprak nemi %${r1(nem * 100)}. Şimdi sulamaya gerek yok.${fazla}`
  } else if (yagis >= 5) {
    // "yağmur bekleniyor" ifadesi kurum raporunda (SKA 12) ertelenen sulamayı saymak için aranıyor; değiştirme
    ozet = `3 gün içinde ${r1(yagis)} mm yağmur bekleniyor (${yagisTuru(yagis)}, dönüm başına ~${Math.round(yagis)} ton su${olas != null ? `; olasılık %${olas}` : ''}).`
    oneri = 'Sulamayı yağmurdan sonraya bırak, su ve emek boşa gitmesin.'
    const ilk = ileri.find((s) => s.yagis >= 0.2) || ileri.find((s) => s.yagis > 0)
    satir = { karar: 'Ertele', renk: 'orta', zaman: ne(ilk.t, simdiT), neden: `Yağmur başlıyor, 3 günde ${r1(yagis)} mm bekleniyor.` }
  } else if (eksik) {
    seviye = 'bilgi'
    ozet = 'Toprak nemi ya da yağış verisi eksik; sulama gerekip gerekmediğini bilmiyorum. Toprağı elinle kontrol et.'
    satir = bilmiyorum('Toprak nemi ya da yağış verisi eksik.')
  } else if (nem < 0.15 && et0 - yagis > 4) {
    seviye = 'yuksek'
    satir = { karar: 'Sula', renk: 'yuksek', zaman: { damla: 'sabah erken', yagmurlama: 'rüzgârsız sabah ya da akşam', salma: 'akşam serinliğinde' }[profil.sulama], neden: `Toprak kuruyor (nem %${r1(nem * 100)}), 3 günde ${r1(yagis)} mm yağmur bekleniyor.` }
    ozet = `Toprak kuruyor (nem %${r1(nem * 100)}) ve 3 günde ${r1(et0)} mm su kaybı var, yağmur yok: sulama zamanı.`
    oneri = yontem || null
  } else if (nem < 0.22 && et0 - yagis > 6) {
    seviye = 'orta'
    satir = { karar: 'Planla', renk: 'orta', zaman: '1–2 gün içinde', neden: `Toprak nemi azalıyor (%${r1(nem * 100)}).` }
    ozet = `Toprak nemi azalıyor (%${r1(nem * 100)}).`
    oneri = `1–2 gün içinde sulamayı planla. ${yontem}`.trim()
  } else {
    ozet = `Toprakta yeterli nem var (%${r1(nem * 100)}); 3 günlük su kaybı ${r1(et0)} mm. Şimdilik sulamaya gerek yok.${fazla}`
    satir.neden = `Toprakta yeterli nem var (%${r1(nem * 100)}).`
  }
  if (gecen != null && seviye === 'dusuk' && gecen < 3 && profil.sulama !== 'yok') ozet += ` ${gecen === 0 ? 'Bugün' : `${gecen} gün önce`} zaten sulamışsın.`
  const guven = { seviye: 'orta', neden: 'Toprak nemi tarlada ölçülmüyor, hava modelinden tahmin ediliyor. Karar vermeden önce toprağı elinle de kontrol et.' }
  return { id: 'sulama', ad: 'Sulama', seviye, ozet, oneri, nedenler, guven, seviyeAdi: adlar[seviye], satir }
}

// ---- İlaçlama saati ----
// Kural: gündüz (06.00–21.00), rüzgâr en fazla 15 km/s, 8–27 °C, o saatte yağmur yok ve sonraki 6 saatte 0,5 mm'den az.
// Botun cevabı ve "Bugün ne yapayım?" kartı aynı hesabı kullanır. Sadece havaya bakar: ilaç gerekip gerekmediğini ve
// hangisinin atılacağını söylemez.
const ILAC_ENGEL = [
  ['rüzgâr sert', (h, i) => h[i].ruzgar > 15],
  ['yağmur var ya da olası', (h, i) => h[i].yagis >= 0.1 || (h[i].yagisOlasilik ?? 0) >= 40 || top(h.slice(i, i + 6), (x) => x.yagis) >= 0.5],
  ['hava çok soğuk', (h, i) => h[i].sicaklik < 8],
  ['hava çok sıcak', (h, i) => h[i].sicaklik > 27],
]
const ilacVerisiVar = (h, i) => [h[i].ruzgar, h[i].sicaklik, ...h.slice(i, i + 6).map((x) => x.yagis)].every(Number.isFinite)

// gun verilirse sadece o gün, verilmezse önümüzdeki 72 saat. Dönüş:
//   araliklar: en az 2 saatlik uygun aralıklar, { bas, bit } saatler dizisindeki yerleri
//   engel: en sık görülen engel; eksik: bakılan saatlerden birinin verisi yok
export function ilacAraliklari({ saatler: h, simdi }, gun) {
  const say = ILAC_ENGEL.map(() => 0), bloklar = []
  let eksik = false
  for (let i = simdi; i < (gun ? h.length : Math.min(h.length, simdi + 72)); i++) {
    const saati = +h[i].t.slice(11, 13)
    if (saati < 6 || saati > 20 || (gun && h[i].t.slice(0, 10) !== gun)) continue
    if (!ilacVerisiVar(h, i)) { eksik = true; continue }
    const engeller = ILAC_ENGEL.map(([, var_]) => var_(h, i))
    engeller.forEach((e, k) => { say[k] += e })
    if (engeller.includes(true)) continue
    const b = bloklar.at(-1)
    if (b?.bit === i - 1) b.bit = i
    else bloklar.push({ bas: i, bit: i })
  }
  const enCok = Math.max(...say)
  const engel = enCok ? ILAC_ENGEL[say.indexOf(enCok)][0] : eksik ? 'hava verisi eksik' : 'gündüz saati kalmadı'
  return { araliklar: bloklar.filter((b) => b.bit > b.bas), engel, eksik }
}

// ---- Bugün ne yapayım? ----
// Çiftçi panelinin ilk kartı. Burada yeni eşik ve yeni hesap yoktur; kararlar yukarıdaki kurallardan gelir.
// Satır: { id, ad, karar (tek kelime), renk (risk seviyesi adı), zaman, neden }. Veri yoksa karar "Bilmiyorum"dur.
const bilmiyorum = (neden, zaman = null) => ({ karar: 'Bilmiyorum', renk: 'bilgi', zaman, neden })
const EKSIK_SAAT = 'Hava verisinde eksik saat var.'
const donVar = (g) => g.seviye === 'kritik' || g.seviye === 'yuksek'

// Bugün dahil 4 gün eksiksiz mi? Boş sıcaklık hesapta 0 °C sayılır, yanlış karar çıkar.
function dortGunTamam({ saatler, simdi }) {
  const son = gunEkle(saatler[simdi].t.slice(0, 10), 3) + 'T23:00'
  const bit = saatler.findIndex((s) => s.t === son)
  return bit >= simdi && saatler.slice(simdi, bit + 1).every((s) => [s.sicaklik, s.bulut, s.ruzgar].every(Number.isFinite))
}
// Eşikle karşılaştırılan bitki seviyesidir; havadan farklıysa ikisi de yazılır
const sicakligi = (g) => `hava ${derece(g.en.sicaklik)}${g.etkin < g.en.sicaklik - 0.05 ? `, bitki seviyesi ${derece(g.etkin)}` : ''}`

function donSatiri(hava, profil, analiz) {
  if (!dortGunTamam(hava)) return bilmiyorum(EKSIK_SAAT)
  const simdiT = hava.saatler[hava.simdi].t
  const r = donRiski(hava, profil, analiz)
  const enKotu = enKotuGun(r.gunler)
  const { t10 } = urunBilgisi(profil).donemler[profil.donem]
  if (r.seviye === 'bilgi') return bilmiyorum(`${profil.donemEski ? 'Dönem bilgin eskidi' : `${profil.urunAdi} için don eşiğini bilmiyoruz`}; 4 günde en düşük ${sicakligi(enKotu)}.`, ne(enKotu.en.t, simdiT))
  // Önce bu gece, sonra don beklenen ilk gün: ileride daha büyük bir don olması yakındakini gizlemesin
  const { ilk, son } = buGece(hava)
  const gece = enKotuGun(don(araligaKes(hava, ilk, son), profil, analiz).gunler)
  const g = donVar(gece) ? gece
    : r.gunler.find(donVar) || (gece.seviye === 'orta' ? gece : r.gunler.find((x) => x.seviye === 'orta')) || enKotu
  const satir = { renk: g.seviye, zaman: ne(g.en.t, simdiT) }
  if (g.seviye === 'dusuk') {
    // Sıfırın altı bekleniyorsa "don yok" denmez: don var ama bu dönemde zarar eşiğinin üstünde kalıyor
    return { ...satir, karar: g.etkin <= 0 ? 'Zararsız' : 'Beklenmiyor', neden: `4 günde en düşük ${sicakligi(g)}; ${t10 == null ? 'tarla boş, zarar görecek bitki yok' : `zarar eşiği ${derece(t10)}`}.` }
  }
  const sonra = SIRA[enKotu.seviye] < SIRA[g.seviye] ? ` Daha büyük risk: ${ne(enKotu.en.t, simdiT)}, hava ${derece(enKotu.en.sicaklik)}.` : ''
  return { ...satir, karar: donVar(g) ? 'Hazırlan' : 'Dikkat', neden: buyuk(`${sicakligi(g)}; zarar eşiği ${derece(t10)}.${sonra}`) }
}

function ilacSatiri(hava, profil) {
  const h = hava.saatler, simdiT = h[hava.simdi].t
  if (profil.donem === 'bos') return { karar: 'Gerekmez', renk: 'dusuk', zaman: itibariyla(simdiT), neden: 'Tarla boş, ilaçlanacak bitki yok.' }
  const saatleri = ({ bas, bit }) => `${gunAdi(h[bas].t, simdiT)} ${h[bas].t.slice(11, 16)}–${+h[bit].t.slice(11, 13) + 1}:00`
  const kis = PASIF.has(profil.donem) ? ' Bu dönemde sadece kış ilaçlaması yapılır.' : ''
  const bugun = ilacAraliklari(hava, simdiT.slice(0, 10))
  if (bugun.araliklar.length) {
    const b = bugun.araliklar[0]
    return { karar: 'Uygun', renk: 'dusuk', zaman: saatleri(b), neden: `Hava uygun: rüzgâr en fazla ${r1(Math.max(...h.slice(b.bas, b.bit + 1).map((x) => x.ruzgar)))} km/s, sonraki 6 saatte yağmur beklenmiyor.${kis}` }
  }
  const genel = ilacAraliklari(hava)
  if (bugun.eksik || (genel.eksik && !genel.araliklar.length)) return bilmiyorum(EKSIK_SAAT)
  return genel.araliklar.length
    ? { karar: 'Bekle', renk: 'orta', zaman: saatleri(genel.araliklar[0]), neden: `İlk uygun saat bu. Bugün olmaz: ${bugun.engel}.${kis}` }
    : { karar: 'Bekle', renk: 'orta', zaman: '3 gün içinde', neden: `Uygun 2 saatlik aralık yok: ${genel.engel}.${kis}` }
}

// Ekim / dikim: yalnızca tarla boşken ya da fide dönemindeyken; diğer dönemlerde null. Ekilen bitki önce fide olur, bu
// yüzden var olan fide eşiği (urunler.js) kullanılır. Bot "ekim yapayım mı?" sorusuna aynı kararı verir.
export function ekimKarari(hava, profil, analiz) {
  if (profil.donem !== 'bos' && profil.donem !== 'fide') return null
  if (!dortGunTamam(hava)) return bilmiyorum(EKSIK_SAAT)
  // Elle yazılan üründe girilen eşik o anki dönemindir; tarla boşken fideninki bilinmiyor
  const p = { ...profil, donem: 'fide', ...(profil.urun === 'diger' && profil.donem === 'bos' && { esik: null }) }
  const { ad, donemler: { fide: { t10 } } } = urunBilgisi(p)
  const { gunler, nedenler } = don(hava, p, analiz)
  const simdiT = hava.saatler[hava.simdi].t
  const g = enKotuGun(gunler)
  const zaman = ne(g.en.t, simdiT), esik = `fide için zarar eşiği ${derece(t10)}`
  if (t10 == null) return bilmiyorum(`${ad} fidesinin don eşiğini bilmiyoruz; 4 günde en düşük ${sicakligi(g)}.`, zaman)
  if (donVar(g)) return { karar: 'Ertele', renk: g.seviye, zaman, neden: `Don bekleniyor: ${sicakligi(g)}; ${esik}.`, nedenler }
  // Ürün takviminde fide dönemi bu ay ya da gelecek ay değilse mevsimi değildir: kışın 4 donsuz gün "uygun" demek değildir
  const takvim = URUNLER[p.urun]?.takvim, ay = +simdiT.slice(5, 7)
  if (profil.donem === 'bos' && takvim && ![ay, (ay % 12) + 1].some((a) => takvim[a] === 'fide')) {
    const aylar = Object.keys(takvim).filter((a) => takvim[a] === 'fide').map((a) => AYLAR[a - 1].toLocaleLowerCase('tr-TR')).join(' ve ')
    return { karar: 'Bekle', renk: 'orta', zaman: aylar, neden: `Takvime göre fide dönemi o aylarda. 4 günde en düşük ${sicakligi(g)}.`, nedenler }
  }
  if (g.seviye === 'orta') return { karar: 'Dikkat', renk: 'orta', zaman, neden: buyuk(`${sicakligi(g)}; ${esik}, çok yakın. Karar vermeden yarın yeniden bak.`), nedenler }
  return { karar: 'Uygun', renk: 'dusuk', zaman, neden: `4 günde en düşük ${sicakligi(g)}; ${esik}. Daha sonrasını bilmiyoruz.`, nedenler }
}

// hava yoksa (alınamadıysa) bütün satırlar "Bilmiyorum" olur
export function bugunNeYapayim(hava, profil, analiz) {
  const satir = (id, ad, karar) => ({ id, ad, ...(hava ? karar() : bilmiyorum('Hava verisi alınamadı.')) })
  return [
    satir('don', 'Don', () => donSatiri(hava, profil, analiz)),
    satir('ilac', 'İlaçlama', () => ilacSatiri(hava, profil)),
    satir('sulama', 'Sulama', () => sulama(hava, profil).satir),
    (profil.donem === 'bos' || profil.donem === 'fide') && satir('ekim', 'Ekim / dikim', () => ekimKarari(hava, profil, analiz)),
  ].filter(Boolean)
}

// ---- Tarlaya özel notlar (uydu ve araziden) ----
export function tarlaNotlari(analiz, profil) {
  const notlar = []
  if (!analiz) return notlar
  const a = analiz.arazi
  if (a) {
    if (a.cukur) notlar.push({ baslik: 'Tarlan çukurda', metin: `Tarlan çevresinden yaklaşık ${r1(Math.abs(a.fark))} m aşağıda. Açık ve rüzgârsız gecelerde soğuk hava burada birikir; don uyarılarını buna göre 1 °C daha sıkı hesaplıyoruz.` })
    else if (a.yuksekte) notlar.push({ baslik: 'Tarlan yamaçta', metin: `Tarlan çevresinden yaklaşık ${r1(a.fark)} m yukarıda. Soğuk hava aşağı aktığı için gece donlarına karşı çevresine göre daha şanslı.` })
    else notlar.push({ baslik: 'Arazi düz', metin: `Tarlan çevresiyle aynı seviyede (${Math.abs(a.fark) < 0.5 ? 'fark yok' : `fark ${r1(Math.abs(a.fark))} m`}). Soğuk hava birikmesi beklenmiyor.` })
  }
  const n = analiz.ndvi
  if (n?.ort != null) {
    if (n.zayif) {
      notlar.push({ baslik: `${YON_ADI[n.zayif.ad][0].toLocaleUpperCase('tr-TR') + YON_ADI[n.zayif.ad].slice(1)} kısım daha zayıf`, metin: `Son uydu görüntüsünde (${tarihYaz(n.tarih)}) tarlanın ${YON_ADI[n.zayif.ad]} yarısında bitki sağlığı ortalamadan %${Math.round(n.zayif.oran * 100)} düşük. Sulama, gübre ya da hastalık kontrolüne önce oradan başla.` })
    } else if (n.ort < 0.3) {
      notlar.push({ baslik: 'Bitki örtüsü az', metin: `Son uydu görüntüsünde (${tarihYaz(n.tarih)}) ortalama NDVI ${r2(n.ort)}. ${PASIF.has(profil.donem) ? 'Bu dönem için normal.' : 'Aktif büyüme döneminde bu düşük; tarlayı yakından kontrol et.'}` })
    } else {
      notlar.push({ baslik: 'Tarla dengeli', metin: `Son uydu görüntüsünde (${tarihYaz(n.tarih)}) ortalama NDVI ${r2(n.ort)}; tarlanın bir yarısı diğerinden belirgin zayıf değil.` })
    }
  }
  const e = analiz.egilim
  if (e && e.gun >= 10) {
    const yon = e.degisim <= -0.08 ? 'düştü' : e.degisim >= 0.08 ? 'arttı' : 'pek değişmedi'
    notlar.push({ baslik: 'Son haftalar', metin: `Bitki sağlığı (NDVI) son ${e.gun} günde ${r2(e.once)} → ${r2(e.simdi)}: ${yon}.${yon === 'düştü' && !PASIF.has(profil.donem) ? ' Büyüme döneminde düşüş su eksikliği ya da hastalık işareti olabilir.' : ''}` })
  }
  return notlar
}

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']
function tarihYaz(t) {
  const [, a, g] = t.split('-').map(Number)
  return `${g} ${AYLAR[a - 1]}`
}

// Sadece don kuralını çalıştırır (geçmiş don gecesi tekrar oynatması için)
export function donHesapla(hava, profil, analiz) {
  const r = don(hava, profil, analiz)
  return { ...r, ozet: buyuk(r.ozet) }
}

// Eşiği bilinmeyen (elle yazılan) üründe risk seviyesi verilmez
function donRiski(hava, profil, analiz) {
  const r = don(hava, profil, analiz)
  return profil.urun === 'diger' && profil.donem !== 'bos' && profil.esik == null ? donEsiksiz(hava, profil, r) : r
}

export function riskleriHesapla(hava, profil, analiz) {
  const liste = [donRiski(hava, profil, analiz), profil.urun === 'diger' ? hastalikBilinmeyen(hava, profil) : hastalik(hava, profil), yagmur(hava, profil), sulama(hava, profil)]
    .map((r) => ({ ...r, ozet: buyuk(r.ozet), oneri: r.oneri ? buyuk(r.oneri) : null }))
  // İlk söylenecek: en yüksek risk (eşitse don > hastalık > yağmur > sulama)
  const oncelikli = [...liste].sort((a, b) => SIRA[a.seviye] - SIRA[b.seviye])[0]
  return { liste, oncelikli }
}
