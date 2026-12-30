// Doğruluk testi: akşam elimizde olan tahminle, o gece don olup olmadığını ne kadar doğru bildik?
//   node dogruluk/olc.mjs   -> veriyi indirir (dogruluk/veri/, git'e girmez), sonuc.csv'yi yazar, özeti basar
// Yöntem, kaynaklar ve sınırlar: docs/dogruluk-testi.md. Don hesabı burada yazılmaz, akşam görevinin kullandığı
// donHesapla ve geceyeKes çağrılır.
import { ESIKLER, ISTASYONLAR, YILLAR, csvYaz, geceleriHazirla } from './geceler.mjs'

const geceler = await geceleriHazirla()
csvYaz(new URL('./sonuc.csv', import.meta.url), [
  'istasyon', 'aksam', 'sayildi', 'olcum_sayisi', 'en_uzun_bosluk_saat', 'olculen', 'termometre', 'toprak_ustu',
  'tahmin_hava', 'tahmin_bitki', 'acik_ruzgarsiz', ...ESIKLER.map((e) => e.sutun),
], geceler)

// ---- Özet ----
const ort = (d) => d.reduce((t, x) => t + x, 0) / d.length
const tr = (v, n = 1) => v.toLocaleString('tr-TR', { minimumFractionDigits: n, maximumFractionDigits: n })
const yuzde = (a, b) => (b ? `%${Math.round((100 * a) / b)}` : '-')
const YONTEM = [
  { ad: 'Ham hava tahmini', tahmin: 'tahmin_hava', uyari: (g, e) => g.tahmin_hava <= e.esik },
  { ad: 'Bizim sistem (bitki seviyesi)', tahmin: 'tahmin_bitki', uyari: (g, e) => g[e.sutun] },
]
function tablo(baslik, liste, gercek) {
  console.log(`\n${baslik}: ${liste.length} istasyon-gece, ${new Set(liste.map((g) => g.aksam)).size} ayrı gece`)
  if (!liste.length) return
  for (const y of YONTEM) {
    const fark = liste.map((g) => g[y.tahmin] - g[gercek])
    console.log(`  ${y.ad}: ortalama hata ${tr(ort(fark.map(Math.abs)))} °C, ortalama sapma ${tr(ort(fark))} °C`)
    for (const e of ESIKLER) {
      const don = liste.filter((g) => g[gercek] <= e.esik), uyari = liste.filter((g) => y.uyari(g, e))
      const yakalanan = don.filter((g) => y.uyari(g, e)).length, bos = uyari.length - yakalanan
      console.log(`    ${e.ad}: yakalanan ${yakalanan}/${don.length} (${yuzde(yakalanan, don.length)}; ${new Set(don.map((g) => g.aksam)).size} ayrı tarih), kaçan ${don.length - yakalanan}, uyarı ${uyari.length}, boş uyarı ${bos} (${yuzde(bos, uyari.length)})`)
    }
  }
}
const sayilan = geceler.filter((g) => g.sayildi)
console.log(`Toplam ${geceler.length} istasyon-gece; ölçümü eksik olduğu için sayılmayan ${geceler.length - sayilan.length}`)
tablo('BÜTÜN İSTASYONLAR, saatlik ölçüm', sayilan, 'olculen')
for (const i of ISTASYONLAR) tablo(i.ad, sayilan.filter((g) => g.istasyon === i.ad), 'olculen')
for (const y of YILLAR) tablo(`${y} ilkbaharı`, sayilan.filter((g) => g.aksam.startsWith(y)), 'olculen')
for (const [ay, no] of [['Mart', '-03-'], ['Nisan', '-04-'], ['Mayıs', '-05-']]) tablo(ay, sayilan.filter((g) => g.aksam.includes(no)), 'olculen')
tablo('KONTROL, en düşük termometresi', geceler.filter((g) => g.termometre != null), 'termometre')
tablo('TOPRAK ÜSTÜ, yere en yakın ölçüm', geceler.filter((g) => g.toprak_ustu != null), 'toprak_ustu')
const ikisi = geceler.filter((g) => g.termometre != null && g.toprak_ustu != null)
for (const [ad, sec] of [['açık ve rüzgârsız denen', true], ['diğer', false]]) {
  const l = ikisi.filter((g) => g.acik_ruzgarsiz === sec)
  console.log(`\nÖlçülen fark, 2 metre - toprak üstü, ${ad} geceler: ortalama ${tr(ort(l.map((g) => g.termometre - g.toprak_ustu)))} °C (${l.length} gece)`)
}
