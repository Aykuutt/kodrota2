// Canlı hava verisi (Open-Meteo) ve açıklanabilir risk kuralları.
// Her risk kararını hangi veriye dayanarak verdiğini "nedenler" listesinde söyler.
// Open-Meteo: ücretsiz, hesapsız, ticari olmayan kullanım. Kaynak gösterilmeli (CC BY 4.0).

export const HAVA_KAYNAK = 'Hava verisi: Open-Meteo.com (CC BY 4.0)'

const ALANLAR = [
  'temperature_2m', 'relative_humidity_2m', 'cloud_cover', 'wind_speed_10m',
  'precipitation', 'precipitation_probability', 'soil_moisture_3_to_9cm', 'et0_fao_evapotranspiration',
]

// Saatlik veri: son 2 gün + önümüzdeki 3 gün, tarlanın yerel saatiyle.
export async function havaGetir(lat, lon) {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: lat, longitude: lon, hourly: ALANLAR.join(','), current: 'temperature_2m',
    past_days: 2, forecast_days: 3, timezone: 'auto',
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
    yagis: h.precipitation[i] ?? 0,
    yagisOlasilik: h.precipitation_probability[i],
    toprakNem: h.soil_moisture_3_to_9cm[i],
    et0: h.et0_fao_evapotranspiration[i] ?? 0,
  }))
  const simdiSaat = j.current.time.slice(0, 13) + ':00'
  let simdi = saatler.findIndex((s) => s.t === simdiSaat)
  if (simdi < 0) simdi = 48
  return { saatler, simdi, anlik: j.current.temperature_2m }
}

// ---- Yardımcılar ----
const GUNLER = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']
function ne(t, simdiT) {
  // "bu gece 03:00", "yarın 14:00", "Perşembe 09:00"
  const g = (x) => x.slice(0, 10)
  const saat = t.slice(11, 16)
  const fark = Math.round((Date.parse(g(t)) - Date.parse(g(simdiT))) / 864e5)
  const h = +t.slice(11, 13)
  if (fark === 0) return `${h >= 18 ? 'bu akşam' : h < 7 ? 'bu gece' : 'bugün'} ${saat}`
  if (fark === 1 && h < 7) return `bu gece ${saat}`
  if (fark === 1) return `yarın ${saat}`
  return `${GUNLER[new Date(g(t) + 'T12:00:00').getDay()]} ${saat}`
}
const top = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0)
const r1 = (v) => Math.round(v * 10) / 10

// ---- Kurallar ----
// seviye: 'yuksek' | 'orta' | 'dusuk'

function don({ saatler, simdi }) {
  const ileri = saatler.slice(simdi, simdi + 48)
  const enSoguk = ileri.reduce((a, b) => (b.sicaklik < a.sicaklik ? b : a), ileri[0])
  const acik = enSoguk.bulut < 30
  const sakin = enSoguk.ruzgar < 8
  const nedenler = [`En düşük sıcaklık ${ne(enSoguk.t, saatler[simdi].t)}: ${r1(enSoguk.sicaklik)} °C`]
  if (acik) nedenler.push(`Gökyüzü açık (bulut %${enSoguk.bulut}): toprak ısısını hızlı kaybeder`)
  else nedenler.push(`Bulutlu (bulut %${enSoguk.bulut}): bulut, ısı kaybını yavaşlatır`)
  if (sakin) nedenler.push(`Rüzgâr zayıf (${r1(enSoguk.ruzgar)} km/s): soğuk hava yere çöker`)
  else nedenler.push(`Rüzgâr ${r1(enSoguk.ruzgar)} km/s: havayı karıştırır, don ihtimalini azaltır`)

  let seviye = 'dusuk'
  if (enSoguk.sicaklik <= -2) seviye = 'yuksek'
  else if (enSoguk.sicaklik <= 0.5) seviye = acik && sakin ? 'yuksek' : 'orta'
  else if (enSoguk.sicaklik <= 2.5 && acik && sakin) seviye = 'orta' // açık ve sakin gecede yer, havadan soğuk olur

  const ozet = {
    yuksek: `${ne(enSoguk.t, saatler[simdi].t)} civarı ${r1(enSoguk.sicaklik)} °C bekleniyor. Don riski yüksek: hassas bitkileri örtmeyi ve önlem almayı düşün.`,
    orta: `${ne(enSoguk.t, saatler[simdi].t)} civarı ${r1(enSoguk.sicaklik)} °C bekleniyor. Hafif don olabilir, alçak yerleri takip et.`,
    dusuk: `Önümüzdeki 48 saatte don beklenmiyor. En düşük ${r1(enSoguk.sicaklik)} °C.`,
  }[seviye]
  return {
    id: 'don', ad: 'Don', seviye, ozet, nedenler,
    not: 'Dona dayanıklılık ürüne ve döneme göre değişir: kışın uykudaki ağaçlar soğuğa dayanır, çiçek ve tomurcuk dönemi hassastır.',
  }
}

