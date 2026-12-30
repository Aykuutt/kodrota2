// "Dün gece don vurdu mu?" sorusu, düğme cevapları ve kurumun haftalık özeti (düzenek: ortak.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CICEK, CRON, o, kur, saat, ilerlet, gunSonra, sor, olarak, id, sabitle, calistir, sabahCalistir, dugmeyeBas, botaYaz, ciftciEkle, aboneEkle, geceEn } from './ortak.mjs'
import { kodla } from '../tarla-site/src/telegramKodu.js'
import { donYuzdesi } from '../tarla-site/src/haftalikRapor.js'

kur()

const SABAH = '2027-04-11T06:20:00Z' // 11 Nisan 2027 Pazar, 09.20 (Türkiye)
const kod = (lat) => kodla({ lat, lon: 30.3 }, CICEK)
// Akşam görevi ve ertesi sabahın görevi; dönüş: sabah giden sorular
async function geceyiGecir(sabah = SABAH) {
  await calistir()
  const once = o.giden.length
  saat(sabah)
  await sabahCalistir()
  return o.giden.slice(once)
}
const kayit = async () => (await sor('select cevap, cevap_zamani, sabah_durum from don_uyarilari order by olusturuldu, anahtar'))

test('uyarı giden tarlaya ertesi sabah bir kez sorulur: tarla adı, yer, dünkü tahmin ve üç düğme', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], ad: 'Alt bahçe', il: 'Burdur', ilce: 'Merkez' }])
  const [s, ...diger] = await geceyiGecir()
  assert.equal(diger.length, 0)
  assert.equal(s.chat_id, 1)
  for (const x of ['Dün gece don vurdu mu?', '🌾 Alt bahçe · Elma · Çiçeklenme · Burdur Merkez', 'saat 05:00 civarı -4 °C (bitki seviyesinde yaklaşık -5,5 °C)', 'Cevabın kaydedilir']) assert.ok(s.text.includes(x), x)
  assert.ok(!s.text.includes('TEST'))
  assert.deepEqual(s.reply_markup.inline_keyboard.flat().map((d) => d.text), ['Evet, vurdu', 'Hayır', 'Bilmiyorum'])
  // Cevap gelmezse ne aynı sabah ne sonraki sabahlar tekrar sorulur
  o.hava = () => geceEn(6)
  for (let i = 0; i < 3; i++) {
    assert.equal((await sabahCalistir()).govde.toplam, 0)
    gunSonra(1)
  }
  assert.equal(o.giden.length, 2)
  assert.deepEqual((await sor("select tur, mod from don_gorevleri where tur = 'sabah'"))[0], { tur: 'sabah', mod: 'canli' })
})

test('yalnızca uyarısı kesin gitmiş tarlaya sorulur', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3] }, { merkez: [37.2, 30.3] }, { merkez: [37.3, 30.3] }, { merkez: [37.4, 30.3] }])
  o.hava = (lat) => geceEn(lat === 37.1 ? 6 : lat === 37.2 ? null : -4) // risk yok, hata, iki riskli
  let n = 0
  o.telegram = (g) => { if (g.text.includes('Don uyarısı') && n++ === 0) throw new TypeError('bağlantı koptu'); return null } // biri belirsiz
  const l = await geceyiGecir()
  assert.deepEqual((await sor('select durum from don_uyarilari')).map((x) => x.durum).sort(), ['belirsiz', 'gonderildi', 'hata', 'risk_yok'])
  assert.equal(l.length, 1)
})

test('aynı anda çalışan iki sabah görevi tek soru gönderir; Telegram reddederse yeniden denenmez', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await ciftciEkle(2, 2, [{ merkez: [37.8, 30.3] }])
  await calistir()
  o.telegram = (g) => (g.chat_id === 2 ? new Response('{"ok":false,"description":"Forbidden: bot was blocked by the user"}', { status: 403 }) : null)
  saat(SABAH)
  await Promise.all([sabahCalistir(), sabahCalistir()])
  o.telegram = () => null
  await sabahCalistir()
  assert.equal(o.giden.filter((g) => g.text.includes('vurdu mu')).length, 1)
  assert.deepEqual((await sor('select sabah_durum from don_uyarilari order by anahtar')).map((x) => x.sabah_durum), ['gonderildi', 'hata'])
})

