// Uydu verisi için ortak kod: tarla, evalscript'ler, istek fonksiyonları.
import { shPost } from './cdse.mjs'

// Örnek tarla: Burdur ovası, Burdur–Isparta yolunun batısı. ~120 x 80 m, parselin düzgün iç kısmı.
// Uydu verisinden seçildi (2026): Haziran NDVI ~0.32 (yeni ekim), Ağustos 0.85 (en yüksek),
// Kasım 0.29, Aralık 0.22 (hasat sonrası). Yaz ürünü (şeker pancarı / mısır benzeri) deseni.
// Ekibin gerçek tarla sınırı gelince burayı değiştir.
export const TARLA = {
  ad: 'Örnek tarla (Burdur ovası)',
  sinir: {
    type: 'Polygon',
    coordinates: [[[30.35023, 37.77823], [30.35159, 37.77823], [30.35159, 37.77895], [30.35023, 37.77895], [30.35023, 37.77823]]],
  },
}

const CRS84 = 'http://www.opengis.net/def/crs/OGC/1.3/CRS84'
export const geoBounds = (geometry) => ({ geometry, properties: { crs: CRS84 } })
export const bboxBounds = (bbox) => ({ bbox, properties: { crs: CRS84 } })

export function bboxOf(geometry) {
  const xs = geometry.coordinates[0].map((p) => p[0])
  const ys = geometry.coordinates[0].map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

// bbox'ın metre cinsinden genişlik ve yüksekliği
export function olcu(bbox) {
  const lat = ((bbox[1] + bbox[3]) / 2) * (Math.PI / 180)
  return {
    genislikM: (bbox[2] - bbox[0]) * 111320 * Math.cos(lat),
    yukseklikM: (bbox[3] - bbox[1]) * 110574,
  }
}

// Bugünden geriye N gün, UTC gece yarısından başlayarak
export function aralik(gun) {
  const to = new Date()
  const from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()) - gun * 864e5)
  return { from, to }
}

export const kaynakNotu = (yil) => `Contains modified Copernicus Sentinel data ${yil}`

