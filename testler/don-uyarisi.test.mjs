// Otomatik don uyarısı testleri:  cd testler && npm ci && npm test   (düzenek: ortak.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BOT, CRON, CICEK, anahtarAl, o, kur, saat, ilerlet, sor, olarak, id, json, sabitle, calistir, botaYaz, ciftciEkle, aboneEkle, geceEn, havaNesnesi } from './ortak.mjs'
import { donGorevi } from '../sunucu/don-gorevi.mjs'
import { geceTarihi, geceyeKes } from '../sunucu/gece.mjs'
import { uyariKomutu } from '../sunucu/don-abonelik.mjs'
import { rpc } from '../sunucu/supabase.mjs'
import { donHesapla } from '../tarla-site/src/risk.js'
import { kodla } from '../tarla-site/src/telegramKodu.js'

kur()

// ---------- Saatleri kısaltma ----------
test('kısaltınca "şimdi" aynı saatte kalır, hesap ve güven bu geceye göredir', () => {
  const gece = geceTarihi()
  const tam = havaNesnesi(geceEn(-4)), kisa = geceyeKes(tam, gece)
  assert.equal(kisa.simdi, tam.simdi)
  assert.equal(kisa.saatler[kisa.simdi], tam.saatler[tam.simdi])
  assert.equal(kisa.saatler[kisa.simdi].t.slice(11), '18:00')
  assert.equal(kisa.saatler.at(-1).t, `${gece}T10:00`)
  const a = donHesapla(tam, CICEK, null), b = donHesapla(kisa, CICEK, null)
  for (const k of ['seviye', 'ozet', 'oneri', 'nedenler', 'guven', 'hesap']) assert.deepEqual(b[k], a[k], k)
  assert.equal(b.guven.seviye, 'yuksek')
  assert.match(b.ozet, /^Bu gece 05:00/)
})
test('ileri günlerdeki don bu gecenin seviyesini ve güvenini etkilemez', () => {
  const gece = geceTarihi()
  const tam = havaNesnesi(geceEn(5, { '2027-04-12T05:00': -8 }))
  assert.equal(donHesapla(tam, CICEK, null).seviye, 'kritik')
  assert.equal(donHesapla(geceyeKes(tam, gece), CICEK, null).seviye, 'dusuk')
  const kisa = donHesapla(geceyeKes(havaNesnesi(geceEn(-4, { '2027-04-12T05:00': -8 })), gece), CICEK, null)
  assert.equal(kisa.hesap[0].deger, -4)
  assert.equal(kisa.guven.seviye, 'yuksek')
})
test('eşiğe 1 °C\'den yakın gecede güven bir basamak düşer', () => {
  const r = donHesapla(geceyeKes(havaNesnesi(geceEn(-1)), geceTarihi()), CICEK, null) // bitki -2,5; eşik -2,2
  assert.equal(r.seviye, 'yuksek')
  assert.equal(r.guven.seviye, 'orta')
})
test('don tahmini kendine "güvenilir" demez, yanılabileceğini söyler (site ve Telegram aynı metni kullanır)', () => {
  const guven = (hava) => donHesapla(havaNesnesi(hava), CICEK, null).guven
  const yakin = 'Tahmin yakın saat için; yine de yanılabilir.'
  assert.deepEqual([guven(geceEn(-4)).neden, guven(geceEn(6)).neden], [yakin, yakin]) // don beklenmese de
  assert.equal(guven(geceEn(-1)).neden, `${yakin} Tahmin eşiğe çok yakın (fark 0,3 °C), küçük bir sapma sonucu değiştirir.`)
  assert.equal(guven(geceEn(5, { '2027-04-13T05:00': -8 })).neden, 'En soğuk an yaklaşık 2 gün sonra; ileri günlerde tahmin değişebilir.')
  assert.equal(guven(geceEn(-4)).kisa, 'Tahmin yanılabilir')
  assert.equal(donHesapla(havaNesnesi(geceEn(-4)), { ...CICEK, urun: 'pancar', donem: 'bos' }, null).guven.kisa, 'Bitki yok')
})
test('eksik ya da kısa hava verisi hata verir', () => {
  const gece = geceTarihi()
  assert.throws(() => geceyeKes(havaNesnesi(geceEn(null)), gece), /eksik/)
  const h = havaNesnesi(geceEn(0))
  assert.throws(() => geceyeKes({ ...h, saatler: h.saatler.slice(0, h.simdi + 5) }, gece), /kapsamıyor/)
})
test('gece tarihi Türkiye saatine göre', () => {
  assert.equal(geceTarihi(new Date('2026-04-10T15:00:00Z')), '2026-04-11')
  assert.equal(geceTarihi(new Date('2026-04-10T21:30:00Z')), '2026-04-11') // 00.30
  assert.equal(geceTarihi(new Date('2026-12-31T15:59:00Z')), '2027-01-01')
})

