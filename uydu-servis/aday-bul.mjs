// Tarla seçmek için geniş bir bölgenin yaz görüntülerini indirir (geçici).
// Çalıştır: node aday-bul.mjs [batı,güney,doğu,kuzey]
// Çıktı: ../tarla-site/public/aday/ (rgb.png, ndvi.png, bilgi.json)
//   ndvi.png gri tonlu: piksel değeri = round(NDVI * 100 + 100), 0 = veri yok

import { mkdir, writeFile } from 'node:fs/promises'
import { shPost } from './cdse.mjs'
import { bboxBounds, olcu, GERCEK_RENK } from './uydu.mjs'

// Bölge: komut satırından "batı,güney,doğu,kuzey" verilebilir. Varsayılan: Çumra çevresi, Konya ovası.
// Örnek (Burdur ovası): node aday-bul.mjs 30.20,37.66,30.32,37.74
const BBOX = process.argv[2] ? process.argv[2].split(',').map(Number) : [32.66, 37.60, 32.72, 37.65]
if (BBOX.length !== 4 || BBOX.some(Number.isNaN)) throw new Error('Bölge "batı,güney,doğu,kuzey" biçiminde olmalı.')
const ZAMAN = { from: '2026-08-01T00:00:00Z', to: '2026-08-31T23:59:59Z' }
const CIKTI = new URL('../tarla-site/public/aday/', import.meta.url)

const NDVI_GRI = `//VERSION=3
function setup() { return { input: ["B04", "B08", "dataMask"], output: { bands: 1, sampleType: "UINT8" } }; }
function evaluatePixel(s) {
  if (s.dataMask == 0) return [0];
  var v = (s.B08 - s.B04) / (s.B08 + s.B04);
  return [Math.max(1, Math.min(200, Math.round(v * 100 + 100)))];
}`

const { genislikM, yukseklikM } = olcu(BBOX)
const boyut = { width: Math.round(genislikM / 10), height: Math.round(yukseklikM / 10) }

const istek = (evalscript) => shPost('/process', {
  input: {
    bounds: bboxBounds(BBOX),
    data: [{ type: 'sentinel-2-l2a', dataFilter: { timeRange: ZAMAN, mosaickingOrder: 'leastCC' } }],
  },
  output: { ...boyut, responses: [{ identifier: 'default', format: { type: 'image/png' } }] },
  evalscript,
}, 'image/png')

await mkdir(CIKTI, { recursive: true })
const [rgb, ndvi] = await Promise.all([istek(GERCEK_RENK), istek(NDVI_GRI)])
await writeFile(new URL('rgb.png', CIKTI), rgb)
await writeFile(new URL('ndvi.png', CIKTI), ndvi)
await writeFile(new URL('bilgi.json', CIKTI), JSON.stringify({ bbox: BBOX, ...boyut, zaman: ZAMAN }, null, 2))
console.log(`✓ ${boyut.width}x${boyut.height} px aday görüntüler kaydedildi.`)
