// Türkiye'deki tarla sınırları: Fields of The World küresel haritası (2024, Sentinel-2'den yapay zekâ ile çıkarılmış).
// Lisans: CC BY 4.0, kaynak gösterilmeli. Tapu/kadastro sınırı DEĞİLDİR, yaklaşıktır.
// Veri indirilmez: PMTiles dosyasından sadece ekranda görünen karolar okunur.
// 2025 sürümü de var ama Türkiye'de komşu tarlaları birleştiriyor (Çumra'da 1181 tarla yerine 37).

import { PMTiles } from 'pmtiles'
import { VectorTile, classifyRings } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import polygonClipping from 'polygon-clipping'

export const TARLA_KAYNAK = 'Tarla sınırları: <a href="https://fieldsofthe.world" target="_blank" rel="noreferrer">Fields of The World</a> (CC BY 4.0)'

const harita = new PMTiles('https://data.source.coop/ftw/global-data/predictions/vectors/alpha/2024_with_confidence.pmtiles')
const Z = 14 // verinin en ayrıntılı seviyesi
const E = 4096 // karo kenarı (piksel)
const N = 2 ** Z
const EN_FAZLA_KOSE = 60 // uydu servisi en fazla bu kadar köşe kabul ediyor
const DUZLE_M = 8 // 10 m'lik uydu piksellerinden gelen merdiven basamaklarını düzleştirir
const EN_BUYUK_M = 2000 // uydu servisinin kabul ettiği en büyük kenar

// Enlem/boylam <-> Z seviyesinde dünya pikseli
const pikselOf = (lat, lon) => {
  const r = (lat * Math.PI) / 180
  return [((lon + 180) / 360) * N * E, ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * N * E]
}
const konumOf = ([x, y]) => [(x / (N * E)) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (N * E)))) * 180) / Math.PI]

// ---- Karolar ----
const karolar = new Map() // "x/y" -> Promise<[tarla]>; tarla: çokgen listesi (dünya pikseli)
const EN_FAZLA_KARO = 80

function karo(x, y) {
  const k = `${x}/${y}`
  if (karolar.has(k)) return karolar.get(k)
  const is = harita.getZxy(Z, x, y).then((t) => {
    if (!t) return []
    const katman = Object.values(new VectorTile(new PbfReader(new Uint8Array(t.data))).layers)[0]
    if (!katman) return []
    return Array.from({ length: katman.length }, (_, i) =>
      classifyRings(katman.feature(i).loadGeometry()).map((cokgen) =>
        cokgen.map((halka) => halka.map((p) => [x * E + (p.x * E) / katman.extent, y * E + (p.y * E) / katman.extent]))))
  })
  is.catch(() => karolar.delete(k)) // hata önbellekte kalmasın
  karolar.set(k, is)
  if (karolar.size > EN_FAZLA_KARO) karolar.delete(karolar.keys().next().value)
  return is
}

// Görünen alandaki karoların adları
export function karoListesi({ kuzey, guney, dogu, bati }) {
  const [x0, y0] = pikselOf(kuzey, bati).map((v) => Math.floor(v / E))
  const [x1, y1] = pikselOf(guney, dogu).map((v) => Math.floor(v / E))
  const l = []
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) l.push([x, y])
  return l
}

// Karodaki sınır çizgileri: [[lat,lon],...] parçaları. Karo kenarındaki yapay kesikler çizilmez.
export async function karoCizgileri(x, y) {
  const kenarda = (a, b) => [0, 1].some((k) => a[k] === b[k] && a[k] % E === 0)
  const parcalar = []
  for (const tarla of await karo(x, y)) for (const cokgen of tarla) for (const halka of cokgen) {
    let parca = [halka[0]]
    const bitir = () => { if (parca.length > 1) parcalar.push(duzle(parca.map(konumOf)).map(([lon, lat]) => [lat, lon])) }
    for (let i = 1; i < halka.length; i++) {
      if (kenarda(halka[i - 1], halka[i])) { bitir(); parca = [halka[i]] } else parca.push(halka[i])
    }
    bitir()
  }
  return parcalar
}

// ---- Dokunulan tarla ----
function halkada([x, y], h) {
  let ic = false
  for (let i = 0, j = h.length - 1; i < h.length; j = i++) {
    if (h[i][1] > y !== h[j][1] > y && x < ((h[j][0] - h[i][0]) * (y - h[i][1])) / (h[j][1] - h[i][1]) + h[i][0]) ic = !ic
  }
  return ic
}
const icinde = (p, tarla) => tarla.some(([dis, ...delik]) => halkada(p, dis) && !delik.some((d) => halkada(p, d)))

async function noktadaki(p) {
  const tarlalar = await karo(Math.floor(p[0] / E), Math.floor(p[1] / E))
  return tarlalar.find((t) => icinde(p, t))
}

// Tarla karo kenarında kesildiyse komşu karodaki devamının üzerinde bir nokta bulur
function devamNoktalari(tarla, [kx, ky]) {
  const out = []
  for (const [eksen, yon] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    const kenar = ((eksen ? ky : kx) + yon) * E
    const icTaraf = kenar + (yon ? -1 : 1)
    const disTaraf = kenar + (yon ? 1 : -1)
    for (const cokgen of tarla) {
      const kes = []
      for (const h of cokgen) for (let i = 0, j = h.length - 1; i < h.length; j = i++) {
        const [a, b] = [h[j], h[i]]
        if (a[eksen] > icTaraf !== b[eksen] > icTaraf) kes.push(a[1 - eksen] + ((icTaraf - a[eksen]) / (b[eksen] - a[eksen])) * (b[1 - eksen] - a[1 - eksen]))
      }
      kes.sort((a, b) => a - b)
      for (let i = 0; i + 1 < kes.length; i += 2) {
        const orta = (kes[i] + kes[i + 1]) / 2
        out.push(eksen ? [orta, disTaraf] : [disTaraf, orta])
      }
    }
  }
  return out
}

