// Telegram bağlama anahtarı: kurum göremez, tek kullanımlık, 15 dakika geçerli (sema.sql telegram_anahtarlari; düzenek: ortak.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CICEK, o, kur, ilerlet, sor, olarak, id, botaYaz, ciftciEkle, anahtarAl, semaCalistir, calistir } from './ortak.mjs'
import { kodla } from '../tarla-site/src/telegramKodu.js'
import { adresBul } from '../tarla-site/src/hesap.js'

kur()

const KOD = kodla({ lat: 37.7, lon: 30.3 }, CICEK)
const TARLA = [{ merkez: [37.7, 30.3], ad: 'Alt bahçe' }]
const OLMADI = /bağlantın kurulamadı/
const ac = async (chat, anahtar) => (await botaYaz(chat, `/start ${KOD}_k${anahtar}`))[0].text // çiftçi botu linkle açar
const sohbet = async (n) => (await sor('select telegram_chat::int c from ciftciler where id = $1', [id(n)]))[0].c
const uye = async (n, rol) => {
  await o.pg.query('insert into auth.users(id) values ($1)', [id(n)])
  await o.pg.query('insert into kurum_uyeleri(kurum_id, kullanici_id, rol) values ($1, $2, $3)', [id(999), id(n), rol])
}

test('çiftçi normal şekilde bağlanır; sunucuda anahtarın kendisi durmaz', async () => {
  await ciftciEkle(1, null, TARLA)
  const k = await anahtarAl(1)
  assert.match(k, /^[a-z0-9]{32}$/)
  assert.ok(!JSON.stringify(await sor('select * from telegram_anahtarlari')).includes(k))
  const m = await ac(5, k)
  assert.ok(m.includes('Alt bahçe') && !m.includes('⚠️'), m)
  assert.equal(await sohbet(1), 5)
})

test('kullanılmış anahtarla başka sohbet bağlanamaz; aynı sohbet yeniden dokunursa bağlı kalır', async () => {
  await ciftciEkle(1, null, TARLA)
  const k = await anahtarAl(1)
  await ac(5, k)
  assert.match(await ac(6, k), OLMADI)
  assert.equal(await sohbet(1), 5)
  assert.doesNotMatch(await ac(5, k), OLMADI)
  assert.equal(await sohbet(1), 5)
})

test('anahtar 15 dakika geçerlidir', async () => {
  await ciftciEkle(1, null, TARLA)
  const eski = await anahtarAl(1)
  ilerlet(15 * 6e4 + 1000)
  assert.match(await ac(5, eski), OLMADI)
  assert.equal(await sohbet(1), null)
  const yeni = await anahtarAl(1)
  ilerlet(14 * 6e4)
  assert.doesNotMatch(await ac(5, yeni), OLMADI)
  assert.equal(await sohbet(1), 5)
})

test('her basışta yeni anahtar üretilir, önceki geçersiz olur; telefon değişince yeni sohbet bağlanır', async () => {
  await ciftciEkle(1, 5, TARLA)
  const ilk = await anahtarAl(1), ikinci = await anahtarAl(1)
  assert.notEqual(ilk, ikinci)
  assert.equal((await sor('select 1 from telegram_anahtarlari')).length, 1)
  assert.match(await ac(6, ilk), OLMADI)
  assert.equal(await sohbet(1), 5)
  assert.doesNotMatch(await ac(6, ikinci), OLMADI)
  assert.equal(await sohbet(1), 6)
})

test('kurum yöneticisi, mühendis, başka çiftçi ve ziyaretçi anahtarı okuyamaz, değiştiremez, kullanamaz', async () => {
  await ciftciEkle(1, 1, TARLA)
  await ciftciEkle(2, 2, TARLA)
  await uye(50, 'yonetici')
  await uye(51, 'muhendis')
  const k = await anahtarAl(1)
  const [{ ozet }] = await sor('select ozet from telegram_anahtarlari')
  for (const [kim, rol, uid] of [['yönetici', 'authenticated', id(50)], ['mühendis', 'authenticated', id(51)], ['başka çiftçi', 'authenticated', id(2)], ['ziyaretçi', 'anon', '']]) {
    for (const q of ['select * from telegram_anahtarlari', 'select count(*) from telegram_anahtarlari', 'update telegram_anahtarlari set bitis = now()',
      'delete from telegram_anahtarlari', `insert into telegram_anahtarlari values ('${id(1)}', 'x', now())`, `select telegram_bagla('${k}', 66)`]) {
      await assert.rejects(olarak(rol, q, [], uid), /permission denied/, `${kim}: ${q}`)
    }
    await assert.rejects(olarak(rol, 'select telegram_token from ciftciler', [], uid), /does not exist/, kim)
    // Görebildiği satırların hiçbirinde anahtar ya da özeti geçmez
    const gorulen = JSON.stringify([await olarak(rol, 'select * from ciftciler', [], uid), await olarak(rol, 'select * from tarlalar', [], uid)])
    assert.ok(!gorulen.includes(k) && !gorulen.includes(ozet), kim)
  }
  // Kurum üyesi çiftçinin kaydını hâlâ görür, ama kendine anahtar üretemez
  assert.equal((await olarak('authenticated', 'select * from ciftciler', [], id(50))).length, 2)
  for (const n of [50, 51]) assert.equal(await anahtarAl(n), null)
  await assert.rejects(olarak('anon', 'select telegram_anahtari_al()'), /permission denied/)
  // Başka çiftçinin aldığı anahtar sadece kendi kaydını bağlar; birincinin anahtarı bozulmaz
  await ac(7, await anahtarAl(2))
  assert.deepEqual([await sohbet(1), await sohbet(2)], [1, 7])
  await ac(8, k)
  assert.equal(await sohbet(1), 8)
})

