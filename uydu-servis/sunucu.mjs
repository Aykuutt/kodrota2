// Tarla Ajanı sunucusu: siteyi (tarla-site/dist) ve canlı uydu API'sini aynı yerden sunar.
// Çalıştır: node sunucu.mjs   (PORT ortam değişkeniyle port değişir, varsayılan 8787)
//
// GET /api/tarla?sinir=lon,lat;lon,lat;...  -> seçilen tarlanın uydu sahnesi (sahne.json biçiminde)
// GET /api/dosya/<anahtar>/<dosya>.png      -> o sahnenin görüntüleri
// GET /api/saglik                           -> sunucu ayakta mı
//
// CDSE şifresi sadece sunucuda durur (.env ya da ortam değişkeni), tarayıcıya hiç gitmez.
// Aynı tarla tekrar sorulursa sonuç önbellekten gelir; Copernicus kotası boşa harcanmaz.

import http from 'node:http'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, stat, rename, rm } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  geoBounds, bboxBounds, olcu, aralik, kaynakNotu,
  ndviSerisi, goruntu, demGoruntu, GERCEK_RENK, NDVI_RENK,
} from './uydu.mjs'
import { dem30, demPng } from './dem30.mjs'

const PORT = +process.env.PORT || 8787
const SITE = fileURLToPath(new URL('../tarla-site/dist/', import.meta.url))
const ONBELLEK = fileURLToPath(new URL('./onbellek/', import.meta.url))

const GUN = 180 // kaç gün geriye bakılsın
const MIN_ACIK = 0.8 // tarlanın en az bu kadarı bulutsuz olmalı
const EN_FAZLA_TARIH = 8 // en fazla kaç tarihin görüntüsü indirilsin (hız ve kota için)
const ONBELLEK_SURE = 12 * 3600e3 // bu süreden eski sonuçlar yeniden çekilir
const AYNI_ANDA = 2 // aynı anda en fazla kaç tarla işlensin
const SAATLIK_SINIR = 15 // bir IP saatte en fazla kaç yeni tarla isteyebilir

const TURLER = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
}

// ---------- Yardımcılar ----------

function json(res, kod, veri) {
  res.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(veri))
}

// "lon,lat;lon,lat;..." -> [[lon,lat],...]. Hatalıysa açıklamalı hata fırlatır.
function sinirCoz(metin) {
  if (!metin) throw new Error('Tarla sınırı gönderilmedi.')
  const noktalar = metin.split(';').map((p) => p.split(',').map(Number))
  if (noktalar.length < 3 || noktalar.length > 60) throw new Error('Tarla sınırı 3 ile 60 nokta arasında olmalı.')
  for (const [lon, lat] of noktalar) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 85) {
      throw new Error('Koordinatlar geçersiz.')
    }
  }
  const yuvarla = noktalar.map(([lon, lat]) => [+lon.toFixed(5), +lat.toFixed(5)])
  const bbox = kutu(yuvarla)
  const { genislikM, yukseklikM } = olcu(bbox)
  if (genislikM < 20 || yukseklikM < 20) throw new Error('Tarla çok küçük (en az 20 x 20 m olmalı).')
  if (genislikM > 2000 || yukseklikM > 2000) throw new Error('Tarla çok büyük (en fazla 2 x 2 km).')
  return yuvarla
}

