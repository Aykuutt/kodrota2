// Seçilen bir tarla için uydu sahnesi üretir: NDVI serisi, gerçek renk ve NDVI görüntüleri, yükseklik.
// Hem yerel sunucu (sunucu.mjs, dosyaları diske yazar) hem Vercel fonksiyonu (api/tarla.mjs, görüntüleri
// cevaba gömer) bu dosyayı kullanır.

import {
  geoBounds, bboxBounds, olcu, aralik, kaynakNotu,
  ndviSerisi, goruntu, demGoruntu, GERCEK_RENK, NDVI_RENK,
} from './uydu.mjs'
import { dem30, demPng } from './dem30.mjs'
import { createHash } from 'node:crypto'

const GUN = 180 // kaç gün geriye bakılsın
const MIN_ACIK = 0.8 // tarlanın en az bu kadarı bulutsuz olmalı
const EN_FAZLA_TARIH = 8 // en fazla kaç tarihin görüntüsü indirilsin (hız ve kota için)

export function kutu(noktalar) {
  const xs = noktalar.map((p) => p[0])
  const ys = noktalar.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

// "lon,lat;lon,lat;..." -> [[lon,lat],...]. Hatalıysa açıklamalı hata fırlatır.
export function sinirCoz(metin) {
  if (!metin) throw new Error('Tarla sınırı gönderilmedi.')
  const noktalar = metin.split(';').map((p) => p.split(',').map(Number))
  if (noktalar.length < 3 || noktalar.length > 60) throw new Error('Tarla sınırı 3 ile 60 nokta arasında olmalı.')
  for (const [lon, lat] of noktalar) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 85) {
      throw new Error('Koordinatlar geçersiz.')
    }
  }
  const yuvarla = noktalar.map(([lon, lat]) => [+lon.toFixed(5), +lat.toFixed(5)])
  const { genislikM, yukseklikM } = olcu(kutu(yuvarla))
  if (genislikM < 20 || yukseklikM < 20) throw new Error('Tarla çok küçük (en az 20 x 20 m olmalı).')
  if (genislikM > 2000 || yukseklikM > 2000) throw new Error('Tarla çok büyük (en fazla 2 x 2 km).')
  return yuvarla
}

export const anahtarOf = (noktalar) => createHash('sha1').update(JSON.stringify(noktalar)).digest('hex').slice(0, 12)

// Aynı anda en fazla n iş
async function havuz(items, n, fn) {
  let k = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (k < items.length) {
      const j = k++
      await fn(items[j], j)
    }
  }))
}

// Diziden en fazla n elemanı eşit aralıklarla seç (sonuncusu her zaman dahil)
function esitSec(dizi, n) {
  if (dizi.length <= n) return dizi
  const out = []
  for (let k = 0; k < n; k++) out.push(dizi[Math.round((k * (dizi.length - 1)) / (n - 1))])
  return [...new Set(out)]
}

