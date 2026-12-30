// "Bu gece don var mı?" cevabı, öneriler ve yer adı (düzenek: ortak.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CICEK, o, kur, saat, sabitle, botaYaz, geceEn, havaCevabi, havaNesnesi } from './ortak.mjs'
import { cevapYaz } from '../api/risk.mjs'
import { donHesapla } from '../tarla-site/src/risk.js'
import { kodla } from '../tarla-site/src/telegramKodu.js'
import { yerAdi, adresCoz } from '../tarla-site/src/yerAdi.js'

kur()

const sorCevap = (cevap, soru, profil = CICEK) => cevapYaz(havaNesnesi(cevap), profil, soru).yazi
const satir = (yazi, bas) => yazi.split('\n').find((x) => x.startsWith(bas)) || ''

// ---------- Hangi gece ----------
test('önce sorulan gece, sonraki günlerde daha büyük risk varsa tek cümle', () => {
  const y = sorCevap(geceEn(-1, { '2027-04-13T05:00': -9 }), 'Bu gece don var mı?') // bitki -2,5: yüksek
  assert.equal(satir(y, 'Don'), 'Don · Bu gece: Yüksek')
  assert.match(y, /\nBu gece 05:00 civarı -1 °C/)
  assert.equal(satir(y, '⚠'), '⚠ Sonraki günlerde risk daha büyük: Salı 05:00 civarı -9 °C bekleniyor (çok yüksek).')
  // Sonraki risk daha büyük değilse eklenmez
  assert.equal(satir(sorCevap(geceEn(-4, { '2027-04-13T05:00': -9 }), 'Bu gece don var mı?'), '⚠'), '')
})
test('gün söylenmezse en yakın geceyle başlar; risk yoksa da o geceyi söyler', () => {
  const y = sorCevap(geceEn(3, { '2027-04-13T05:00': -9 }), 'Don var mı?')
  assert.equal(satir(y, 'Don'), 'Don · Bu gece: Düşük')
  assert.match(y, /Bu gece en düşük 3 °C \(05:00\)/)
  assert.match(satir(y, '⚠'), /Salı 05:00/)
})
test('sabah saatleri "bu gece"ye dahil: 09.00 donu, akşam da gece yarısından sonra da sorulsa', () => {
  const nokta = { '2027-04-11T09:00': -4 }
  assert.match(sorCevap(havaCevabi(nokta), 'bu gece don var mı'), /Don · Bu gece: Çok yüksek\nYarın sabah 09:00/)
  saat('2027-04-11T00:30:00Z') // 03.30
  assert.match(sorCevap(havaCevabi(nokta), 'bu gece don var mı'), /Don · Bu gece: Çok yüksek\nBu sabah 09:00/)
  // Gece yarısından sonra ertesi gece "bu gece" değildir
  const y = sorCevap(havaCevabi({ '2027-04-12T03:00': -4 }), 'bu gece don var mı')
  assert.equal(satir(y, 'Don'), 'Don · Bu gece: Düşük')
  assert.match(satir(y, '⚠'), /yarın 03:00/)
})
test('sabah 08.30: "bu gece" gelen gecedir, sabahın kalan saatleri de içindedir; "bu sabah" ayrı', () => {
  saat('2027-04-10T05:30:00Z')
  assert.match(sorCevap(havaCevabi({ '2027-04-11T05:00': -4 }), 'bu gece don var mı'), /Don · Bu gece: Çok yüksek\nBu gece 05:00/)
  assert.match(sorCevap(havaCevabi({ '2027-04-10T09:00': -4 }), 'bu gece don var mı'), /Don · Bu gece: Çok yüksek\nBu sabah 09:00/)
  const y = sorCevap(havaCevabi({ '2027-04-11T05:00': -4 }), 'bu sabah don var mı')
  assert.equal(satir(y, 'Don'), 'Don · Bu sabah: Düşük')
  assert.match(satir(y, '⚠'), /bu gece 05:00/)
  saat('2027-04-10T10:00:00Z') // 13.00: "bu sabah" geçti
  assert.match(sorCevap(havaCevabi({ '2027-04-10T05:00': -1 }), 'bu sabah don oldu mu'), /en soğuk an 05:00: -1 °C/)
})
test('yarın, yarın gece, yarın sabah, gün adı ve hafta', () => {
  const h = geceEn(5, { '2027-04-12T04:00': -4 }) // 11 Nisan Pazar'ı 12 Nisan Pazartesi'ye bağlayan gece
  assert.equal(satir(sorCevap(h, 'yarın gece don olur mu'), 'Don'), 'Don · Yarın gece: Çok yüksek')
  assert.equal(satir(sorCevap(h, 'yarın sabah don var mı'), 'Don'), 'Don · Yarın sabah: Düşük')
  assert.equal(satir(sorCevap(h, 'yarın don var mı'), 'Don'), 'Don · Yarın: Düşük')
  assert.equal(satir(sorCevap(h, 'pazartesi don var mı'), 'Don'), 'Don · Pazartesi günü: Çok yüksek')
  assert.equal(satir(sorCevap(h, 'pazar gecesi don var mı'), 'Don'), 'Don · Yarın gece: Çok yüksek') // pazar, yarın demek
  assert.equal(satir(sorCevap(h, 'pazartesi gecesi don var mı'), 'Don'), 'Don · Pazartesi gecesi: Düşük')
  assert.equal(satir(sorCevap(h, 'bu hafta don var mı'), 'Don'), 'Don · 4 gün: Çok yüksek')
  assert.match(sorCevap(h, 'perşembe don var mı'), /Perşembe için henüz tahmin yok/)
  assert.match(sorCevap(h, 'çarşamba gecesi don var mı'), /henüz tamamlanmadı/)
})
test('ileri bir gün sorulunca daha yakındaki don gizlenmez', () => {
  const y = sorCevap(geceEn(-4, { '2027-04-13T05:00': -4 }), 'salı don var mı')
  assert.equal(satir(y, 'Don'), 'Don · Salı günü: Çok yüksek')
  assert.match(satir(y, '⚠'), /Ondan önce de dikkat: bu gece 05:00/)
  // Yakındaki don sorulandan hafif olsa da söylenir
  assert.match(satir(sorCevap(geceEn(-1, { '2027-04-13T05:00': -9 }), 'salı don var mı'), '⚠'), /bu gece 05:00 civarı -1 °C bekleniyor \(yüksek\)/)
})
test('"dün gece" geleceği anlatmaz, "oldu" dediği saatler geçmiştir', () => {
  saat('2027-04-11T00:30:00Z') // 03.30
  const y = sorCevap(havaCevabi({ '2027-04-11T02:00': 1, '2027-04-11T08:00': -6 }), 'dün gece don vurdu mu')
  assert.match(y, /en soğuk an 02:00: 1 °C/)
  assert.ok(!y.includes('-6 °C') && y.includes('ölçülmüş değer değil'))
})

