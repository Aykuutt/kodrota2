// Yerel düzeltme denemesi: ham tahmini bir istasyonun geçmiş hatasıyla düzeltmek don tahminini iyileştiriyor mu?
//   node dogruluk/yerel-duzeltme.mjs   -> yerel-duzeltme.csv'yi ve bütün tabloları (yerel-duzeltme-tablolar.md) yazar
// Kurallar sonuca bakılmadan sabitlendi, ayar seçimi yok. Canlı sistemde kullanılmaz. Sonuç: docs/yerel-duzeltme.md
import { writeFileSync } from 'node:fs'
import { donHesapla } from '../tarla-site/src/risk.js'
import { ESIKLER, ISTASYONLAR, YILLAR, csvYaz, geceleriHazirla, uyariGider } from './geceler.mjs'

const geceler = (await geceleriHazirla()).filter((g) => g.sayildi)
const yilOf = (g) => +g.aksam.slice(0, 4), ayOf = (g) => +g.aksam.slice(5, 7)
const ort = (d) => d.reduce((t, x) => t + x, 0) / d.length

// ---- Yöntemler: eğitim gecelerinden, bir gecenin tahminine eklenecek dereceyi bulan kural çıkarır ----
function ortalamaSapma(egitim) {
  const s = ort(egitim.map((g) => g.olculen - g.tahmin_hava))
  return () => s
}
const girdiler = (g) => [1, g.tahmin_hava, +g.acik_ruzgarsiz, g.bulut, g.ruzgar, +(ayOf(g) === 4), +(ayOf(g) === 5)]
function regresyon(egitim) { // en küçük kareler: ölçülen = b0 + b1·ham + b2·açık/rüzgârsız + b3·bulut + b4·rüzgâr + ay
  const X = egitim.map(girdiler), n = X[0].length
  const A = X[0].map((_, i) => [...X[0].map((_, j) => X.reduce((t, x) => t + x[i] * x[j], 0)), X.reduce((t, x, k) => t + x[i] * egitim[k].olculen, 0)])
  for (let i = 0; i < n; i++) {
    let p = i
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k
    ;[A[i], A[p]] = [A[p], A[i]]
    if (Math.abs(A[i][i]) < 1e-9) throw new Error('Regresyon için eğitim verisi yetersiz')
    for (let k = 0; k < n; k++) if (k !== i) { const c = A[k][i] / A[i][i]; for (let j = i; j <= n; j++) A[k][j] -= c * A[i][j] }
  }
  const b = A.map((s, i) => s[n] / s[i])
  return (g) => girdiler(g).reduce((t, x, i) => t + b[i] * x, 0) - g.tahmin_hava
}
const YONTEMLER = [{ id: 'a', ad: 'a) ortalama sapma', ogren: ortalamaSapma }, { id: 'b', ad: 'b) regresyon', ogren: regresyon }]

// ---- Düzeltmenin öğrenildiği yer. Test yılı hiçbir zaman eğitime girmez ----
const rad = Math.PI / 180
const km = (a, b) => 12742 * Math.asin(Math.sqrt(Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2))
const istasyon = Object.fromEntries(ISTASYONLAR.map((i) => [i.ad, i]))
const enYakin = Object.fromEntries(ISTASYONLAR.map((i) => [i.ad, ISTASYONLAR.filter((d) => d !== i).sort((p, q) => km(i, p) - km(i, q))[0].ad]))
const KAYNAKLAR = [
  { id: 'ayni', ad: 'Aynı istasyon', olur: (hedef) => (g) => g.istasyon === hedef },
  { id: 'yakin', ad: 'En yakın başka istasyon', olur: (hedef) => (g) => g.istasyon === enYakin[hedef] },
  { id: 'diger4', ad: 'Diğer dört istasyon', olur: (hedef) => (g) => g.istasyon !== hedef },
]
const kurallar = new Map()
function kural(yontem, kaynakId, olur, yil) {
  const anahtar = [yontem.id, kaynakId, yil].join()
  if (!kurallar.has(anahtar)) kurallar.set(anahtar, yontem.ogren(geceler.filter((g) => yilOf(g) !== yil && olur(g))))
  return kurallar.get(anahtar)
}

// Düzeltilmiş tahmin: gecenin bütün saatleri aynı miktar kaydırılır, bitki seviyesi yine risk.js ile hesaplanır
function duzelt(g, derece) {
  const hava = { ...g.hava, saatler: g.hava.saatler.map((s) => ({ ...s, sicaklik: s.sicaklik + derece })) }
  const r = ESIKLER.map((e) => donHesapla(hava, e.profil, null))
  return { hava: g.tahmin_hava + derece, bitki: r[0].hesap.at(-1).deger, uyari: r.map(uyariGider) }
}