test('cevap ve zamanı o gecenin kaydına yazılır, çiftçi cevabını değiştirebilir', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }, { merkez: [37.9, 30.3] }])
  const [a, b] = await geceyiGecir()
  assert.equal(await dugmeyeBas(a, 'Evet, vurdu'), 'Kaydettim: Evet, vurdu')
  assert.equal(await dugmeyeBas(b, 'Bilmiyorum'), 'Kaydettim: Bilmiyorum')
  const [ilk] = await sor("select cevap_zamani z from don_uyarilari where cevap = 'vurdu'")
  assert.equal(+new Date(ilk.z), +new Date(SABAH))
  assert.match(a.text, /✅ Cevabın: Evet, vurdu\nDeğiştirmek istersen/)

  ilerlet(2 * 36e5)
  await dugmeyeBas(a, 'Evet, vurdu') // aynı düğme: ilk cevabın zamanı kalır
  assert.equal(+new Date((await sor("select cevap_zamani z from don_uyarilari where cevap = 'vurdu'"))[0].z), +new Date(SABAH))
  await dugmeyeBas(a, 'Hayır')
  const r = (await sor("select cevap, cevap_zamani z from don_uyarilari where cevap <> 'bilmiyor'"))
  assert.deepEqual([r.length, r[0].cevap, +new Date(r[0].z)], [1, 'vurmadi', +new Date(SABAH) + 2 * 36e5])
  assert.equal(a.text.match(/Cevabın:/g).length, 1) // eski cevap satırı üst üste binmez
  assert.ok(a.text.includes('Cevabın: Hayır') && a.reply_markup.inline_keyboard.flat().length === 3)
  // Telegram mesajın içeriğini artık vermiyorsa da cevap kaydedilir
  await dugmeyeBas(a, 'Evet, vurdu', { okunur: false })
  assert.equal((await sor("select 1 from don_uyarilari where cevap = 'vurdu'")).length, 1)
})

test('başka sohbetten, sorulmamış ya da uydurma kayda cevap kabul edilmez', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await ciftciEkle(2, 2, [{ merkez: [37.8, 30.3] }])
  const l = await geceyiGecir()
  const birinci = l.find((g) => g.chat_id === 1)
  assert.match(await dugmeyeBas(birinci, 'Evet, vurdu', { chat: 2 }), /kaydedemedim/)
  assert.deepEqual((await kayit()).map((x) => x.cevap), [null, null])
  await o.pg.exec('update don_uyarilari set sabah_durum = null, sabah_zamani = null')
  assert.match(await dugmeyeBas(birinci, 'Evet, vurdu'), /kaydedemedim/)
  birinci.reply_markup.inline_keyboard[0][0].callback_data = "don:x' or 1=1:vurdu"
  assert.equal(await dugmeyeBas(birinci, 'Evet, vurdu'), undefined) // sessizce kapanır, düğme "yükleniyor" kalmaz
  assert.deepEqual((await kayit()).map((x) => x.cevap), [null, null])
})

test('"uyarıları kapat" diyene sorulmaz; cevapları da silinir', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await aboneEkle(2, kod(37.9), 'Burdur Merkez')
  await aboneEkle(3, kod(38.1))
  await calistir()
  assert.equal(o.giden.length, 3)
  await botaYaz(3, 'uyarıları kapat') // sorudan önce
  saat(SABAH)
  const once = o.giden.length
  await sabahCalistir()
  const l = o.giden.slice(once)
  assert.deepEqual(l.map((g) => g.chat_id).sort(), [1, 2])
  for (const g of l) await dugmeyeBas(g, 'Evet, vurdu')
  assert.equal((await sor('select 1 from don_uyarilari where cevap is not null')).length, 2)
  assert.match((await botaYaz(1, 'uyarıları kapat'))[0].text, /cevapların silindi/)
  assert.match((await botaYaz(2, 'uyarıları kapat'))[0].text, /cevapların sunucudan silindi/)
  assert.equal((await sor('select 1 from don_uyarilari')).length, 0)
  assert.match(await dugmeyeBas(l[0], 'Hayır'), /kaydı artık yok/)
  assert.equal((await sor('select 1 from don_uyarilari')).length, 0)
})

test('kapatma soru listesi okunduktan sonra gelirse de sorulmaz; Telegram değişmişse eski sohbete sorulmaz', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await ciftciEkle(2, 2, [{ merkez: [37.8, 30.3] }])
  await calistir()
  const kimlik = (await sor("select id from don_uyarilari where anahtar like '1:%'"))[0].id
  await o.pg.exec('update ciftciler set don_uyarisi = false where telegram_chat = 1')
  assert.equal((await olarak('service_role', 'select don_sabah_sahiplen($1) v', [kimlik]))[0].v, false)
  await o.pg.exec('update ciftciler set telegram_chat = 22 where telegram_chat = 2')
  saat(SABAH)
  assert.equal((await sabahCalistir()).govde.toplam, 0)
})

test('test modunda yalnızca test sohbetine gider ve "🧪 TEST" yazar; canlı uyarılara sorulmaz', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await ciftciEkle(2, 2, [{ merkez: [37.8, 30.3] }])
  await calistir() // canlı: iki uyarı
  process.env.DON_UYARI_MODU = ''
  await calistir() // test: sadece sohbet 1
  assert.equal(o.giden.length, 3)
  saat(SABAH)
  assert.deepEqual([(await sabahCalistir()).govde.toplam, o.giden.length], [1, 4])
  assert.ok(o.giden[3].chat_id === 1 && o.giden[3].text.startsWith('🧪 TEST\n🌅'))
  assert.deepEqual((await sor('select mod from don_uyarilari where sabah_durum is not null')).map((x) => x.mod), ['test'])
})