function hastalik({ saatler, simdi }) {
  const pencere = saatler.slice(Math.max(0, simdi - 48), simdi + 24)
  const nemli = pencere.filter((s) => s.nem >= 90)
  const uygun = nemli.filter((s) => s.sicaklik >= 10 && s.sicaklik <= 25)
  const ortSic = top(pencere, (s) => s.sicaklik) / pencere.length
  const nedenler = [
    `Son 48 saat + yarın: ${nemli.length} saat boyunca nem %90 ve üstü`,
    `Bunların ${uygun.length} saati mantar için uygun sıcaklıkta (10–25 °C)`,
    `Ortalama sıcaklık ${r1(ortSic)} °C`,
  ]
  let seviye = 'dusuk'
  if (uygun.length >= 10) seviye = 'yuksek'
  else if (uygun.length >= 5) seviye = 'orta'
  const ozet = {
    yuksek: 'Uzun süre nemli ve ılık: mantar hastalığı riski yüksek. Yaprakları kontrol et, gerekirse ziraat mühendisine danış.',
    orta: 'Nemli saatler artıyor: mantar hastalığı için orta risk. Yaprakları gözden geçir.',
    dusuk: ortSic < 10
      ? 'Hava soğuk: mantar hastalıkları bu sıcaklıkta yavaş gelişir. Risk düşük.'
      : 'Nem uzun sürmüyor: hastalık riski düşük.',
  }[seviye]
  return { id: 'hastalik', ad: 'Hastalık', seviye, ozet, nedenler }
}

function yagmur({ saatler, simdi }) {
  const ileri = saatler.slice(simdi, simdi + 48)
  const toplam = top(ileri, (s) => s.yagis)
  const ilk = ileri.find((s) => s.yagis >= 0.2)
  const nedenler = [`Önümüzdeki 48 saatte toplam yağış: ${r1(toplam)} mm`]
  if (ilk) {
    nedenler.push(`Yağış ${ne(ilk.t, saatler[simdi].t)} civarı başlıyor`)
    if (ilk.yagisOlasilik != null) nedenler.push(`O saatte yağış olasılığı %${ilk.yagisOlasilik}`)
  }
  let seviye = 'dusuk'
  const saatSonra = ilk ? ileri.indexOf(ilk) : Infinity
  if (ilk && (toplam >= 5 || saatSonra <= 12)) seviye = 'yuksek'
  else if (ilk) seviye = 'orta'
  const ozet = ilk
    ? `${ne(ilk.t, saatler[simdi].t)} civarı yağmur başlıyor (48 saatte ${r1(toplam)} mm). İlaçlamayı yağmurdan önce bitir ya da ertele; hasat varsa ona göre planla.`
    : 'Önümüzdeki 48 saatte yağış beklenmiyor: ilaçlama ve hasat için uygun.'
  return { id: 'yagmur', ad: 'Yağmur', seviye, ozet, nedenler }
}

function sulama({ saatler, simdi }) {
  const ileri = saatler.slice(simdi, simdi + 72)
  const nem = saatler[simdi].toprakNem
  const et0 = top(ileri, (s) => s.et0)
  const yagis = top(ileri, (s) => s.yagis)
  const nedenler = [
    `Toprak nemi (3–9 cm): ${nem != null ? r1(nem * 100) : '?'} %`,
    `3 günde bitkinin kaybedeceği su (buharlaşma): ${r1(et0)} mm`,
    `3 günde beklenen yağış: ${r1(yagis)} mm`,
  ]
  let seviye = 'dusuk'
  let ozet
  if (yagis >= 5) {
    ozet = `3 gün içinde ${r1(yagis)} mm yağmur bekleniyor. Şimdi sulama, suyu ve emeği boşa harcama.`
  } else if (nem != null && nem < 0.15 && et0 - yagis > 4) {
    seviye = 'yuksek'
    ozet = 'Toprak kuruyor ve yağmur beklenmiyor: sulama zamanı.'
  } else if (nem != null && nem < 0.22 && et0 - yagis > 6) {
    seviye = 'orta'
    ozet = 'Toprak nemi azalıyor. 1–2 gün içinde sulamayı planla.'
  } else {
    ozet = 'Toprakta yeterli nem var. Şimdilik sulamaya gerek yok; fazla su köklere ve ağaçlara zarar verebilir.'
  }
  return { id: 'sulama', ad: 'Sulama', seviye, ozet, nedenler, seviyeAdi: { yuksek: 'Gerekli', orta: 'Yakında', dusuk: 'Gerek yok' }[seviye] }
}

const SIRA = { yuksek: 0, orta: 1, dusuk: 2 }

export function riskleriHesapla(hava) {
  const liste = [don(hava), hastalik(hava), yagmur(hava), sulama(hava)]
  // Tarla Ajanı'nın ilk söyleyeceği: en yüksek risk (eşitse don > hastalık > yağmur > sulama)
  const oncelikli = [...liste].sort((a, b) => SIRA[a.seviye] - SIRA[b.seviye])[0]
  return { liste, oncelikli }
}

export const SEVIYE_ADI = { yuksek: 'Yüksek', orta: 'Orta', dusuk: 'Düşük' }