const TAHMINLER = [
  { id: 'tahmin_hava', ad: 'Ham tahmin', deger: (g) => g.tahmin_hava, uyari: (g, i) => g.tahmin_hava <= ESIKLER[i].esik },
  { id: 'tahmin_bitki', ad: 'Bugünkü sistem', deger: (g) => g.tahmin_bitki, uyari: (g, i) => g[ESIKLER[i].sutun] },
]
for (const k of KAYNAKLAR) for (const y of YONTEMLER) {
  const d = new Map(geceler.map((g) => [g, duzelt(g, kural(y, k.id + g.istasyon, k.olur(g.istasyon), yilOf(g))(g))]))
  const id = `${y.id}_${k.id}`, ad = `${k.ad}, ${y.ad}`
  TAHMINLER.push(
    { id, ad, deger: (g) => d.get(g).hava, uyari: (g, i) => d.get(g).hava <= ESIKLER[i].esik },
    { id: id + '_bitki', ad: ad + ' + bitki', deger: (g) => d.get(g).bitki, uyari: (g, i) => d.get(g).uyari[i] })
}
csvYaz(new URL('./yerel-duzeltme.csv', import.meta.url), ['istasyon', 'aksam', 'olculen', ...TAHMINLER.map((t) => t.id)],
  geceler.map((g) => ({ ...g, ...Object.fromEntries(TAHMINLER.map((t) => [t.id, t.deger(g)])) })))

// ---- Tablolar ----
const cikti = ['# Yerel düzeltme denemesi: bütün tablolar', '', '`node dogruluk/yerel-duzeltme.mjs` yazar, elle değiştirilmez. Açıklama: `docs/yerel-duzeltme.md`. Ortalama hata °C, gecenin en düşük sıcaklığı için.']
const tr = (v) => v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const tabloYaz = (baslik, ust, satirlar) => cikti.push('', `## ${baslik}`, '', ...[ust, ust.map(() => '---'), ...satirlar].map((s) => `| ${s.join(' | ')} |`))
const ortHata = (liste, deger) => tr(ort(liste.map((g) => Math.abs(deger(g) - g.olculen))))
function skor(liste, t, i) {
  const don = liste.filter((g) => g.olculen <= ESIKLER[i].esik), uyari = liste.filter((g) => t.uyari(g, i)).length
  const yakalanan = don.filter((g) => t.uyari(g, i)).length
  return { don: don.length, yakalanan, kacan: don.length - yakalanan, uyari, bos: uyari - yakalanan, yanlis: don.length + uyari - 2 * yakalanan }
}
const tablo = (baslik, liste) => tabloYaz(`${baslik} (${liste.length} gece)`,
  ['Tahmin', 'Ort. hata', ...ESIKLER.flatMap((e) => [`${e.ad}: yakalanan / don`, 'kaçan', 'boş / uyarı', 'kaçan + boş'])],
  TAHMINLER.map((t) => [t.ad, ortHata(liste, t.deger), ...ESIKLER.flatMap((_, i) => {
    const s = skor(liste, t, i)
    return [`${s.yakalanan} / ${s.don}`, s.kacan, `${s.bos} / ${s.uyari}`, s.yanlis]
  })]))
tablo('Bütün istasyonlar', geceler)
for (const i of ISTASYONLAR) tablo(i.ad, geceler.filter((g) => g.istasyon === i.ad))
tabloYaz('Test yılına göre kaçan + boş uyarı', ['Tahmin', ...ESIKLER.flatMap((e) => YILLAR.map((y) => `${e.ad}: ${y}`))],
  TAHMINLER.map((t) => [t.ad, ...ESIKLER.flatMap((_, i) => YILLAR.map((y) => skor(geceler.filter((g) => yilOf(g) === y), t, i).yanlis))]))
for (const y of YONTEMLER) {
  tabloYaz(`Bir istasyonun düzeltmesi başka istasyonda, ${y.ad}: ortalama hata`, ['Uygulanan yer', 'Düzeltmesiz', ...ISTASYONLAR.map((k) => `${k.ad} düzeltmesi`)],
    ISTASYONLAR.map((hedef) => {
      const liste = geceler.filter((g) => g.istasyon === hedef.ad)
      return [hedef.ad, ortHata(liste, (g) => g.tahmin_hava), ...ISTASYONLAR.map((k) =>
        `${ortHata(liste, (g) => g.tahmin_hava + kural(y, 'tek' + k.ad, (e) => e.istasyon === k.ad, yilOf(g))(g))} (${Math.round(km(hedef, k))} km, ${Math.abs(k.rakim - hedef.rakim)} m)`)]
    }))
}
writeFileSync(new URL('./yerel-duzeltme-tablolar.md', import.meta.url), cikti.join('\n') + '\n')
console.log(cikti.join('\n'))
