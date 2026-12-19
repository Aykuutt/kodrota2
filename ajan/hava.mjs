// Hava ve tarla verisini toplar: Open-Meteo saatlik tahmin (+ son 7 gün) ve uydudan son NDVI.
// Open-Meteo: ücretsiz, hesapsız, ticari olmayan kullanım. Kaynak gösterilmeli (CC BY 4.0).

import { readFile } from 'node:fs/promises'

const SAHNE = new URL('../tarla-site/public/uydu/sahne.json', import.meta.url)
const ALANLAR = [
  'temperature_2m', 'relative_humidity_2m', 'dew_point_2m', 'cloud_cover', 'wind_speed_10m',
  'precipitation', 'soil_moisture_3_to_9cm', 'et0_fao_evapotranspiration',
]
export const KAYNAK = 'Hava verisi: Open-Meteo.com (CC BY 4.0)'

// Tarla bilgisi: ad, merkez koordinat ve son NDVI (uydu-servis/site-verisi.mjs üretir)
export async function tarlaBilgisi() {
  const sahne = JSON.parse(await readFile(SAHNE, 'utf8'))
  const nok = sahne.tarla.sinir.coordinates[0].slice(0, -1)
  const lon = nok.reduce((s, p) => s + p[0], 0) / nok.length
  const lat = nok.reduce((s, p) => s + p[1], 0) / nok.length
  const son = sahne.tarihler.at(-1)
  return {
    ad: sahne.tarla.ad,
    lat: +lat.toFixed(5),
    lon: +lon.toFixed(5),
    ndvi: son ? { deger: son.ortalama, tarih: son.tarih } : null,
  }
}

// Saatlik veri: her saat bir nesne. Saatler İstanbul saatiyle 'YYYY-MM-DDTHH:00'.
export async function havaVerisi(lat, lon) {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: lat, longitude: lon, hourly: ALANLAR.join(','),
    past_days: 7, forecast_days: 3, timezone: 'Europe/Istanbul',
  })
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`)
  const j = await res.json()
  const h = j.hourly
  return h.time.map((t, i) => ({
    t,
    sicaklik: h.temperature_2m[i],
    nem: h.relative_humidity_2m[i],
    ciy: h.dew_point_2m[i],
    bulut: h.cloud_cover[i],
    ruzgar: h.wind_speed_10m[i],
    yagis: h.precipitation[i],
    toprakNem: h.soil_moisture_3_to_9cm[i],
    et0: h.et0_fao_evapotranspiration[i],
  }))
}

// Şu anki saat, İstanbul saatiyle, Open-Meteo biçiminde
export function simdi(tarih = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(tarih).map((x) => [x.type, x.value])
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:00`
}