// ---------- Öneri ----------
const oneri = (noktalar, profil, ayar) => donHesapla(havaNesnesi(havaCevabi(noktalar, ayar)), { ...CICEK, ...profil }, null)
test('akşam geçtiyse "akşamdan sula" denmez, hâlâ yapılabilecek iş önerilir', () => {
  assert.match(oneri({ '2027-04-11T09:00': -3 }).oneri, /^Akşamdan tarlayı sula/) // saat 18.10
  saat('2027-04-11T00:30:00Z') // 03.30
  const y = oneri({ '2027-04-11T09:00': -3 }).oneri
  assert.ok(!/akşamdan/i.test(y))
  assert.match(y, /sulamak için artık geç.*Şimdi küçük ve hassas bitkileri/)
  assert.match(oneri({ '2027-04-11T09:00': -3 }, { ekipman: 'ortu' }).oneri, /hemen ser/)
  assert.match(oneri({ '2027-04-11T03:00': -1, '2027-04-11T09:00': -3 }, { ekipman: 'yagmurlama' }).oneri, /çalışıyorsa kapatma/)
  assert.match(oneri({ '2027-04-11T09:00': -3 }, { ekipman: 'yagmurlama' }).oneri, /0 °C'ye inmeden/)
  // Sorulan don yarın geceyse önünde bir akşam daha var
  assert.match(oneri({ '2027-04-12T05:00': -3 }).oneri, /^Akşamdan tarlayı sula/)
})
test('önlemin yetmeyeceği soğukta açıkça söylenir ve mühendise yönlendirilir', () => {
  const cok = oneri({ '2027-04-11T05:00': -21 })
  assert.match(cok.oneri, /sulama ve örtü yetmeyebilir/)
  assert.match(cok.oneri, /ziraat mühendisine danış/)
  assert.ok(cok.nedenler.some((n) => n.includes('FAO')))
  // Sınır: çiçekte ağır zarar eşiği -3,9 °C, örtü en fazla 5 °C -> bitki seviyesi -8,9 °C (hava -7,4 °C)
  assert.ok(!oneri({ '2027-04-11T05:00': -7.3 }).oneri.includes('yetmeyebilir'))
  assert.ok(oneri({ '2027-04-11T05:00': -7.5 }).oneri.includes('yetmeyebilir'))
  // Üstten yağmurlama yaklaşık -7 °C'ye kadar
  assert.ok(!oneri({ '2027-04-11T05:00': -6.9 }, { ekipman: 'yagmurlama' }).oneri.includes('yetmeyebilir'))
  assert.ok(oneri({ '2027-04-11T05:00': -7.1 }, { ekipman: 'yagmurlama' }).oneri.includes('yetmeyebilir'))
})

// ---------- Yer adı ----------
test('yer adı biçimi', () => {
  assert.equal(yerAdi(adresCoz({ city: 'Burdur Merkez', province: 'Burdur' })), 'Burdur Merkez')
  assert.equal(yerAdi(adresCoz({ town: 'İnegöl', province: 'Bursa' })), 'İnegöl, Bursa')
  assert.equal(yerAdi({ il: 'Burdur', ilce: 'Merkez' }), 'Burdur Merkez')
  assert.equal(yerAdi({ il: 'Ordu', ilce: 'Altınordu' }), 'Altınordu, Ordu')
  assert.equal(yerAdi({}), '')
})
test('yer bağlanırken bir kez bulunur, her cevapta görünür, tekrar sorulmaz', async () => {
  const kod = kodla({ lat: 37.7, lon: 30.3 }, { ...CICEK, urun: 'kiraz' })
  const [m] = await botaYaz(5, `/start ${kod}`)
  assert.ok(m.text.includes('Kiraz · Çiçeklenme · Burdur Merkez') && m.text.includes('OpenStreetMap'))
  for (const s of ['Bu gece don var mı?', 'Sulayayım mı?', 'yarın hava kaç derece', 'nasıl gidiyor']) {
    assert.ok((await botaYaz(5, s))[0].text.includes('🌱 Kiraz · Çiçeklenme · Burdur Merkez'), s)
  }
  assert.equal(o.yerSorgusu, 1)
})
test('yer adı bulunamazsa koordinat yazılır; eski sabit mesaja yer bir kez eklenir', async () => {
  o.yer = null
  const kod = kodla({ lat: 37.7, lon: 30.3 }, CICEK)
  assert.ok((await botaYaz(5, `/start ${kod}`))[0].text.includes('📍 Yer: 37.7000, 30.3000'))
  o.yer = { town: 'Bucak', province: 'Burdur' }
  o.yerSorgusu = 0
  sabitle(6, `Merhaba! Tarlan kaydedildi 🌱\n\n📌 Tarla kodu: ${kod}`)
  assert.ok((await botaYaz(6, 'Bu gece don var mı?'))[0].text.includes('Bucak, Burdur'))
  await botaYaz(6, 'Bu gece don var mı?')
  assert.equal(o.yerSorgusu, 1)
  assert.ok(o.sabit[6].text.includes(`📌 Tarla kodu: ${kod}`) && o.sabit[6].text.includes('📍 Yer: Bucak, Burdur'))
})
