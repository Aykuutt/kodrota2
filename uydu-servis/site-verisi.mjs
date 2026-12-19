// 3D site için uydu verisi üretir.
// Çalıştır: node site-verisi.mjs
// Çıktı: ../tarla-site/public/uydu/ (sahne.json, rgb-*.png, ndvi-*.png, dem.png)
//
// Sahne = tarla + çevresi (~500 m pay). Görüntüler 10 m/piksel (Sentinel-2'nin gerçek çözünürlüğü).

import { mkdir, writeFile, readdir, rm } from 'node:fs/promises'
import {
  TARLA, geoBounds, bboxBounds, bboxOf, olcu, aralik, kaynakNotu,
  ndviSerisi, goruntu, demGoruntu, GERCEK_RENK, NDVI_RENK,
} from './uydu.mjs'
import { dem30, demPng } from './dem30.mjs'

const GUN = 180
const MIN_ACIK = 0.8
const PAY = [0.006, 0.005] // boylam, enlem payı (derece)
const CIKTI = new URL('../tarla-site/public/uydu/', import.meta.url)

const t = bboxOf(TARLA.sinir)
const sahneBbox = [t[0] - PAY[0], t[1] - PAY[1], t[2] + PAY[0], t[3] + PAY[1]]
const { genislikM, yukseklikM } = olcu(sahneBbox)
const imgBoyut = { width: Math.round(genislikM / 10), height: Math.round(yukseklikM / 10) }
const demBoyut = { width: 96, height: Math.round((96 * yukseklikM) / genislikM) }

// Aynı anda en fazla n istek
async function havuz(items, n, fn) {
  const out = new Array(items.length)
  let k = 0
  await Promise.all(Array.from({ length: n }, async () => {
    while (k < items.length) {
      const j = k++
      out[j] = await fn(items[j], j)
    }
  }))
  return out
}

const { from, to } = aralik(GUN)
console.log(`Sahne: ${Math.round(genislikM)} x ${Math.round(yukseklikM)} m, görüntü ${imgBoyut.width}x${imgBoyut.height} px`)

const seri = (await ndviSerisi(geoBounds(TARLA.sinir), from, to)).filter((s) => s.acikOran >= MIN_ACIK && s.ortalama !== null)
console.log(`✓ Tarla üzerinde ${seri.length} açık gün.`)

await mkdir(CIKTI, { recursive: true })
for (const f of await readdir(CIKTI)) if (f.endsWith('.png') || f.endsWith('.json')) await rm(new URL(f, CIKTI))

const sb = bboxBounds(sahneBbox)
let bitti = 0
const bozuk = new Set()
await havuz(seri, 4, async (s) => {
  try {
    const [rgb, ndvi] = await Promise.all([
      goruntu(sb, GERCEK_RENK, s.tarih, imgBoyut),
      goruntu(sb, NDVI_RENK, s.tarih, imgBoyut),
    ])
    await writeFile(new URL(`rgb-${s.tarih}.png`, CIKTI), rgb)
    await writeFile(new URL(`ndvi-${s.tarih}.png`, CIKTI), ndvi)
  } catch {
    bozuk.add(s.tarih) // Copernicus tarafında bozuk sahne: bu tarihi atla
  }
  process.stdout.write(`\r  görüntüler: ${++bitti}/${seri.length}`)
})
console.log(bozuk.size ? `\n  ${bozuk.size} tarih alınamadı, atlandı.` : '')
const iyi = seri.filter((s) => !bozuk.has(s.tarih))

// Yükseklik: önce 30 m (AWS açık kopya), olmazsa CDSE'den 90 m
let demKaynak = 'Copernicus DEM GLO-30 (AWS açık kopya)'
try {
  const { veri } = await dem30(sahneBbox, demBoyut)
  await writeFile(new URL('dem.png', CIKTI), demPng(veri, demBoyut.width, demBoyut.height))
} catch (e) {
  console.log(`  GLO-30 alınamadı (${e.message}), GLO-90 kullanılıyor.`)
  demKaynak = 'Copernicus DEM GLO-90'
  await writeFile(new URL('dem.png', CIKTI), await demGoruntu(sb, demBoyut))
}
console.log(`✓ dem.png (${demKaynak})`)

const sahne = {
  tarla: TARLA,
  sahne: { bbox: sahneBbox, genislikM, yukseklikM },
  dem: { dosya: 'dem.png', genislik: demBoyut.width, yukseklik: demBoyut.height, kodlama: '(R*65536+G*256+B)/10-1000 metre' },
  tarihler: iyi.map((s) => ({ ...s, rgb: `rgb-${s.tarih}.png`, ndvi: `ndvi-${s.tarih}.png` })),
  kaynak: kaynakNotu(to.getUTCFullYear()),
  demKaynak,
}
await writeFile(new URL('sahne.json', CIKTI), JSON.stringify(sahne, null, 2))
console.log(`✓ sahne.json (${iyi.length} tarih) → tarla-site/public/uydu/`)