// ---------- Görev ----------
test('riskli tarlaya mesaj gider, tekrar çalışınca gitmez', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], arazi: { cukur: true, fark: -5 } }, { merkez: [37.8, 30.4] }])
  o.hava = (lat) => geceEn(lat === 37.8 ? 6 : -4)
  const r = await calistir()
  assert.equal(r.kod, 200)
  assert.deepEqual([r.govde.toplam, r.govde.gonderildi, r.govde.risk_yok, r.govde.bakilmadi], [2, 1, 1, 0])
  assert.equal(o.giden.length, 1)
  const m = o.giden[0].text
  for (const x of ['-4 °C', '05:00', 'Neden?', 'Ne yapmalı?', '\nTahmin yakın saat için; yine de yanılabilir.\n', 'uyarıları kapat', 'otomatik geldi']) assert.ok(m.includes(x), x)
  assert.ok(!m.includes('çukurdaysa') && !m.includes('TEST') && !m.includes('ikinci kez'))
  assert.doesNotMatch(m, /Güven:|güvenilir/)
  const [k] = await sor("select * from don_uyarilari where durum = 'gonderildi'")
  assert.deepEqual([k.seviye, +k.hava_c, +k.bitki_c, k.deneme, k.en_soguk.slice(11)], ['kritik', -4, -6.5, 1, '05:00'])
  const r2 = await calistir()
  assert.equal(o.giden.length, 1)
  assert.equal(r2.govde.zatenTamam, 2)
  assert.equal((await sor('select * from don_gorevleri where bitti is not null')).length, 2)
})
test('aynı anda çalışan iki görev tek mesaj gönderir', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await Promise.all([calistir(), calistir()])
  assert.equal(o.giden.length, 1)
})
test('uyarıda tarla adı, ürün, dönem ve yer görünür; yer bilinmiyorsa koordinat', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], ad: 'Alt bahçe', il: 'Burdur', ilce: 'Merkez' }, { merkez: [38.1, 30.3], ad: 'Üst bahçe' }])
  await calistir()
  const m = o.giden.map((g) => g.text).join()
  assert.ok(m.includes('🌾 Alt bahçe · Elma · Çiçeklenme · Burdur Merkez'))
  assert.ok(m.includes('🌾 Üst bahçe · Elma · Çiçeklenme · 38.1000, 30.3000'))
  assert.equal(o.yerSorgusu, 0) // görev dış yer servisine sormaz
})
test('otomatik uyarı yalnızca önümüzdeki geceye bakar', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  // Sabah 10.00'dan sonraki soğuk ve ertesi gecenin ağır donu mesaj göndermez
  o.hava = () => geceEn(5, { '2027-04-11T11:00': -9, '2027-04-12T05:00': -9 })
  assert.equal((await calistir()).govde.risk_yok, 1)
  assert.equal(o.giden.length, 0)
  // Sabah 09.00 ve 10.00 geceye dahildir
  for (const s of ['09', '10']) {
    await o.pg.exec('delete from don_uyarilari')
    o.hava = () => geceEn(5, { [`2027-04-11T${s}:00`]: -9 })
    assert.equal((await calistir()).govde.gonderildi, 1, s)
  }
})
test('"otomatik geldi" açıklaması sadece ilk uyarıda; arazi yoksa çukur notu', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await calistir()
  await o.pg.exec('update don_uyarilari set gece = gece - 1')
  await calistir()
  assert.equal(o.giden.length, 2)
  assert.ok(o.giden[0].text.includes('otomatik geldi') && !o.giden[1].text.includes('otomatik geldi'))
  assert.ok(o.giden[1].text.includes('Tarlan çukurdaysa sıcaklık yaklaşık 1 °C daha düşük olabilir.'))
})
test('bir tarladaki hata diğerlerini durdurmaz, ikinci görev hatalıyı tamamlar', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3] }, { merkez: [37.2, 30.3] }, { merkez: [37.3, 30.3] }])
  o.hava = (lat) => geceEn(lat === 37.2 ? null : -4)
  const r = await calistir()
  assert.deepEqual([r.govde.gonderildi, r.govde.hata], [2, 1])
  assert.match((await sor("select hata from don_uyarilari where durum = 'hata'"))[0].hata, /eksik saat/)
  o.hava = () => geceEn(-4)
  assert.equal((await calistir()).govde.gonderildi, 1)
  assert.equal(o.giden.length, 3)
})
test('belirsiz gönderim bir kez daha denenir ve notu taşır, üçüncü kez denenmez', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  const denenen = []
  o.telegram = (g) => { denenen.push(g.text); throw new DOMException('zaman aşımı', 'TimeoutError') }
  assert.equal((await calistir()).govde.belirsiz, 1)
  assert.equal((await calistir()).govde.belirsiz, 1)
  await calistir()
  assert.equal(denenen.length, 2)
  assert.ok(!denenen[0].includes('ikinci kez') && denenen[1].includes('Bu uyarı ikinci kez gelmiş olabilir'))
})
test('gönderim sırasında kesilen görev belirsiz sayılır', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await calistir()
  await o.pg.exec("update don_uyarilari set durum = 'gonderiliyor'")
  await calistir()
  assert.equal(o.giden.length, 1) // hâlâ çalışıyor olabilir, beklenir
  await o.pg.exec("update don_uyarilari set guncellendi = now() - interval '20 minutes'")
  await calistir()
  assert.equal(o.giden.length, 2)
  assert.ok(o.giden[1].text.includes('ikinci kez'))
})
test('Telegram açıkça reddederse hata kaydedilir, sonra notsuz yeniden denenir', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  o.telegram = () => json({ ok: false, description: 'Forbidden: bot was blocked by the user' }, 403)
  assert.equal((await calistir()).govde.hata, 1)
  o.telegram = () => null
  await calistir()
  assert.equal(o.giden.length, 1)
  assert.ok(!o.giden[0].text.includes('ikinci kez'))
})
test('mesaj gitti ama kaydı ilk seferde yazılamadı: kayıt yeniden denenir, mesaj tekrarlanmaz', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  let kaldi = 2
  const db = async (ad, g) => { if (ad === 'don_sonuc' && kaldi-- > 0) throw new Error('bağlantı koptu'); return rpc(ad, g) }
  await donGorevi({ db, bot: BOT, mod: 'canli', sureMs: 60000 })
  await calistir()
  assert.equal(o.giden.length, 1)
})
test('süre yetmezse kalan tarlalar bakılmadı kalır, ikinci görev tamamlar', async () => {
  await ciftciEkle(1, 1, Array.from({ length: 12 }, (_, i) => ({ merkez: [37 + i / 10, 30.3] })))
  o.telegram = () => { ilerlet(1000); return null }
  const ozet = await donGorevi({ db: rpc, bot: BOT, mod: 'canli', sureMs: 900 })
  assert.deepEqual([ozet.gonderildi, ozet.bakilmadi], [5, 7])
  assert.equal((await sor('select 1 from don_uyarilari')).length, 5)
  o.telegram = () => null
  assert.equal((await calistir()).govde.gonderildi, 7)
  assert.equal(o.giden.length, 12)
})
test('profilsiz ve eşiği bilinmeyen ürün değerlendirilemedi olur', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3], profil: { urun: 'yok' } }, { merkez: [37.2, 30.3], profil: { urun: 'diger', urunAdi: 'Ceviz', urunTur: 'agac', donem: 'cicek', donemElle: true, donemTarih: new Date().toISOString() } }])
  assert.equal((await calistir()).govde.degerlendirilemedi, 2)
  assert.equal(o.giden.length, 0)
})
test('test modunda sadece test sohbetine bakılır; test kaydı canlı uyarıyı engellemez', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3] }])
  await ciftciEkle(2, 2, [{ merkez: [37.2, 30.3] }])
  process.env.DON_UYARI_MODU = ''
  assert.equal((await calistir()).govde.toplam, 1)
  assert.deepEqual(o.giden.map((g) => g.chat_id), [1])
  assert.ok(o.giden[0].text.startsWith('🧪 TEST'))
  process.env.DON_UYARI_MODU = 'canli'
  await calistir()
  assert.deepEqual(o.giden.map((g) => g.chat_id).sort(), [1, 1, 2])
})
test('anahtarsız ya da yanlış anahtarlı istek reddedilir', async () => {
  assert.equal((await calistir({})).kod, 401)
  assert.equal((await calistir({ authorization: 'Bearer yanlis' })).kod, 401)
  delete process.env.CRON_SECRET
  assert.equal((await calistir({ authorization: 'Bearer undefined' })).kod, 500)
  process.env.CRON_SECRET = CRON
})
// ---------- Bot ----------
test('komutlar', () => {
  for (const s of ['uyarıları kapat', 'Uyarıları kapat.', 'UYARILARI KAPAT', 'uyarıyı kapatır mısın', 'uyarıları kapatmak istiyorum', 'artık uyarı istemiyorum']) assert.equal(uyariKomutu(s), 'kapat', s)
  for (const s of ['uyarıları aç', 'Uyarıları aç!', 'don uyarılarını açar mısın']) assert.equal(uyariKomutu(s), 'ac', s)
  for (const s of ['uyarıları kapatma', 'uyarıları kapattım mı', 'uyarıları durdurma', 'Bu gece don var mı?', 'uyarı nedir', 'kapat']) assert.equal(uyariKomutu(s), null, s)
})
test('bot: onaysız kayıt yok, onayla açılır, uyarı gelir, kapatınca her şey silinir', async () => {
  const kod = kodla({ lat: 37.7, lon: 30.3 }, CICEK)
  sabitle(7, `📌 Tarla kodu: ${kod}`)
  const [soru] = await botaYaz(7, 'uyarıları aç')
  assert.ok(soru.text.includes('sohbet numaran') && soru.reply_markup.keyboard.length === 2)
  assert.equal((await sor('select 1 from don_aboneleri')).length, 0)
  await botaYaz(7, 'Vazgeç')
  assert.equal((await sor('select 1 from don_aboneleri')).length, 0)
  await botaYaz(7, soru.reply_markup.keyboard[0][0].text)
  assert.equal((await sor('select kod from don_aboneleri'))[0].kod, kod)
  o.giden = []
  await calistir()
  assert.equal(o.giden[0].chat_id, 7)
  assert.ok(o.giden[0].text.includes('çukurdaysa'))
  assert.match((await botaYaz(7, 'uyarıları kapat'))[0].text, /silindi/)
  assert.equal((await sor('select 1 from don_aboneleri')).length + (await sor('select 1 from don_uyarilari')).length, 0)
  o.giden = []
  assert.equal((await calistir()).govde.toplam, 0)
  assert.equal(o.giden.length, 0)
})
test('bot: kuruma bağlı çiftçi kapatınca kurum kaydı kalır, sonra yeniden açabilir', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await botaYaz(1, 'uyarıları kapat')
  assert.equal((await calistir()).govde.toplam, 0)
  assert.equal((await sor('select 1 from tarlalar')).length, 1)
  assert.match((await botaYaz(1, 'uyarıları aç'))[0].text, /açık/)
  assert.equal((await calistir()).govde.gonderildi, 1)
})
test('bot: kurumda da botta da kayıtlı aynı tarlaya tek mesaj', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.70004, 30.30004] }])
  await aboneEkle(1, kodla({ lat: 37.7, lon: 30.3 }, CICEK))
  await calistir()
  assert.equal(o.giden.length, 1)
})
test('bot: yeni tarla bağlanınca kayıt taşınır; sadece konumla açılmaz; test modunda başkası açamaz', async () => {
  const a = kodla({ lat: 37.7, lon: 30.3 }, CICEK), b = kodla({ lat: 38.7, lon: 31.3 }, CICEK)
  await aboneEkle(7, a)
  assert.match((await botaYaz(7, `/start ${b}`))[0].text, /artık bu tarla/)
  assert.equal((await sor('select kod from don_aboneleri'))[0].kod, b)
  sabitle(8, '📌 Konum: 37.70000,30.30000')
  assert.match((await botaYaz(8, 'uyarıları aç'))[0].text, /Ürününü bilmiyorum/)
  sabitle(9, `📌 Tarla kodu: ${a}`)
  process.env.DON_UYARI_MODU = ''
  assert.match((await botaYaz(9, 'uyarıları aç'))[0].text, /deneme aşamasında/)
  assert.equal((await botaYaz(9, '/sohbetno'))[0].text, 'Sohbet numaran: 9')
})
test('bot: eski davranış sürüyor (tarla bağlama, kurum bağlantısı, soru)', async () => {
  await ciftciEkle(1, null, [{ merkez: [37.7, 30.3] }])
  const kod = kodla({ lat: 37.7, lon: 30.3 }, CICEK)
  const [m] = await botaYaz(5, `/start ${kod}_k${await anahtarAl(1)}`)
  assert.ok(m.text.includes('Tarlan kaydedildi') && m.text.endsWith(`📌 Tarla kodu: ${kod}`))
  assert.equal(+(await sor('select telegram_chat from ciftciler'))[0].telegram_chat, 5)
  assert.match((await botaYaz(5, 'Bu gece don var mı?'))[0].text, /-4 °C/)
})
