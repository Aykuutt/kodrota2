// 30 m yükseklik: Copernicus DEM GLO-30, AWS'deki açık kopyadan (hesap gerekmez).
// Kaynak: s3://copernicus-dem-30m (Registry of Open Data on AWS).
// COG dosyasından sadece sahnenin kapladığı küçük pencere indirilir (HTTP range).
//
// Çalıştır: node dem30.mjs
// Çıktı: ../tarla-site/public/uydu/dem.png ve sahne.json içindeki dem bilgisi güncellenir.

import { fromUrl } from 'geotiff'
import { deflateSync } from 'node:zlib'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const KOVA = 'https://copernicus-dem-30m.s3.amazonaws.com'

// Bir enlem/boylamı içeren 1°x1° karonun adresi
function karoUrl(lon, lat) {
  const ns = lat >= 0 ? 'N' : 'S'
  const ew = lon >= 0 ? 'E' : 'W'
  const la = String(Math.abs(Math.floor(lat))).padStart(2, '0')
  const lo = String(Math.abs(Math.floor(lon))).padStart(3, '0')
  const ad = `Copernicus_DSM_COG_10_${ns}${la}_00_${ew}${lo}_00_DEM`
  return `${KOVA}/${ad}/${ad}.tif`
}

// bbox: [batı, güney, doğu, kuzey] derece. Dönüş: metre cinsinden Float32Array (satır satır, kuzeyden).
export async function dem30(bbox, { width, height }) {
  const [b0, b1, b2, b3] = bbox
  if (Math.floor(b0) !== Math.floor(b2) || Math.floor(b1) !== Math.floor(b3)) {
    throw new Error('Sahne iki DEM karosuna taşıyor; bu durum henüz desteklenmiyor.')
  }
  const tiff = await fromUrl(karoUrl(b0, b1))
  const img = await tiff.getImage()
  const [ox, oy] = img.getOrigin()
  const [rx, ry] = img.getResolution() // ry negatif

  // Piksel merkezli koordinat
  const px = (lon) => (lon - ox) / rx - 0.5
  const py = (lat) => (lat - oy) / ry - 0.5
  const x0 = Math.max(0, Math.floor(px(b0)) - 1)
  const y0 = Math.max(0, Math.floor(py(b3)) - 1)
  const x1 = Math.min(img.getWidth(), Math.ceil(px(b2)) + 2)
  const y1 = Math.min(img.getHeight(), Math.ceil(py(b1)) + 2)
  const [ham] = await img.readRasters({ window: [x0, y0, x1, y1], samples: [0] })
  const ww = x1 - x0, wh = y1 - y0

  // Çift doğrusal örnekleme ile istenen boyuta
  const al = (x, y) => ham[Math.min(wh - 1, Math.max(0, y)) * ww + Math.min(ww - 1, Math.max(0, x))]
  const out = new Float32Array(width * height)
  for (let j = 0; j < height; j++) {
    const lat = b3 - ((j + 0.5) / height) * (b3 - b1)
    const fy = py(lat) - y0
    const yi = Math.floor(fy), v = fy - yi
    for (let i = 0; i < width; i++) {
      const lon = b0 + ((i + 0.5) / width) * (b2 - b0)
      const fx = px(lon) - x0
      const xi = Math.floor(fx), u = fx - xi
      out[j * width + i] =
        (al(xi, yi) * (1 - u) + al(xi + 1, yi) * u) * (1 - v) + (al(xi, yi + 1) * (1 - u) + al(xi + 1, yi + 1) * u) * v
    }
  }
  return { veri: out, kaynakPiksel: { genislik: ww, yukseklik: wh } }
}

// Yüksekliği sitenin beklediği PNG kodlamasına çevirir: (R*65536+G*256+B)/10-1000 metre
export function demPng(veri, width, height) {
  const satir = width * 3 + 1
  const ham = Buffer.alloc(satir * height)
  for (let j = 0; j < height; j++) {
    ham[j * satir] = 0 // filtre yok
    for (let i = 0; i < width; i++) {
      const v = Math.max(0, Math.round((veri[j * width + i] + 1000) * 10))
      const k = j * satir + 1 + i * 3
      ham[k] = (v >> 16) & 255
      ham[k + 1] = (v >> 8) & 255
      ham[k + 2] = v & 255
    }
  }
  const parca = (tur, data) => {
    const uz = Buffer.alloc(4)
    uz.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(tur, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(td))
    return Buffer.concat([uz, td, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit derinliği
  ihdr[9] = 2 // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    parca('IHDR', ihdr),
    parca('IDAT', deflateSync(ham)),
    parca('IEND', Buffer.alloc(0)),
  ])
}

const CRC_TABLO = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLO[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// Doğrudan çalıştırılınca: sitedeki dem.png'yi 30 m veriyle yenile
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const SAHNE = new URL('../tarla-site/public/uydu/sahne.json', import.meta.url)
  const sahne = JSON.parse(await readFile(SAHNE, 'utf8'))
  const { genislik, yukseklik } = sahne.dem
  const { veri, kaynakPiksel } = await dem30(sahne.sahne.bbox, { width: genislik, height: yukseklik })
  let min = Infinity, max = -Infinity
  for (const h of veri) { min = Math.min(min, h); max = Math.max(max, h) }
  await writeFile(new URL(sahne.dem.dosya, SAHNE), demPng(veri, genislik, yukseklik))
  sahne.demKaynak = 'Copernicus DEM GLO-30 (AWS açık kopya)'
  await writeFile(SAHNE, JSON.stringify(sahne, null, 2))
  console.log(`✓ dem.png ${genislik}x${yukseklik}, kaynak pencere ${kaynakPiksel.genislik}x${kaynakPiksel.yukseklik} piksel`)
  console.log(`  yükseklik ${min.toFixed(1)} – ${max.toFixed(1)} m`)
}
