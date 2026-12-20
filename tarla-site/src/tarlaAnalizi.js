// Tarlaya özel analiz: uydu sahnesinin içindeki yükseklik ve NDVI görüntülerinden hesaplanır.
// - Çukur tespiti: tarlanın ortalama yüksekliği çevresinden belirgin düşükse soğuk hava orada birikir.
// - Tarla içi fark: son açık gündeki NDVI'ye göre tarlanın en zayıf yarısı (kuzey/güney/doğu/batı).
// - Eğilim: NDVI'nin son haftalardaki değişimi.

async function pikseller(url) {
  const blob = await (await fetch(url)).blob()
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const c = document.createElement('canvas')
  c.width = bmp.width
  c.height = bmp.height
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(bmp, 0, 0)
  return g.getImageData(0, 0, bmp.width, bmp.height)
}

// Sunucudaki NDVI_RENK paletinin tersi: renkten yaklaşık NDVI değeri (paletteki en yakın noktaya göre)
const PALET = [
  [0.0, [0.55, 0.0, 0.0]], [0.2, [0.9, 0.2, 0.1]], [0.4, [1.0, 0.85, 0.2]], [0.6, [0.5, 0.8, 0.2]], [0.8, [0.1, 0.5, 0.1]],
].map(([v, c]) => [v, c.map((x) => x * 255)])

function ndviCoz(r, g, b) {
  let enIyi = Infinity, deger = 0
  for (let k = 0; k < PALET.length - 1; k++) {
    const [v0, a] = PALET[k], [v1, c] = PALET[k + 1]
    const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const uz = d[0] ** 2 + d[1] ** 2 + d[2] ** 2
    let t = ((r - a[0]) * d[0] + (g - a[1]) * d[1] + (b - a[2]) * d[2]) / uz
    t = Math.max(0, Math.min(1, t))
    const mesafe = (r - a[0] - t * d[0]) ** 2 + (g - a[1] - t * d[1]) ** 2 + (b - a[2] - t * d[2]) ** 2
    if (mesafe < enIyi) { enIyi = mesafe; deger = v0 + t * (v1 - v0) }
  }
  return deger
}

function icinde(x, y, halka) {
  let ic = false
  for (let i = 0, j = halka.length - 1; i < halka.length; j = i++) {
    const [xi, yi] = halka[i], [xj, yj] = halka[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ic = !ic
  }
  return ic
}

// Görüntünün her pikselini (lon, lat) ile gezer
function gez(img, bbox, fn) {
  const [w, s, e, n] = bbox
  for (let j = 0; j < img.height; j++) {
    const lat = n - ((j + 0.5) / img.height) * (n - s)
    for (let i = 0; i < img.width; i++) {
      const lon = w + ((i + 0.5) / img.width) * (e - w)
      fn((j * img.width + i) * 4, lon, lat)
    }
  }
}

const ort = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null)

export async function tarlaAnalizi(veri, temel) {
  const halka = veri.tarla.sinir.coordinates[0]
  const bbox = veri.sahne.bbox
  const sonuc = {}

  // Yükseklik
  try {
    const dem = await pikseller(`${temel}${veri.dem.dosya}`)
    const ic = [], dis = []
    gez(dem, bbox, (k, lon, lat) => {
      const h = (dem.data[k] * 65536 + dem.data[k + 1] * 256 + dem.data[k + 2]) / 10 - 1000
      ;(icinde(lon, lat, halka) ? ic : dis).push(h)
    })
    const tarlaH = ort(ic) ?? ort(dis)
    const cevreH = ort(dis)
    const fark = tarlaH - cevreH
    sonuc.arazi = {
      rakim: Math.round(tarlaH),
      fark: Math.round(fark * 10) / 10,
      cukur: fark <= -4,
      yuksekte: fark >= 4,
    }
  } catch {}

  // NDVI: son açık gün, tarlanın dört yarısı
  const son = veri.tarihler.at(-1)
  if (son) {
    try {
      const img = await pikseller(`${temel}${son.ndvi}`)
      const [cx, cy] = veri.tarla.merkez
      const yarilar = { kuzey: [], guney: [], dogu: [], bati: [] }
      const hepsi = []
      gez(img, bbox, (k, lon, lat) => {
        if (img.data[k + 3] < 128 || !icinde(lon, lat, halka)) return
        const v = ndviCoz(img.data[k], img.data[k + 1], img.data[k + 2])
        hepsi.push(v)
        yarilar[lat >= cy ? 'kuzey' : 'guney'].push(v)
        yarilar[lon >= cx ? 'dogu' : 'bati'].push(v)
      })
      const tarlaOrt = ort(hepsi)
      let zayif = null
      if (tarlaOrt != null && hepsi.length >= 8) {
        for (const [ad, liste] of Object.entries(yarilar)) {
          if (liste.length < 4) continue
          const o = ort(liste)
          const oran = (tarlaOrt - o) / tarlaOrt
          if (!zayif || oran > zayif.oran) zayif = { ad, deger: o, oran }
        }
      }
      sonuc.ndvi = {
        tarih: son.tarih,
        ort: tarlaOrt,
        piksel: hepsi.length,
        // Bitki örtüsü azken (kış, hasat sonrası) bölge farkı anlamlı değil
        zayif: zayif && tarlaOrt >= 0.3 && zayif.oran >= 0.12 ? zayif : null,
      }
    } catch {}
  }

  // Eğilim: son değer ile 3–5 hafta önceki değer
  const seri = veri.seri?.length ? veri.seri : veri.tarihler
  if (seri.length >= 2) {
    const sonS = seri.at(-1)
    const hedef = Date.parse(sonS.tarih) - 28 * 864e5
    const once = [...seri].reverse().find((s) => Date.parse(s.tarih) <= hedef) || seri[0]
    sonuc.egilim = {
      once: once.ortalama, simdi: sonS.ortalama,
      gun: Math.round((Date.parse(sonS.tarih) - Date.parse(once.tarih)) / 864e5),
      degisim: sonS.ortalama - once.ortalama,
    }
  }
  return sonuc
}

export const YON_ADI = { kuzey: 'kuzey', guney: 'güney', dogu: 'doğu', bati: 'batı' }