// Dönüş: { sahne, dosyalar }. dosyalar: { 'rgb-2026-12-18.png': Buffer, ..., 'dem.png': Buffer }
// sahne içindeki dosya adları dosyalar'daki anahtarlardır; temel adresi çağıran belirler.
export async function sahneUret(noktalar) {
  const anahtar = anahtarOf(noktalar)
  const halka = [...noktalar, noktalar[0]]
  const sinir = { type: 'Polygon', coordinates: [halka] }
  const t = kutu(noktalar)
  const tarlaOlcu = olcu(t)

  // Sahne = tarla + çevresi. Pay tarlanın büyüklüğüne göre 250–600 m.
  const payM = Math.min(600, Math.max(250, Math.max(tarlaOlcu.genislikM, tarlaOlcu.yukseklikM) * 1.2))
  const enlem = ((t[1] + t[3]) / 2) * (Math.PI / 180)
  const payLon = payM / (111320 * Math.cos(enlem))
  const payLat = payM / 110574
  const sahneBbox = [t[0] - payLon, t[1] - payLat, t[2] + payLon, t[3] + payLat].map((v) => +v.toFixed(6))
  const { genislikM, yukseklikM } = olcu(sahneBbox)
  const imgBoyut = { width: Math.max(16, Math.round(genislikM / 10)), height: Math.max(16, Math.round(yukseklikM / 10)) }
  const demBoyut = { width: 96, height: Math.max(16, Math.round((96 * yukseklikM) / genislikM)) }

  // Her aşamanın süresi (saniye): sunumda ve hata ayıklarken nerede zaman harcandığı görünsün
  const t0 = Date.now()
  const sureler = {}
  const sn = (bas) => +((Date.now() - bas) / 1000).toFixed(1)

  // Copernicus istatistiği tarlanın dış kutusunu sayar; kutunun içinde ama tarlanın dışında kalan pikseller
  // "veri yok" görünür. Düzensiz (gerçek sınırlı) tarlada açık günler bulutlu sanılmasın diye bulutsuz oranı
  // tarlanın kutudaki payına bölerek düzeltiyoruz. Kare tarlada pay 1'dir, sonuç değişmez.
  const kutuAlan = (t[2] - t[0]) * (t[3] - t[1])
  const tarlaAlan = Math.abs(halka.slice(0, -1).reduce((s, [x, y], i) => {
    const [x2, y2] = halka[i + 1]
    return s + x * y2 - x2 * y
  }, 0)) / 2
  const pay = kutuAlan > 0 ? Math.min(1, Math.max(0.05, tarlaAlan / kutuAlan)) : 1

  const { from, to } = aralik(GUN)
  const seri = (await ndviSerisi(geoBounds(sinir), from, to))
    .map((s) => ({ ...s, acikOran: +Math.min(1, s.acikOran / pay).toFixed(2) }))
    .filter((s) => s.acikOran >= MIN_ACIK && s.ortalama !== null)
  sureler.ndviSerisi = sn(t0)
  const secilen = esitSec(seri, EN_FAZLA_TARIH)

  const dosyalar = {}
  const sb = bboxBounds(sahneBbox)
  const bozuk = new Set()

  // Görüntüler ve yükseklik aynı anda indirilir
  const t1 = Date.now()
  const demIsi = (async () => {
    try {
      const { veri } = await dem30(sahneBbox, demBoyut)
      dosyalar['dem.png'] = demPng(veri, demBoyut.width, demBoyut.height)
      return 'Copernicus DEM GLO-30 (AWS açık kopya)'
    } catch {
      dosyalar['dem.png'] = await demGoruntu(sb, demBoyut)
      return 'Copernicus DEM GLO-90'
    } finally {
      sureler.yukseklik = sn(t1)
    }
  })()
  await havuz(secilen, 4, async (s) => {
    try {
      const [rgb, ndvi] = await Promise.all([
        goruntu(sb, GERCEK_RENK, s.tarih, imgBoyut),
        goruntu(sb, NDVI_RENK, s.tarih, imgBoyut),
      ])
      dosyalar[`rgb-${s.tarih}.png`] = rgb
      dosyalar[`ndvi-${s.tarih}.png`] = ndvi
    } catch {
      bozuk.add(s.tarih) // Copernicus tarafında bozuk sahne: bu tarihi atla
    }
  })
  sureler.goruntuler = sn(t1)
  const demKaynak = await demIsi
  sureler.toplam = sn(t0)
  const iyi = secilen.filter((s) => !bozuk.has(s.tarih))

  const sahne = {
    anahtar,
    uretildi: new Date().toISOString(),
    tarla: { ad: 'Seçtiğin tarla', sinir, merkez: [+((t[0] + t[2]) / 2).toFixed(5), +((t[1] + t[3]) / 2).toFixed(5)] },
    sahne: { bbox: sahneBbox, genislikM, yukseklikM },
    dem: { dosya: 'dem.png', genislik: demBoyut.width, yukseklik: demBoyut.height, kodlama: '(R*65536+G*256+B)/10-1000 metre' },
    tarihler: iyi.map((s) => ({ ...s, rgb: `rgb-${s.tarih}.png`, ndvi: `ndvi-${s.tarih}.png` })),
    seri, // tüm açık günlerin NDVI değerleri
    kaynak: kaynakNotu(to.getUTCFullYear()),
    demKaynak,
    sureler, // { ndviSerisi, goruntuler, yukseklik, toplam } saniye
  }
  return { sahne, dosyalar }
}

// Görüntüleri sahnenin içine data URL olarak gömer (ayrı dosya sunulamayan yerler için, örn. Vercel)
export function gomulu({ sahne, dosyalar }) {
  const url = (ad) => `data:image/png;base64,${dosyalar[ad].toString('base64')}`
  return {
    ...sahne,
    temel: '',
    dem: { ...sahne.dem, dosya: url(sahne.dem.dosya) },
    tarihler: sahne.tarihler.map((t) => ({ ...t, rgb: url(t.rgb), ndvi: url(t.ndvi) })),
  }
}