// ---- Evalscript'ler ----
// SCL: 3 bulut gölgesi, 8-9 bulut, 10 ince sirrus, 11 kar/buz -> geçersiz
export const NDVI_STAT = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B08", "SCL", "dataMask"] }],
    output: [{ id: "ndvi", bands: 1, sampleType: "FLOAT32" }, { id: "dataMask", bands: 1 }]
  };
}
function evaluatePixel(s) {
  var ndvi = (s.B08 - s.B04) / (s.B08 + s.B04);
  var bad = s.SCL == 3 || s.SCL == 8 || s.SCL == 9 || s.SCL == 10 || s.SCL == 11;
  var ok = s.dataMask == 1 && !bad && isFinite(ndvi);
  return { ndvi: [ndvi], dataMask: [ok ? 1 : 0] };
}`

export const GERCEK_RENK = `//VERSION=3
function setup() { return { input: ["B02", "B03", "B04", "dataMask"], output: { bands: 4 } }; }
function evaluatePixel(s) { return [2.5 * s.B04, 2.5 * s.B03, 2.5 * s.B02, s.dataMask]; }`

// Kırmızı (sorunlu) -> sarı -> yeşil (sağlıklı)
export const NDVI_RENK = `//VERSION=3
function setup() { return { input: ["B04", "B08", "dataMask"], output: { bands: 4 } }; }
function evaluatePixel(s) {
  var v = (s.B08 - s.B04) / (s.B08 + s.B04);
  var c = colorBlend(v, [0.0, 0.2, 0.4, 0.6, 0.8],
    [[0.55, 0.0, 0.0], [0.9, 0.2, 0.1], [1.0, 0.85, 0.2], [0.5, 0.8, 0.2], [0.1, 0.5, 0.1]]);
  return [c[0], c[1], c[2], s.dataMask];
}`

// Yükseklik PNG'ye kodlanır: metre = (R*65536 + G*256 + B) / 10 - 1000
export const DEM_KOD = `//VERSION=3
function setup() { return { input: ["DEM"], output: { bands: 3, sampleType: "UINT8" } }; }
function evaluatePixel(s) {
  var v = Math.max(0, Math.round((s.DEM + 1000) * 10));
  return [Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256];
}`

// ---- İstekler ----
// Copernicus'ta bazen tek bir sahne bozuk olur ve o aralığın tamamı hata verir.
// Hata veren aralığı ikiye bölüp tekrar deniyoruz; sonunda sadece bozuk gün(ler) atlanır.
export async function ndviSerisi(bounds, from, to) {
  const seri = []
  const atlanan = []
  const dene = async (bas, son) => {
    try {
      seri.push(...(await ndviParca(bounds, bas, son)))
    } catch (e) {
      const sure = son - bas
      if (sure <= 864e5) { atlanan.push(bas.toISOString().slice(0, 10)); return }
      const orta = new Date(bas.getTime() + Math.ceil(sure / 864e5 / 2) * 864e5)
      await dene(bas, orta)
      await dene(orta, son)
    }
  }
  for (let bas = new Date(from); bas < to; ) {
    const son = new Date(Math.min(to.getTime(), bas.getTime() + 30 * 864e5))
    await dene(bas, son)
    bas = son
  }
  if (atlanan.length) console.warn(`  uyarı: ${atlanan.length} gün Copernicus hatası yüzünden atlandı (${atlanan.join(', ')})`)
  return seri.sort((a, b) => a.tarih.localeCompare(b.tarih))
}

async function ndviParca(bounds, from, to) {
  const res = await shPost('/statistics', {
    input: { bounds, data: [{ type: 'sentinel-2-l2a', dataFilter: { mosaickingOrder: 'leastCC' } }] },
    aggregation: {
      timeRange: { from: from.toISOString(), to: to.toISOString() },
      aggregationInterval: { of: 'P1D' },
      evalscript: NDVI_STAT,
      resx: 0.0001,
      resy: 0.0001,
    },
  })
  const seri = []
  for (const d of res.data || []) {
    const st = d.outputs?.ndvi?.bands?.B0?.stats
    if (!st || !st.sampleCount) continue
    seri.push({
      tarih: d.interval.from.slice(0, 10),
      ortalama: Number.isFinite(st.mean) ? +st.mean.toFixed(3) : null,
      min: Number.isFinite(st.min) ? +st.min.toFixed(3) : null,
      max: Number.isFinite(st.max) ? +st.max.toFixed(3) : null,
      acikOran: +((st.sampleCount - st.noDataCount) / st.sampleCount).toFixed(2),
    })
  }
  return seri
}

export function goruntu(bounds, evalscript, tarih, { width, height }) {
  return shPost(
    '/process',
    {
      input: {
        bounds,
        data: [{
          type: 'sentinel-2-l2a',
          dataFilter: { timeRange: { from: `${tarih}T00:00:00Z`, to: `${tarih}T23:59:59Z` }, mosaickingOrder: 'leastCC' },
        }],
      },
      output: { width, height, responses: [{ identifier: 'default', format: { type: 'image/png' } }] },
      evalscript,
    },
    'image/png'
  )
}

export function demGoruntu(bounds, { width, height }, demInstance = 'COPERNICUS_90') {
  return shPost(
    '/process',
    {
      input: {
        bounds,
        // COPERNICUS_30 için hesapta CCM erişimi gerekir (onay geldi, denemede).
        data: [{ type: 'dem', dataFilter: { demInstance }, processing: { upsampling: 'BILINEAR' } }],
      },
      output: { width, height, responses: [{ identifier: 'default', format: { type: 'image/png' } }] },
      evalscript: DEM_KOD,
    },
    'image/png'
  )
}
