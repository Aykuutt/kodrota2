// Bot yazım hatalarını tolere eder; emin değilse hangi geceyi anlattığını cevabın başında söyler (düzenek: ortak.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CICEK, kur, saat, botaYaz, geceEn, havaNesnesi } from './ortak.mjs'
import { soruyuAnla } from '../sunucu/soru.mjs'
import { cevapYaz } from '../api/risk.mjs'
import { kodla } from '../tarla-site/src/telegramKodu.js'

kur() // saat: 10 Nisan 2027 Cumartesi, 18.10

const sor = (soru, cevap = geceEn(-4)) => cevapYaz(havaNesnesi(cevap), CICEK, soru)
const ilk = (c) => c.yazi.split('\n')[0]
const don = (c) => c.yazi.split('\n').find((x) => x.startsWith('Don · '))
const BU_GECE = 'Bu gece (cumartesiyi pazara bağlayan gece) için söylüyorum.'

test('"bu gece dın varmı", "don varmi", "bugece don" bu geceyi cevaplar', () => {
  for (const [soru, basta] of [
    ['bu gece dın varmı', `📅 “dın” sözünü “don” diye anladım. ${BU_GECE}`], // kelime tahminle düzeltildi
    ['don varmi', `📅 ${BU_GECE}`], // hangi gece olduğu söylenmedi
    ['bugece don', '🌱 Elma · Çiçeklenme'], // emin: cevap doğrudan başlar
  ]) {
    const c = sor(soru)
    assert.equal(ilk(c), basta, soru)
    assert.equal(don(c), 'Don · Bu gece: Çok yüksek', soru)
    assert.match(c.yazi, /Bu gece 05:00 civarı -4 °C/)
  }
})
test('başka yazımlar da bu geceyi cevaplar', () => {
  for (const soru of ['BU GECE DIN VARMI', 'bu gece dön var mı?', 'bu gece dun varmi', 'bu gece son var mı', 'bu gce don var mi', 'bu geçe don var mı', 'dno var mı', 'donn varmı', 'donvarmı', 'dın', 'bugecedonvarmı', 'bu akşm don olurmu', 'bu gece don olcak mı', 'bugün don varmı', 'gece don']) {
    assert.equal(don(sor(soru)), 'Don · Bu gece: Çok yüksek', soru)
  }
})
test('yanlış yazılan gün başka geceye kaymaz', () => {
  // Eskiden "cumartsi" cuma, "pazartesı" pazar, "yarn" bu gece sanılıyordu
  const h = geceEn(5, { '2027-04-12T04:00': -4 })
  for (const [soru, ad] of [
    ['yarn don varmı', 'Yarın: Düşük'], ['yarin gece don varmi', 'Yarın gece: Çok yüksek'], ['yarıngece don', 'Yarın gece: Çok yüksek'],
    ['pazartesı don var mı', 'Pazartesi günü: Çok yüksek'], ['pazartsi don varmi', 'Pazartesi günü: Çok yüksek'], ['pzt gecesi don var mı', 'Pazartesi gecesi: Düşük'],
    ['öbürgün don var mı', 'Pazartesi günü: Çok yüksek'], ['obur gun don var mi', 'Pazartesi günü: Çok yüksek'], ['sali don varmi', 'Salı günü: Düşük'],
    ['çrşmba don var mı', 'Çarşamba günü: Düşük'], ['carsamba don var mi', 'Çarşamba günü: Düşük'],
  ]) assert.equal(don(sor(soru, h)), `Don · ${ad}`, soru)
  assert.match(sor('perşenbe don var mı', h).yazi, /Perşembe için henüz tahmin yok/)
  assert.equal(ilk(sor('pazartsi don varmi', h)), '📅 “pazartsi” sözünü “pazartesi” diye anladım. Pazartesi günü için söylüyorum.')
})
test('geçmiş gece sorusu gelecek sanılmaz', () => {
  for (const soru of ['dun gece don varmiydi', 'dün gece don vurdumu', 'geçengece don oldu mu', 'dün var mıydı', 'evvelsi gece don var mıydı']) {
    const c = sor(soru)
    assert.equal(c.konu, 'gecmis', soru)
    assert.ok(!don(c), soru)
  }
  assert.match(sor('evvelsi gece don var mıydı').yazi, /^🌱.*\n\nPerşembe en düşük/) // cumartesiden iki gün önce
})
test('emin değilse söyler: şu an, gece yarısından sonra "yarın"; eminse söylemez', () => {
  assert.equal(ilk(sor('şu an don var mı')), `📅 ${BU_GECE}`)
  assert.equal(ilk(sor('kırağı düşer mi')), `📅 ${BU_GECE}`)
  for (const soru of ['Bu gece don var mı?', 'yarın don var mı', 'pazartesi don var mı', 'bu hafta don var mı', 'dün gece don var mıydı']) assert.match(ilk(sor(soru)), /^🌱/, soru)
  saat('2027-04-10T23:00:00Z') // pazar 02.00
  assert.equal(ilk(sor('yarın don var mı')), '📅 Yarın (Pazartesi) için söylüyorum.')
  assert.match(ilk(sor('pazartesi don var mı')), /^🌱/)
  assert.equal(ilk(sor('don var mı')), `📅 ${BU_GECE}`) // hâlâ içinde olunan gece
})
test('hangi gece olduğu sesli cevapta da başta söylenir; buçuk yutulmaz', () => {
  assert.match(sor('don varmi').ses, /^Bu gece, cumartesiyi pazara bağlayan gece için söylüyorum\. Bu gece 05:00 civarı eksi 4 derece, bitki seviyesinde yaklaşık eksi 5 buçuk derece/)
})
test('doğru yazılmış ya da benzeyen kelimelere dokunulmaz', () => {
  for (const soru of [
    'son yağmur ne zaman yağdı', 'kaç ton su lazım', 'dönüme 5 ton olur mu', 'yarın on derece olur mu', 'yarım saat sonra don var mı', 'gece yarısı don var mı', 'yakında don var mı',
    'yazın don olur mu', 'hatta don da var', 'hata mı yaptım', 'geç mi kaldım', 'geri dön', 'pembe tomurcuk dondan etkilenir mi', 'sarı leke var', 'dalı kırıldı', 'saban sürdüm', 'haftalık hava', 'dolu var mı', 'sabahleyin don var mı',
  ]) {
    const { s, tahminler } = soruyuAnla(soru)
    assert.deepEqual(tahminler, [], soru)
    assert.equal(s, soru)
  }
  assert.deepEqual(soruyuAnla(undefined), { s: '', tahminler: [] })
})
test('düzeltme diğer konularda da çalışır, orada not eklenmez', () => {
  assert.equal(sor('yagmr ne zaman').konu, 'yagmur_zaman')
  const c = sor('yarn yağmur var mı')
  assert.match(c.yazi, /^🌱.*\n\nYarın \(Pazar\) yağmur beklenmiyor/s)
})
test("Telegram'da da not sorunun hemen altında, cevabın başındadır", async () => {
  await botaYaz(5, `/start ${kodla({ lat: 37.7, lon: 30.3 }, CICEK)}`)
  const [m] = await botaYaz(5, 'bu gece dın varmı')
  assert.ok(m.text.startsWith(`🗣️ "bu gece dın varmı"\n\n📅 “dın” sözünü “don” diye anladım. ${BU_GECE}\n\n🌱 Elma`), m.text)
})
