// Çiftçi panelindeki "Bugün ne yapayım?" kartı ve botun "ekim yapayım mı?" cevabı (düzenek: ortak.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CICEK, o, kur, saat, geceEn, havaCevabi, havaNesnesi } from './ortak.mjs'
import { bugunNeYapayim, riskleriHesapla, havaGetir } from '../tarla-site/src/risk.js'
import { URUNLER } from '../tarla-site/src/urunler.js'
import { cevapYaz } from '../api/risk.mjs'

kur() // saat: 10 Nisan 2027 Cumartesi, 18.10

const PANCAR = { ...CICEK, urun: 'pancar', donem: 'fide' }
const DIGER = { ...CICEK, urun: 'diger', urunAdi: 'Domates', urunTur: 'tarla', donem: 'fide', esik: null }
// degis: her saatin değişecek alanları, (saat, sıra, şimdinin sırası) => alanlar
const hava = (cevap = havaCevabi(), degis = () => ({})) => {
  const h = havaNesnesi(cevap)
  h.saatler = h.saatler.map((s, i) => ({ ...s, ...degis(s, i, h.simdi) }))
  return h
}
const kart = (h, profil = CICEK) => Object.fromEntries(bugunNeYapayim(h, profil, null).map((s) => [s.id, s]))
const satir = ({ karar, zaman, neden }) => [karar, zaman, neden]

// ---------- Biçim ----------
test('her satırda tek kelimelik karar, saat ve kısa neden; ekim satırı sadece boş tarlada ve fidede', () => {
  const havalar = [geceEn(-9), geceEn(-1), geceEn(1), havaCevabi(), havaCevabi({}, { ruzgar: 30 })]
  for (const [urun, u] of Object.entries(URUNLER)) {
    for (const donem of Object.keys(u.donemler)) {
      for (const h of havalar) {
        const satirlar = bugunNeYapayim(hava(h), { ...CICEK, urun, donem }, null)
        const ekim = donem === 'bos' || donem === 'fide'
        assert.deepEqual(satirlar.map((s) => s.id), ['don', 'ilac', 'sulama', ...(ekim ? ['ekim'] : [])], `${urun} ${donem}`)
        for (const s of satirlar) {
          assert.match(s.karar, /^\p{L}+$/u)
          assert.ok(s.zaman && s.neden && s.neden.length <= 160, `${urun} ${donem} ${s.id}: ${s.neden}`)
        }
      }
    }
  }
})

// ---------- Veri yoksa ----------
test('hava verisi alınamadıysa bütün satırlar "Bilmiyorum"', () => {
  for (const profil of [CICEK, PANCAR, { ...PANCAR, donem: 'bos' }]) {
    for (const s of bugunNeYapayim(null, profil, null)) assert.deepEqual(satir(s), ['Bilmiyorum', null, 'Hava verisi alınamadı.'])
  }
})
test('eksik saat karara çevrilmez: "veri yok", "don yok" ya da "yağmur yok" sayılmaz', () => {
  const eksik = (alan, sonra) => hava(havaCevabi(), (s, i, simdi) => (i === simdi + sonra ? { [alan]: null } : {}))
  for (const alan of ['sicaklik', 'bulut', 'ruzgar']) {
    const k = kart(eksik(alan, 40), PANCAR)
    assert.equal(k.don.karar, 'Bilmiyorum', alan)
    assert.equal(k.ekim.karar, 'Bilmiyorum', alan)
  }
  assert.equal(kart(eksik('yagis', 1)).ilac.karar, 'Bilmiyorum')
  assert.equal(kart(eksik('yagis', 30)).sulama.karar, 'Bilmiyorum')
  assert.equal(kart(eksik('yagis', 30)).don.karar, 'Beklenmiyor') // başka satırı etkilemez
  // Toprak nemi yoksa kışın da "gerekmez" denmez; bot da aynısını söyler
  for (const donem of ['uyku', 'cicek']) {
    const h = eksik('toprakNem', 0), p = { ...CICEK, donem }
    assert.equal(kart(h, p).sulama.karar, 'Bilmiyorum')
    assert.match(cevapYaz(h, p, 'sulayayım mı').yazi, /bilmiyorum/)
    assert.match(cevapYaz(h, p, 'ne kadar su lazım').yazi, /bilmiyorum/)
  }
  // Tahmin 4 günü kapsamıyorsa
  const kisa = hava()
  kisa.saatler = kisa.saatler.slice(0, kisa.simdi + 30)
  assert.equal(kart(kisa, PANCAR).don.karar, 'Bilmiyorum')
  assert.equal(kart(kisa, PANCAR).ekim.karar, 'Bilmiyorum')
})
test('Open-Meteo boş yağış gönderirse 0 sayılmaz', async () => {
  o.hava = () => { const c = havaCevabi(); c.hourly.precipitation = c.hourly.precipitation.map(() => null); return c }
  const h = await havaGetir(37.7, 30.3)
  assert.equal(h.saatler[h.simdi].yagis, null)
  assert.equal(kart(h).ilac.karar, 'Bilmiyorum')
  assert.equal(kart(h).sulama.karar, 'Bilmiyorum')
})