// Dokunulan noktadaki tarla -> seçim nesnesi; tarla yoksa null
export async function tarlaBul(lat, lon) {
  const p = pikselOf(lat, lon)
  let ilk = await noktadaki(p)
  let nokta = p
  if (!ilk) {
    // Sınır çizgisine ya da tarlanın kıyısına dokunulduysa ~12 m çevresine bak
    const r = 12 / ((40075016 * Math.cos((lat * Math.PI) / 180)) / (N * E))
    for (let a = 0; a < 8 && !ilk; a++) {
      nokta = [p[0] + r * Math.cos((a * Math.PI) / 4), p[1] + r * Math.sin((a * Math.PI) / 4)]
      ilk = await noktadaki(nokta)
    }
  }
  if (!ilk) return null

  // Karo kenarlarında bölünmüş parçaları topla
  const parcalar = new Set([ilk])
  const sira = [[ilk, nokta]]
  while (sira.length && parcalar.size < 24) {
    const [t, n] = sira.shift()
    for (const d of devamNoktalari(t, n.map((v) => Math.floor(v / E)))) {
      const komsu = await noktadaki(d)
      if (komsu && !parcalar.has(komsu)) { parcalar.add(komsu); sira.push([komsu, d]) }
    }
  }
  const birlesik = parcalar.size > 1 ? polygonClipping.union(...parcalar) : ilk
  const cokgen = birlesik.find((c) => icinde(nokta, [c])) || birlesik[0]
  const halka = cokgen[0].map(konumOf)
  const [a, b] = [halka[0], halka[halka.length - 1]]
  if (a[0] === b[0] && a[1] === b[1]) halka.pop()
  return secimYap(halka)
}

function secimYap(ham) {
  const duz = sadelestir(ham, ham.length, DUZLE_M)
  const halka = duz.length >= 3 ? duz : ham
  const m = halka.map((n) => metre(n, halka[0][1]))
  const boy = (k) => Math.max(...m.map((p) => p[k])) - Math.min(...m.map((p) => p[k]))
  let uyari = ''
  if (boy(0) > EN_BUYUK_M || boy(1) > EN_BUYUK_M) uyari = 'Bu alan analiz için çok büyük (en fazla 2 x 2 km). "Sınırını çiz" ile kendi tarlanı çiz.'
  else if (boy(0) < 20 || boy(1) < 20) uyari = 'Bu tarla uydu analizi için çok küçük. "Sınırını çiz" ile kendin çizebilirsin.'
  return { tur: 'tarla', cizgi: halka, noktalar: sadelestir(halka), m2: alanM2(halka), uyari }
}

// ---- Geometri ----
const metre = ([lon, lat], enlem) => [lon * 111320 * Math.cos((enlem * Math.PI) / 180), lat * 110574]

function alanM2(halka) {
  const p = halka.map((n) => metre(n, halka[0][1]))
  return Math.abs(p.reduce((s, [x, y], i) => {
    const [x2, y2] = p[(i + 1) % p.length]
    return s + x * y2 - x2 * y
  }, 0)) / 2
}

function uzaklik(p, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const boy = dx * dx + dy * dy
  const t = boy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / boy)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

// Douglas-Peucker: şekli en fazla "tolerans" metre oynatarak köşe azaltır
function incelt(noktalar, m, tolerans) {
  if (noktalar.length < 3) return noktalar
  let en = 0
  let k = 0
  for (let i = 1; i < m.length - 1; i++) {
    const u = uzaklik(m[i], m[0], m[m.length - 1])
    if (u > en) { en = u; k = i }
  }
  if (en <= tolerans) return [noktalar[0], noktalar[noktalar.length - 1]]
  return [
    ...incelt(noktalar.slice(0, k + 1), m.slice(0, k + 1), tolerans).slice(0, -1),
    ...incelt(noktalar.slice(k), m.slice(k), tolerans),
  ]
}

const duzle = (cizgi) => incelt(cizgi, cizgi.map((n) => metre(n, cizgi[0][1])), DUZLE_M)

// En az "tolerans" metre düzleştirir; köşe sayısı hâlâ enFazla'yı aşıyorsa toleransı artırır
export function sadelestir(halka, enFazla = EN_FAZLA_KOSE, tolerans = 0) {
  if (halka.length <= enFazla && !tolerans) return halka
  // Kapalı şekli, ilk noktaya en uzak köşeden ikiye bölüp iki yarıyı ayrı ayrı incelt
  const m = halka.map((n) => metre(n, halka[0][1]))
  const uzak = m.reduce((e, p, i) => (Math.hypot(p[0] - m[0][0], p[1] - m[0][1]) > Math.hypot(m[e][0] - m[0][0], m[e][1] - m[0][1]) ? i : e), 0)
  const n2 = [...halka.slice(uzak), halka[0]]
  const m2 = [...m.slice(uzak), m[0]]
  let sonuc = halka
  for (let t = tolerans || 0.5, ilk = true; ilk || sonuc.length > enFazla; t *= 1.5, ilk = false) {
    sonuc = [
      ...incelt(halka.slice(0, uzak + 1), m.slice(0, uzak + 1), t).slice(0, -1),
      ...incelt(n2, m2, t).slice(0, -1),
    ]
  }
  return sonuc
}