test('eski veritabanından geçiş: eski anahtarlar geçersiz, bağlı sohbetler ve uyarılar sürer, sema.sql tekrar çalışır', async () => {
  await ciftciEkle(1, 1, TARLA)
  await ciftciEkle(2, null, [{ merkez: [37.9, 30.3] }])
  await o.pg.exec("alter table ciftciler add column telegram_token text unique; grant insert (telegram_token), update (telegram_token) on ciftciler to authenticated")
  await o.pg.exec("update ciftciler set telegram_token = 'eskianahtar' || right(id::text, 1)") // 12 karakter
  await semaCalistir()
  await semaCalistir()
  assert.equal((await sor("select 1 from information_schema.columns where column_name = 'telegram_token'")).length, 0)
  for (const n of [1, 2]) assert.match(await ac(9, `eskianahtar${n}`), OLMADI)
  assert.deepEqual([await sohbet(1), await sohbet(2)], [1, null])
  o.giden.length = 0
  await calistir()
  assert.deepEqual(o.giden.map((g) => g.chat_id), [1])
  // Yeni anahtar, sema.sql bir kez daha çalıştırılsa da geçerli kalır
  const k = await anahtarAl(2)
  await semaCalistir()
  assert.doesNotMatch(await ac(9, k), OLMADI)
  assert.equal(await sohbet(2), 9)
})

test('çiftçi kurumdan ayrılınca anahtarı da silinir', async () => {
  await ciftciEkle(1, null, TARLA)
  const k = await anahtarAl(1)
  await olarak('authenticated', 'delete from ciftciler where id = $1', [id(1)], id(1))
  assert.equal((await sor('select 1 from telegram_anahtarlari')).length, 0)
  assert.match(await ac(5, k), OLMADI)
  assert.equal(await anahtarAl(1), null)
})

test('yer adı için bot da site de yaklaşık konum gönderir; onay metni bunu söyler', async () => {
  const kod = kodla({ lat: 37.7786, lon: 30.3512 }, CICEK)
  await botaYaz(5, `/start ${kod}`)
  assert.deepEqual(o.yerKonumu, ['37.779', '30.351'])
  o.yerKonumu = null
  assert.equal((await adresBul(37.778591234, 30.351202345)).il, 'Burdur')
  assert.deepEqual(o.yerKonumu, ['37.779', '30.351'])
  assert.match((await botaYaz(5, 'uyarıları aç'))[0].text, /yaklaşık konumu.*OpenStreetMap/)
})

test("Open-Meteo'ya sadece konum gider: ad, telefon ve sohbet numarası gitmez; onay metni bunu söyler", async (t) => {
  await ciftciEkle(1, 987654321, TARLA)
  const fetch = t.mock.method(globalThis, 'fetch')
  await calistir() // akşam görevi
  await botaYaz(5, `/start ${KOD}`)
  await botaYaz(5, 'Bu gece don var mı?')
  const istekler = fetch.mock.calls.map((c) => c.arguments).filter(([u]) => new URL(u).host.endsWith('open-meteo.com'))
  assert.equal(istekler.length, 2)
  for (const [u, secenek] of istekler) {
    assert.deepEqual([...new URL(u).searchParams.keys()].sort(), ['current', 'forecast_days', 'hourly', 'latitude', 'longitude', 'past_days', 'timezone'])
    assert.equal(secenek, undefined) // ek başlık ya da gövde de yok
  }
  const onay = (await botaYaz(5, 'uyarıları aç'))[0].text
  assert.match(onay, /tarlanın konumu Open-Meteo'ya gönderilir; adın, telefonun ve sohbet numaran gitmez/)
  assert.match(onay, /Uyarı gelmemesi don olmayacağı anlamına gelmez, özellikle ovada\./)
})