// ---------- Don ----------
test('don: karar ürünün dönemindeki var olan eşikten gelir', () => {
  assert.deepEqual(satir(kart(hava(geceEn(-4))).don), ['Hazırlan', 'bu gece 05:00', 'Hava -4 °C, bitki seviyesi -5,5 °C; zarar eşiği -2,2 °C.'])
  assert.equal(kart(hava(geceEn(1))).don.karar, 'Dikkat') // bitki -0,5: eşiğe 2 °C'den yakın
  assert.equal(kart(hava()).don.karar, 'Beklenmiyor')
  // Sıfırın altı bekleniyor ama dönem dayanıklı: "don yok" denmez
  assert.deepEqual(satir(kart(hava(geceEn(-5)), { ...CICEK, donem: 'uyku' }).don), ['Zararsız', 'bu gece 05:00', '4 günde en düşük hava -5 °C, bitki seviyesi -6,5 °C; zarar eşiği -15 °C.'])
  assert.match(kart(hava(geceEn(-5)), { ...PANCAR, donem: 'bos' }).don.neden, /tarla boş, zarar görecek bitki yok/)
  // Eşiği bilinmeyen ürün
  const d = kart(hava(geceEn(-4)), DIGER).don
  assert.equal(d.karar, 'Bilmiyorum')
  assert.match(d.neden, /Domates için don eşiğini bilmiyoruz; 4 günde en düşük hava -4 °C/)
})
test('don: önce bu gece, sonra don beklenen ilk gün; ilerideki daha büyük risk de yazar', () => {
  const k = kart(hava(geceEn(-1, { '2027-04-13T05:00': -9 }))).don
  assert.deepEqual([k.karar, k.zaman], ['Hazırlan', 'bu gece 05:00'])
  assert.match(k.neden, /Daha büyük risk: Salı 05:00, hava -9 °C\.$/)
  assert.equal(kart(hava(geceEn(5, { '2027-04-12T04:00': -4, '2027-04-13T05:00': -9 }))).don.zaman, 'Pazartesi 04:00')
  // Yarın akşam daha soğuk: ikisi de takvimde pazar, ama önce bu gecenin donu söylenir
  assert.equal(kart(hava(geceEn(-4, { '2027-04-11T23:00': -6 }))).don.zaman, 'bu gece 05:00')
  // Bu gece sadece eşiğe yakın, salı don var: karar don olan geceninki
  assert.deepEqual(satir(kart(hava(geceEn(1, { '2027-04-13T05:00': -9 }))).don).slice(0, 2), ['Hazırlan', 'Salı 05:00'])
})