function kutu(noktalar) {
  const xs = noktalar.map((p) => p[0])
  const ys = noktalar.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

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

// ---------- Basit sıra: aynı anda en fazla AYNI_ANDA tarla işlenir ----------
let calisan = 0
const bekleyen = []
async function sirayla(fn) {
  if (calisan >= AYNI_ANDA) await new Promise((r) => bekleyen.push(r))
  calisan++
  try {
    return await fn()
  } finally {
    calisan--
    bekleyen.shift()?.()
  }
}

// ---------- Tarla sahnesi üretimi ----------

async function sahneUret(anahtar, noktalar) {
  const t0 = Date.now()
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

  const { from, to } = aralik(GUN)
  const seri = (await ndviSerisi(geoBounds(sinir), from, to)).filter((s) => s.acikOran >= MIN_ACIK && s.ortalama !== null)
  const secilen = esitSec(seri, EN_FAZLA_TARIH)

  const gecici = join(ONBELLEK, `${anahtar}.gecici-${process.pid}-${Date.now()}`)
  await mkdir(gecici, { recursive: true })

  const sb = bboxBounds(sahneBbox)
  const bozuk = new Set()
  await havuz(secilen, 4, async (s) => {
    try {
      const [rgb, ndvi] = await Promise.all([
        goruntu(sb, GERCEK_RENK, s.tarih, imgBoyut),
        goruntu(sb, NDVI_RENK, s.tarih, imgBoyut),
      ])
      await writeFile(join(gecici, `rgb-${s.tarih}.png`), rgb)
      await writeFile(join(gecici, `ndvi-${s.tarih}.png`), ndvi)
    } catch {
      bozuk.add(s.tarih) // Copernicus tarafında bozuk sahne: bu tarihi atla
    }
  })
  const iyi = secilen.filter((s) => !bozuk.has(s.tarih))

  // Yükseklik: önce 30 m (AWS açık kopya), olmazsa CDSE'den 90 m
  let demKaynak = 'Copernicus DEM GLO-30 (AWS açık kopya)'
  try {
    const { veri } = await dem30(sahneBbox, demBoyut)
    await writeFile(join(gecici, 'dem.png'), demPng(veri, demBoyut.width, demBoyut.height))
  } catch {
    demKaynak = 'Copernicus DEM GLO-90'
    await writeFile(join(gecici, 'dem.png'), await demGoruntu(sb, demBoyut))
  }

  const sahne = {
    anahtar,
    uretildi: new Date().toISOString(),
    temel: `/api/dosya/${anahtar}/`,
    tarla: { ad: 'Seçtiğin tarla', sinir, merkez: [+((t[0] + t[2]) / 2).toFixed(5), +((t[1] + t[3]) / 2).toFixed(5)] },
    sahne: { bbox: sahneBbox, genislikM, yukseklikM },
    dem: { dosya: 'dem.png', genislik: demBoyut.width, yukseklik: demBoyut.height, kodlama: '(R*65536+G*256+B)/10-1000 metre' },
    tarihler: iyi.map((s) => ({ ...s, rgb: `rgb-${s.tarih}.png`, ndvi: `ndvi-${s.tarih}.png` })),
    seri, // tüm açık günlerin NDVI değerleri (grafik için)
    kaynak: kaynakNotu(to.getUTCFullYear()),
    demKaynak,
  }
  await writeFile(join(gecici, 'sahne.json'), JSON.stringify(sahne))

  // Hazır klasörü tek hamlede yerine koy (yarım sonuç hiç görünmesin)
  const hedef = join(ONBELLEK, anahtar)
  await rm(hedef, { recursive: true, force: true })
  await rename(gecici, hedef)
  console.log(`[tarla] ${anahtar}: ${seri.length} açık gün, ${iyi.length} görüntü, ${((Date.now() - t0) / 1000).toFixed(1)} sn`)
  return sahne
}

const isleniyor = new Map() // anahtar -> Promise (aynı tarla aynı anda iki kez işlenmesin)
const ipSayac = new Map() // ip -> [zamanlar]

async function tarlaGetir(noktalar, ip) {
  const anahtar = createHash('sha1').update(JSON.stringify(noktalar)).digest('hex').slice(0, 12)
  const dosya = join(ONBELLEK, anahtar, 'sahne.json')
  try {
    const s = await stat(dosya)
    if (Date.now() - s.mtimeMs < ONBELLEK_SURE) return JSON.parse(await readFile(dosya, 'utf8'))
  } catch {}

  if (isleniyor.has(anahtar)) return isleniyor.get(anahtar)

  const simdi = Date.now()
  const liste = (ipSayac.get(ip) || []).filter((z) => simdi - z < 3600e3)
  if (liste.length >= SAATLIK_SINIR) {
    const e = new Error('Çok fazla yeni tarla istendi. Biraz sonra tekrar dene.')
    e.kod = 429
    throw e
  }
  liste.push(simdi)
  ipSayac.set(ip, liste)

  const is = sirayla(() => sahneUret(anahtar, noktalar)).finally(() => isleniyor.delete(anahtar))
  isleniyor.set(anahtar, is)
  return is
}

// ---------- Dosya sunma ----------

async function dosyaGonder(res, yol, onbellekle) {
  try {
    const s = await stat(yol)
    if (!s.isFile()) return false
    res.writeHead(200, {
      'Content-Type': TURLER[extname(yol).toLowerCase()] || 'application/octet-stream',
      'Content-Length': s.size,
      'Cache-Control': onbellekle ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    createReadStream(yol).pipe(res)
    return true
  } catch {
    return false
  }
}

// ---------- Sunucu ----------

const sunucu = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://yerel')
  const yol = decodeURIComponent(url.pathname)
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress

  try {
    if (yol === '/api/saglik') return json(res, 200, { durum: 'ok' })

    if (yol === '/api/tarla') {
      if (req.method !== 'GET') return json(res, 405, { hata: 'Sadece GET.' })
      let noktalar
      try {
        noktalar = sinirCoz(url.searchParams.get('sinir'))
      } catch (e) {
        return json(res, 400, { hata: e.message })
      }
      const sahne = await tarlaGetir(noktalar, ip)
      return json(res, 200, sahne)
    }

    const m = yol.match(/^\/api\/dosya\/([a-f0-9]{12})\/([a-z0-9-]+\.png)$/)
    if (m) {
      if (await dosyaGonder(res, join(ONBELLEK, m[1], m[2]), true)) return
      return json(res, 404, { hata: 'Dosya yok.' })
    }

    if (yol.startsWith('/api/')) return json(res, 404, { hata: 'Böyle bir uç yok.' })

    // Site dosyaları. Klasör dışına çıkılmasın.
    const hedef = normalize(join(SITE, yol))
    if (!hedef.startsWith(SITE.endsWith(sep) ? SITE : SITE + sep)) return json(res, 403, { hata: 'Yasak.' })
    const varliklar = yol.startsWith('/assets/')
    if (yol !== '/' && (await dosyaGonder(res, hedef, varliklar))) return
    if (await dosyaGonder(res, join(SITE, 'index.html'), false)) return
    json(res, 404, { hata: 'Site derlenmemiş. Önce tarla-site içinde npm run build çalıştır.' })
  } catch (e) {
    console.error(`[hata] ${yol}: ${e.message}`)
    if (!res.headersSent) json(res, e.kod || 500, { hata: e.kod ? e.message : 'Uydu verisi alınamadı. Biraz sonra tekrar dene.' })
  }
})

await mkdir(ONBELLEK, { recursive: true })
sunucu.listen(PORT, () => console.log(`Tarla Ajanı sunucusu: http://localhost:${PORT}`))