test('webhook düğme cevaplarını almıyorsa soru gönderilmez, düzelince aynı sabah gönderilir', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await calistir()
  saat(SABAH)
  o.webhook = ['message']
  const r = await sabahCalistir()
  assert.equal(r.kod, 500)
  assert.match(r.govde.hata, /webhook-ayarla/)
  assert.deepEqual([o.giden.length, (await kayit())[0].sabah_durum], [1, null])
  o.webhook = ['message', 'callback_query']
  assert.equal((await sabahCalistir()).govde.soruldu, 1)
})

test("09.00'dan önce ve anahtarsız çalışmaz", async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await calistir()
  saat('2027-04-11T05:30:00Z') // 08.30
  assert.equal((await sabahCalistir()).kod, 500)
  saat(SABAH)
  for (const b of [{}, { authorization: 'Bearer yanlis' }, { authorization: CRON }]) assert.equal((await sabahCalistir(b)).kod, 401)
  assert.equal(o.giden.length, 1)
})

test('elle yazılan "evet" sabah sorusunu beklerken dönem sorusuna sayılmaz, düğme istenir', async () => {
  saat('2027-01-20T15:10:00Z')
  const tarla = kodla({ lat: 39.9, lon: 41.27 }, { ...CICEK, donemElle: true, donemTarih: '2027-01-01T12:00:00Z' })
  await aboneEkle(1, tarla)
  sabitle(1, `📍 Yer: Yakutiye, Erzurum\n📌 Tarla kodu: ${tarla}`)
  const [soru] = await geceyiGecir('2027-01-21T06:20:00Z') // akşam hem uyarı hem dönem sorusu gitti
  for (const x of ['evet', 'Evet vurdu', 'HAYIR', 'bilmiyorum']) assert.match((await botaYaz(1, x))[0].text, /altındaki düğmelerden/, x)
  assert.equal((await sor('select cevap from don_donem_sorulari'))[0].cevap, null)
  assert.match((await botaYaz(1, 'Hayır, yarın tarlayı sulayayım mı?'))[0].text, /Sulama/) // soru, cevap değil
  await dugmeyeBas(soru, 'Hayır')
  // Sabah sorusu cevaplanınca "evet" yine dönem sorusunun cevabıdır; dönem düğmesi her zaman çalışır
  assert.match((await botaYaz(1, 'evet'))[0].text, /"Çiçeklenme" dönemiyle devam/)
})

// ---------- Kurumun haftalık özeti ----------
const ozet = async (uid, bas = '2027-04-05', bit = '2027-04-11') => (await olarak('authenticated', 'select kurum_don_ozeti($1, $2) v', [bas, bit], uid))[0].v
async function kurumKur(uye, kurum) {
  await o.pg.query('insert into auth.users(id) values ($1)', [id(uye)])
  if (kurum !== 999) await o.pg.query("insert into kurumlar(id, ad, davet_kodu) values ($1, 'Başka Kurum', 'TA-BASKA')", [id(kurum)])
  await o.pg.query('insert into kurum_uyeleri(kurum_id, kullanici_id) values ($1, $2)', [id(kurum), id(uye)])
}

test('haftalık özet: sadece kendi kurumu, sadece canlı kayıtlar, sadece sayılar', async () => {
  await kurumKur(50, 999)
  await kurumKur(51, 998)
  await ciftciEkle(1, 1, [37.1, 37.2, 37.3, 37.4].map((lat) => ({ merkez: [lat, 30.3] })))
  await aboneEkle(9, kod(38.1)) // kurumsuz: hiçbir kurumun özetine girmez
  const l = await geceyiGecir()
  const benim = l.filter((g) => g.chat_id === 1)
  for (const [i, c] of ['Evet, vurdu', 'Hayır', 'Bilmiyorum'].entries()) await dugmeyeBas(benim[i], c)
  // Test modundaki aynı uyarı ve cevap sayılmaz
  process.env.DON_UYARI_MODU = ''
  saat('2027-04-10T15:10:00Z')
  const [t] = await geceyiGecir()
  await dugmeyeBas(t, 'Evet, vurdu')

  assert.deepEqual(await ozet(id(50)), { gonderilen: 4, sorulan: 4, cevap: 3, vurdu: 1, vurmadi: 1, bilmiyor: 1 })
  const bos = { gonderilen: 0, sorulan: 0, cevap: 0, vurdu: 0, vurmadi: 0, bilmiyor: 0 }
  assert.deepEqual(await ozet(id(50), '2027-04-12', '2027-04-18'), bos)
  assert.deepEqual(await ozet(id(51)), bos) // başka kurum
  assert.deepEqual(await ozet(id(1)), bos) // çiftçinin kendisi
  await assert.rejects(olarak('anon', "select kurum_don_ozeti('2027-04-05', '2027-04-11')"), /permission denied/)
  for (const uid of [id(50), id(1)]) await assert.rejects(olarak('authenticated', 'select * from don_uyarilari', [], uid), /permission denied/)
})

test('cevap azsa yüzde yazılmaz', () => {
  assert.equal(donYuzdesi({ vurdu: 20, vurmadi: 9 }), null)
  assert.equal(donYuzdesi({ vurdu: 20, vurmadi: 10 }), 67)
  assert.equal(donYuzdesi({ vurdu: 0, vurmadi: 0 }), null)
})