// ---------- İlaçlama ----------
test('ilaçlama: bugün uygunsa saati, değilse nedeni ve ilk uygun saat', () => {
  assert.deepEqual(satir(kart(hava()).ilac), ['Uygun', 'bugün 18:00–21:00', 'Hava uygun: rüzgâr en fazla 2 km/s, sonraki 6 saatte yağmur beklenmiyor.'])
  const bugunSert = hava(havaCevabi(), (s) => (s.t.startsWith('2027-04-10') ? { ruzgar: 25 } : {}))
  assert.deepEqual(satir(kart(bugunSert).ilac), ['Bekle', 'yarın 06:00–21:00', 'İlk uygun saat bu. Bugün olmaz: rüzgâr sert.'])
  const hepYagmur = hava(havaCevabi(), () => ({ yagis: 1, yagisOlasilik: 90 }))
  assert.deepEqual(satir(kart(hepYagmur).ilac), ['Bekle', '3 gün içinde', 'Uygun 2 saatlik aralık yok: yağmur var ya da olası.'])
  saat('2027-04-10T19:00:00Z') // 22.00
  assert.match(kart(hava()).ilac.neden, /Bugün olmaz: gündüz saati kalmadı/)
  assert.equal(kart(hava(), { ...PANCAR, donem: 'bos' }).ilac.karar, 'Gerekmez')
})
test('ilaçlama: bot kartla aynı saati söyler; 3 günden sonraki güne de bakar', () => {
  assert.match(cevapYaz(hava(), CICEK, 'bugün ilaç atayım mı').yazi, /en uygun zaman bugün 18:00–20:59 arası/)
  const bugunSert = hava(havaCevabi(), (s) => (s.t.startsWith('2027-04-10') ? { ruzgar: 25 } : {}))
  assert.match(cevapYaz(bugunSert, CICEK, 'bugün ilaç atayım mı').yazi, /uygun 2 saatlik bir aralık yok; en büyük engel: rüzgâr sert/)
  // Çarşamba 4 gün sonra: uygun olduğu halde "rüzgâr sert" deniyordu
  assert.match(cevapYaz(hava(), CICEK, 'çarşamba ilaç atabilir miyim').yazi, /en uygun zaman Çarşamba 06:00/)
})
test('kart hangi ilacın atılacağını söylemez', () => {
  for (const donem of Object.keys(URUNLER.elma.donemler)) {
    for (const h of [hava(), hava(geceEn(-4)), hava(havaCevabi({}, { ruzgar: 30 }))]) {
      const yazi = bugunNeYapayim(h, { ...CICEK, donem }, null).map((s) => s.neden).join(' ')
      assert.ok(!/bordo|bakır|kükürt|captan|mancozeb|fungisit|insektisit|\d+ ?(gr|ml|cc)\b/i.test(yazi), yazi)
    }
  }
})

// ---------- Sulama ----------
test('sulama satırı risk listesiyle aynı kuraldan gelir', () => {
  const durum = (alanlar, profil = CICEK) => {
    const h = hava(havaCevabi(), () => ({ et0: 0.3, ...alanlar }))
    return [kart(h, profil).sulama.karar, riskleriHesapla(h, profil, null).liste.find((r) => r.id === 'sulama').seviyeAdi]
  }
  assert.deepEqual(durum({ toprakNem: 0.1 }), ['Sula', 'Gerekli'])
  assert.deepEqual(durum({ toprakNem: 0.2 }), ['Planla', 'Yakında'])
  assert.deepEqual(durum({ toprakNem: 0.3 }), ['Gerekmez', 'Gerek yok'])
  assert.deepEqual(durum({ toprakNem: 0.1, yagis: 0.2 }), ['Ertele', 'Gerek yok'])
  assert.deepEqual(durum({ toprakNem: 0.1 }, { ...CICEK, sulama: 'yok' }), ['Sulanmıyor', 'Gerek yok'])
})

