// Tarla Ajanı sunucusu: siteyi (tarla-site/dist) ve canlı uydu API'sini aynı yerden sunar.
// Çalıştır: node sunucu.mjs   (PORT ortam değişkeniyle port değişir, varsayılan 8787)
// Vercel'de bu dosya kullanılmaz; orada api/tarla.mjs çalışır. İkisi de tarla.mjs'i kullanır.
//
// GET /api/tarla?sinir=lon,lat;lon,lat;...  -> seçilen tarlanın uydu sahnesi (sahne.json biçiminde)
// GET /api/dosya/<anahtar>/<dosya>.png      -> o sahnenin görüntüleri
// GET /api/saglik                           -> sunucu ayakta mı
//
// CDSE şifresi sadece sunucuda durur (.env ya da ortam değişkeni), tarayıcıya hiç gitmez.
// Aynı tarla tekrar sorulursa sonuç önbellekten gelir; Copernicus kotası boşa harcanmaz.

import http from 'node:http'
import { mkdir, readFile, writeFile, stat, rename, rm } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sinirCoz, sahneUret, anahtarOf } from './tarla.mjs'

const PORT = +process.env.PORT || 8787
const SITE = fileURLToPath(new URL('../tarla-site/dist/', import.meta.url))
const ONBELLEK = fileURLToPath(new URL('./onbellek/', import.meta.url))

const ONBELLEK_SURE = 12 * 3600e3 // bu süreden eski sonuçlar yeniden çekilir
const AYNI_ANDA = 2 // aynı anda en fazla kaç tarla işlensin
const SAATLIK_SINIR = 15 // bir IP saatte en fazla kaç yeni tarla isteyebilir

const TURLER = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
}

function json(res, kod, veri) {
  res.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(veri))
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

// Üretip diske yazar; yarım sonuç hiç görünmesin diye önce geçici klasöre yazıp sonra yerine koyar.
async function uretVeKaydet(anahtar, noktalar) {
  const t0 = Date.now()
  const { sahne, dosyalar } = await sahneUret(noktalar)
  const gecici = join(ONBELLEK, `${anahtar}.gecici-${process.pid}-${Date.now()}`)
  await mkdir(gecici, { recursive: true })
  for (const [ad, veri] of Object.entries(dosyalar)) await writeFile(join(gecici, ad), veri)
  const kayit = { ...sahne, temel: `/api/dosya/${anahtar}/` }
  await writeFile(join(gecici, 'sahne.json'), JSON.stringify(kayit))
  const hedef = join(ONBELLEK, anahtar)
  await rm(hedef, { recursive: true, force: true })
  await rename(gecici, hedef)
  console.log(`[tarla] ${anahtar}: ${sahne.seri.length} açık gün, ${sahne.tarihler.length} görüntü, ${((Date.now() - t0) / 1000).toFixed(1)} sn`)
  return kayit
}

const isleniyor = new Map() // anahtar -> Promise (aynı tarla aynı anda iki kez işlenmesin)
const ipSayac = new Map() // ip -> [zamanlar]

async function tarlaGetir(noktalar, ip) {
  const anahtar = anahtarOf(noktalar)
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

  const is = sirayla(() => uretVeKaydet(anahtar, noktalar)).finally(() => isleniyor.delete(anahtar))
  isleniyor.set(anahtar, is)
  return is
}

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
      return json(res, 200, await tarlaGetir(noktalar, ip))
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
    if (yol !== '/' && (await dosyaGonder(res, hedef, yol.startsWith('/assets/')))) return
    if (await dosyaGonder(res, join(SITE, 'index.html'), false)) return
    json(res, 404, { hata: 'Site derlenmemiş. Önce tarla-site içinde npm run build çalıştır.' })
  } catch (e) {
    console.error(`[hata] ${yol}: ${e.message}`)
    if (!res.headersSent) json(res, e.kod || 500, { hata: e.kod ? e.message : 'Uydu verisi alınamadı. Biraz sonra tekrar dene.' })
  }
})

await mkdir(ONBELLEK, { recursive: true })
sunucu.listen(PORT, () => console.log(`Tarla Ajanı sunucusu: http://localhost:${PORT}`))
