// Sitede ve README'de yazan doğruluk sayıları, ölçümün ham dosyasından (dogruluk/sonuc.csv) yeniden sayılıp karşılaştırılır
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DOGRULUK } from '../tarla-site/src/dogruluk.js'

const oku = (yol) => readFileSync(new URL(`../${yol}`, import.meta.url), 'utf8')
const [baslik, ...satirlar] = oku('dogruluk/sonuc.csv').trim().split(/\r?\n/).map((x) => x.split(','))
const geceler = satirlar.map((x) => Object.fromEntries(baslik.map((b, i) => [b, x[i]]))).filter((g) => g.sayildi === 'evet')
const OVA = ['Süleyman Demirel Hv.', 'Çardak Hv.']
const say = (l, esik = 0, uyari = 'uyari_0') => {
  const don = l.filter((g) => +g.olculen <= esik), uyarilan = l.filter((g) => g[uyari] === 'evet')
  return { don: don.length, bilinen: don.filter((g) => g[uyari] === 'evet').length, uyari: uyarilan.length, bos: uyarilan.filter((g) => +g.olculen > esik).length }
}
const tum = say(geceler), elma = say(geceler, -2.2, 'uyari_elma_cicek')
const sehir = say(geceler.filter((g) => !OVA.includes(g.istasyon))), ova = say(geceler.filter((g) => OVA.includes(g.istasyon)))
// Türkçe ek sayıya göre değişir, burada bakılmaz: "81’ini" ile "81" aynı sayılır
const icinde = (metin, parca) => assert.ok(metin.replace(/[’'](\p{L}+)/gu, '').includes(parca), `"${parca}" yok: ${metin}`)

test('tanıtım sayfasındaki sayılar ölçümle aynı, zayıf sonuçlar da yazıyor', () => {
  const [s, o] = DOGRULUK.yerler, notlar = DOGRULUK.notlar.join(' ')
  icinde(DOGRULUK.giris, `${new Set(geceler.map((g) => g.istasyon)).size} hava istasyonunda, ${geceler.length.toLocaleString('tr-TR')} gecede`)
  assert.deepEqual([s.don, s.bilinen, o.don, o.bilinen], [sehir.don, sehir.bilinen, ova.don, ova.bilinen])
  assert.equal(sehir.don, sehir.bilinen)
  icinde(s.sonuc, `${sehir.don} donun hepsini bildik`)
  icinde(o.sonuc, `${ova.don} donun ${ova.bilinen} bildik, ${ova.don - ova.bilinen} bilemedik`)
  icinde(notlar, `${tum.uyari} uyarının ${tum.bos} don olmadı`)
  icinde(notlar, `${elma.don} gecenin ${elma.bilinen} bildik`)
  assert.match(notlar, /Ovada zayıfız.*uyarı gelmemesi don olmayacak demek değildir/)
})
test("README'deki sayılar ölçümle aynı", () => {
  const r = oku('README.md').replace(/\s+/g, ' ')
  icinde(r, `${geceler.length.toLocaleString('tr-TR')} gece`)
  icinde(r, `${tum.don} don gecesinin ${tum.bilinen} (%${Math.round((100 * tum.bilinen) / tum.don)}) önceden bildik, ${tum.don - tum.bilinen} bilemedik`)
  for (const [ad, x] of [['Şehirdeki 3 istasyon', sehir], ['Ovadaki 2 istasyon', ova], ['Toplam', tum]]) {
    icinde(r, `| ${ad} | ${x.don} donun ${x.bilinen} | ${x.uyari} uyarının ${x.bos} |`)
  }
  icinde(r, `${elma.don} gecenin ${elma.bilinen}`)
})