// ---------- Ekim / dikim ----------
test('ekim: tarla boşken ya da fidedeyken don bekleniyorsa "Ertele"; eşik var olan fide eşiği', () => {
  assert.equal(URUNLER.pancar.donemler.fide.t10, -1.5)
  for (const donem of ['bos', 'fide']) {
    const p = { ...PANCAR, donem }
    assert.deepEqual(satir(kart(hava(geceEn(-4)), p).ekim), ['Ertele', 'bu gece 05:00', 'Don bekleniyor: hava -4 °C, bitki seviyesi -5,5 °C; fide için zarar eşiği -1,5 °C.'])
    assert.equal(kart(hava(geceEn(0)), p).ekim.karar, 'Ertele') // bitki -1,5: tam eşikte
    assert.equal(kart(hava(geceEn(0.1)), p).ekim.karar, 'Dikkat')
    assert.equal(kart(hava(), p).ekim.karar, 'Uygun')
    assert.equal(kart(hava(geceEn(5, { '2027-04-13T05:00': -4 })), p).ekim.zaman, 'Salı 05:00') // 4 günün hepsine bakar
  }
})
test('ekim: mevsimi değilse 4 donsuz gün "Uygun" demek değildir; don varsa yine "Ertele"', () => {
  saat('2026-12-30T12:00:00Z')
  const bos = { ...PANCAR, donem: 'bos' }
  assert.deepEqual(satir(kart(hava(), bos).ekim), ['Bekle', 'nisan ve mayıs', 'Takvime göre fide dönemi o aylarda. 4 günde en düşük hava 8 °C, bitki seviyesi 6,5 °C.'])
  assert.equal(kart(hava(geceEn(0.1)), bos).ekim.karar, 'Bekle')
  assert.equal(kart(hava(geceEn(-4)), bos).ekim.karar, 'Ertele')
  saat('2027-03-10T12:00:00Z') // gelecek ay fide dönemi
  assert.equal(kart(hava(), bos).ekim.karar, 'Uygun')
})
test('ekim: elle yazılan ürünün fide eşiği bilinmiyorsa "Bilmiyorum"', () => {
  assert.equal(kart(hava(geceEn(-4)), DIGER).ekim.karar, 'Bilmiyorum')
  assert.equal(kart(hava(geceEn(-4)), { ...DIGER, esik: -1 }).ekim.karar, 'Ertele')
  // Boş tarlada kayıtlı eşik başka döneme aittir, fide için kullanılmaz
  assert.equal(kart(hava(geceEn(-4)), { ...DIGER, donem: 'bos', esik: -1 }).ekim.karar, 'Bilmiyorum')
})
test('bot "ekim yapayım mı?" sorusuna kartla aynı cevabı verir', () => {
  const sorular = ['ekim yapayım mı?', 'Dikim yapayım mı', 'ne zaman ekeyim', 'fide dikeyim mi', 'tohum atayım mı', 'pancar ekilir mi', 'yarın ekim için hava uygun mu', 'ekim']
  for (const donem of ['bos', 'fide']) {
    for (const h of [hava(geceEn(-4)), hava(geceEn(0.1)), hava()]) {
      const p = { ...PANCAR, donem }, k = kart(h, p).ekim
      for (const soru of sorular) {
        const c = cevapYaz(h, p, soru)
        assert.equal(c.konu, 'ekim', soru)
        assert.ok(c.yazi.includes(`Ekim / dikim: ${k.karar}\n`) && c.yazi.includes(k.neden), c.yazi)
      }
    }
  }
  assert.match(cevapYaz(hava(geceEn(-4)), PANCAR, 'ekim yapayım mı?').ses, /^Ekim ve dikim: Ertele\. .*zarar eşiği eksi 1 buçuk derece\.$/)
  // Diğer dönemlerde karar uydurmaz
  assert.match(cevapYaz(hava(), CICEK, 'ekim yapayım mı?').yazi, /sadece tarla boşken ya da fide dönemindeyken karar verebiliyorum/)
})
test('ekim ayı, eksi derece ve dikkat sözü ekim sorusu sanılmaz', () => {
  const konu = (soru) => cevapYaz(hava(), PANCAR, soru).konu
  assert.equal(konu('ekim ayında don olur mu'), 'don')
  assert.equal(konu('ekimde don olur mu'), 'don')
  assert.equal(konu('29 ekim için hava nasıl'), 'sicaklik')
  assert.equal(konu('hava eksi kaç derece'), 'sicaklik')
  assert.equal(konu('dona dikkat edeyim mi'), 'don')
})
