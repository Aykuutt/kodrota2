// Çiftçinin Telegram sohbet numarası sadece bot tarafından yazılabilir (düzenek: ortak.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CICEK, TOKEN, o, kur, sor, olarak, id, botaYaz, ciftciEkle } from './ortak.mjs'
import { kodla } from '../tarla-site/src/telegramKodu.js'

kur()

// Sitenin eşitlemede yazdığı sütunlar kodun kendisinden okunur: siteye sütun eklenip izin unutulursa test kırılır
const BULUT = readFileSync(new URL('../tarla-site/src/bulut.js', import.meta.url), 'utf8')
const govde = BULUT.match(/from\('ciftciler'\)\.upsert\(\{([\s\S]*?)\}\)/)[1]
const SUTUNLAR = [...govde.matchAll(/(?:^|,)\s*([a-z_]+)\s*(?=:|,|$)/g)].map((m) => m[1])

// PostgREST'in upsert için kurduğu sorgu
const upsert = (sutunlar) => `insert into ciftciler (${sutunlar.join(', ')}) values (${sutunlar.map((_, i) => `$${i + 1}`).join(', ')})
  on conflict (id) do update set ${sutunlar.map((s) => `${s} = excluded.${s}`).join(', ')}`
const DEGER = { id: id(1), ad: 'Yeni ad', soyad: 'S', telefon: '0555', guncellendi: '2027-04-10T10:00:00Z', defter: '[]', uyari_gecmisi: '[]', telegram_token: TOKEN(1) }

test('sitenin kayıt akışı çalışır: ekleme, eşitleme, tarla yazma, silme', async () => {
  assert.deepEqual([...SUTUNLAR].sort(), Object.keys(DEGER).sort())
  await o.pg.query('insert into auth.users(id) values ($1)', [id(1)])
  const yaz = () => olarak('authenticated', upsert(SUTUNLAR), SUTUNLAR.map((s) => DEGER[s]), id(1))
  await yaz()
  await yaz()
  await olarak('authenticated', "insert into tarlalar(id, ciftci_id, noktalar, merkez) values ($1, $2, '[]', '[37.7,30.3]')", [id(1000), id(1)], id(1))
  assert.equal((await sor('select ad from ciftciler'))[0].ad, 'Yeni ad')
  await olarak('authenticated', 'delete from ciftciler where id = $1', [id(1)], id(1))
  assert.equal((await sor('select 1 from tarlalar')).length, 0)
})

test('çiftçi sohbet numarasını ve sunucu sütunlarını ekleyemez, değiştiremez; diğer alanlarını değiştirir', async () => {
  await ciftciEkle(1, null, [])
  await ciftciEkle(2, 22, [])
  for (const s of ['telegram_chat = 22', 'don_uyarisi = false', 'don_ilk_bilgi = now()']) {
    await assert.rejects(olarak('authenticated', `update ciftciler set ${s} where id = $1`, [id(1)], id(1)), /permission denied/, s)
  }
  await o.pg.query('insert into auth.users(id) values ($1)', [id(3)])
  await assert.rejects(olarak('authenticated', upsert(['id', 'telegram_chat']), [id(3), 22], id(3)), /permission denied/)
  await assert.rejects(olarak('authenticated', upsert(['id', 'telegram_chat']), [id(1), 22], id(1)), /permission denied/)
  await olarak('authenticated', "update ciftciler set ad = 'Yeni' where id = $1", [id(1)], id(1))
  await olarak('authenticated', "update ciftciler set ad = 'Başkası' where id = $1", [id(2)], id(1)) // RLS: 0 satır
  assert.deepEqual((await sor('select ad, telegram_chat::int c from ciftciler order by id')).map((x) => [x.ad, x.c]), [['Yeni', null], ['Test', 22]])
})

test('telegram_bagla tarayıcıdan çağrılamaz; bot gizli anahtarla bağlar', async () => {
  await ciftciEkle(1, null, [{ merkez: [37.7, 30.3], ad: 'Alt bahçe', il: 'Bursa', ilce: 'İnegöl' }])
  for (const rol of ['anon', 'authenticated']) {
    await assert.rejects(olarak(rol, 'select telegram_bagla($1, 5)', [TOKEN(1)], id(1)), /permission denied/, rol)
  }
  const kod = kodla({ lat: 37.7, lon: 30.3 }, CICEK)
  const [m] = await botaYaz(5, `/start ${kod}_k${TOKEN(1)}`)
  assert.equal(+(await sor('select telegram_chat c from ciftciler'))[0].c, 5)
  // Tarlanın adı ve yeri kurum kaydından gelir, dış servise sorulmaz
  assert.ok(m.text.includes('Alt bahçe · Elma · Çiçeklenme · İnegöl, Bursa') && !m.text.includes('⚠️'))
  assert.equal(o.yerSorgusu, 0)
  // Bağlantı kurulamadıysa çiftçi bunu öğrenir
  assert.match((await botaYaz(6, `/start ${kod}_k${TOKEN(9)}`))[0].text, /bağlantın kurulamadı/)
})

test('tarayıcı rolleri sunucu tablolarına ve fonksiyonlarına erişemez, RLS sürer', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3] }])
  await ciftciEkle(2, 2, [{ merkez: [37.2, 30.3] }])
  const tablolar = (await sor("select tablename t from pg_tables where schemaname = 'public' and tablename like 'don\\_%'")).map((x) => x.t)
  assert.ok(tablolar.length >= 4)
  assert.equal((await sor("select 1 from pg_tables where schemaname = 'public' and not rowsecurity")).length, 0)
  const acik = await sor(`select p.proname, r.rolname from pg_proc p join pg_namespace n on n.oid = p.pronamespace, pg_roles r
    where n.nspname = 'public' and (p.proname like 'don\\_%' or p.proname = 'telegram_bagla') and r.rolname in ('anon', 'authenticated') and has_function_privilege(r.oid, p.oid, 'execute')`)
  assert.deepEqual(acik, [])
  for (const rol of ['anon', 'authenticated']) {
    for (const t of tablolar) await assert.rejects(olarak(rol, `select * from ${t}`), /permission denied/, `${rol}: ${t}`)
  }
  assert.equal((await olarak('authenticated', 'select * from tarlalar', [], id(1))).length, 1)
})
