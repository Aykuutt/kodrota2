// Otomatik don uyarısı testleri:  cd testler && npm ci && npm test
// Veritabanı gerçek Postgres'tir (PGlite, bellekte) ve supabase/sema.sql'in tamamı çalıştırılır.
// Hava verisi ve Telegram taklittir: buradaki sıcaklıklar sadece kodu sınamak içindir, ölçüm değildir.
import { test, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const BOT = '123456789:TESTtestTESTtestTESTtest', CRON = 'test-cron-anahtari-123'
Object.assign(process.env, {
  TELEGRAM_BOT_TOKEN: BOT, VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_ANON_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test', CRON_SECRET: CRON, DON_UYARI_MODU: 'canli', TEST_CHAT_ID: '1',
})
const { default: gorevAdresi } = await import('../api/don-uyarisi.mjs')
const { default: botAdresi, gizliAnahtar } = await import('../api/telegram.mjs')
const { geceTarihi, geceyeKes, donGorevi } = await import('../sunucu/don-gorevi.mjs')
const { uyariKomutu } = await import('../sunucu/don-abonelik.mjs')
const { rpc } = await import('../sunucu/supabase.mjs')
const { donHesapla } = await import('../tarla-site/src/risk.js')
const { kodla } = await import('../tarla-site/src/telegramKodu.js')

const SEMA = readFileSync(new URL('../supabase/sema.sql', import.meta.url), 'utf8')
const CICEK = { urun: 'elma', donem: 'cicek', donemElle: true, sulama: 'damla', ekipman: 'yok', sonSulama: '' }
const UYKU = { ...CICEK, donem: 'uyku' }
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

let pg, giden, sabit, telegram, sicaklik
// Test günün hangi saatinde çalışırsa çalışsın "şimdi" = gecenin başladığı akşam 18.00
const tarihler = () => {
  const gece = geceTarihi()
  return { gece, aksam: new Date(Date.parse(gece + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10) }
}
// Açık ve rüzgârsız: kural 1,5 °C düşer. en: gece 05.00 sıcaklığı, sonraki: ileri gecelerin 05.00 sıcaklığı
function havaCevabi(en, { bosluk = false, sonraki = 10 } = {}) {
  const { aksam, gece } = tarihler()
  const t0 = Date.parse(aksam + 'T00:00:00Z') - 2 * 864e5
  const time = Array.from({ length: 7 * 24 }, (_, i) => new Date(t0 + i * 36e5).toISOString().slice(0, 16))
  const temperature_2m = time.map((t) => {
    if (t === `${gece}T05:00`) return bosluk ? null : en
    return t > `${gece}T10:00` && t.endsWith('05:00') ? sonraki : 8
  })
  const h = (v) => time.map(() => v)
  return {
    elevation: 900, current: { time: `${aksam}T18:15`, temperature_2m: 8 },
    hourly: { time, temperature_2m, relative_humidity_2m: h(50), cloud_cover: h(0), wind_speed_10m: h(2), precipitation: h(0), precipitation_probability: h(0), soil_moisture_3_to_9cm: h(0.3), et0_fao_evapotranspiration: h(0) },
  }
}
const havaNesnesi = (...a) => {
  const { hourly: h, current } = havaCevabi(...a)
  const saatler = h.time.map((t, i) => ({ t, sicaklik: h.temperature_2m[i], bulut: 0, ruzgar: 2, nem: 50, yagis: 0 }))
  return { saatler, simdi: saatler.findIndex((s) => s.t === current.time.slice(0, 13) + ':00') }
}
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } })

globalThis.fetch = async (adres, secenek = {}) => {
  const u = new URL(adres)
  if (u.host === 'db.test') {
    assert.ok(!secenek.headers.Authorization, 'yeni Supabase anahtarları Authorization ile gönderilmez')
    const rol = secenek.headers.apikey === 'sb_secret_test' ? 'service_role' : 'anon'
    const govde = JSON.parse(secenek.body), ad = u.pathname.split('/').pop(), k = Object.keys(govde)
    return pg.transaction(async (tx) => {
      await tx.exec(`set local role ${rol}`)
      const r = await tx.query(`select ${ad}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) v`, k.map((x) => govde[x]))
      return json(r.rows[0]?.v ?? null)
    })
  }
  if (u.host === 'api.telegram.org') {
    const y = u.pathname.split('/').pop(), g = JSON.parse(secenek.body)
    if (y === 'getChat') return json({ ok: true, result: { pinned_message: sabit[g.chat_id] && { from: { is_bot: true }, text: sabit[g.chat_id] } } })
    if (y === 'sendMessage') {
      const c = await telegram(g)
      if (c) return c
      giden.push(g)
      return json({ ok: true, result: { message_id: giden.length } })
    }
    return json({ ok: true, result: true })
  }
  assert.equal(u.host, 'api.open-meteo.com')
  return json(sicaklik(+u.searchParams.get('latitude')))
}

const cevap = () => ({ setHeader() {}, status(k) { this.kod = k; return this }, json(v) { this.govde = v; return this }, end() { return this } })
async function calistir(basliklar = { authorization: `Bearer ${CRON}` }) {
  const r = cevap()
  await gorevAdresi({ method: 'GET', headers: basliklar }, r)
  return r
}
async function botaYaz(chat, text) {
  const once = giden.length
  await botAdresi({ method: 'POST', headers: { 'x-telegram-bot-api-secret-token': gizliAnahtar(BOT) }, body: { message: { chat: { id: chat, type: 'private' }, from: { first_name: 'Test' }, text } } }, cevap())
  return giden.slice(once)
}
const sor = async (q, p) => (await pg.query(q, p)).rows
const TOKEN = (n) => String(n).padStart(12, 'a')
async function ciftciEkle(n, chat, tarlalar) {
  await pg.query('insert into auth.users(id) values ($1)', [id(n)])
  await pg.query("insert into ciftciler(id, ad, telefon, telegram_chat, telegram_token) values ($1, 'Test', '0555', $2, $3)", [id(n), chat, TOKEN(n)])
  await pg.query('insert into baglantilar(ciftci_id, kurum_id) values ($1, $2)', [id(n), id(999)])
  for (const [i, t] of tarlalar.entries()) {
    await pg.query("insert into tarlalar(id, ciftci_id, ad, noktalar, merkez, profil, uydu) values ($1,$2,$3,'[]',$4,$5,$6)",
      [id(n * 1000 + i), id(n), `Tarla ${n}-${i}`, t.merkez, t.profil ?? CICEK, t.arazi ? { arazi: t.arazi } : null])
  }
}

before(async () => {
  pg = new PGlite()
  // Supabase'in hazır gelen parçalarının en küçük karşılığı
  await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`)
  await pg.exec(SEMA)
  await pg.exec(SEMA) // tekrar çalıştırmak güvenli olmalı
})
beforeEach(async () => {
  giden = []; sabit = {}; telegram = () => null; sicaklik = () => havaCevabi(-4)
  process.env.DON_UYARI_MODU = 'canli'
  await pg.exec(`truncate auth.users, kurumlar, don_aboneleri, don_gorevleri, don_uyarilari cascade;
    insert into kurumlar(id, ad, davet_kodu) values ('${id(999)}', 'Test Kurum', 'TA-TEST')`)
})

// ---------- Saatleri kısaltma ----------
test('kısaltınca "şimdi" aynı saatte kalır, hesap ve güven bu geceye göredir', () => {
  const { gece } = tarihler()
  const tam = havaNesnesi(-4), kisa = geceyeKes(tam, gece)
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
  const { gece } = tarihler()
  const tam = havaNesnesi(5, { sonraki: -8 })
  assert.equal(donHesapla(tam, CICEK, null).seviye, 'kritik')
  assert.equal(donHesapla(geceyeKes(tam, gece), CICEK, null).seviye, 'dusuk')
  const kisa = donHesapla(geceyeKes(havaNesnesi(-4, { sonraki: -8 }), gece), CICEK, null)
  assert.equal(kisa.hesap[0].deger, -4)
  assert.equal(kisa.guven.seviye, 'yuksek')
})
test('eşiğe 1 °C\'den yakın gecede güven bir basamak düşer', () => {
  const r = donHesapla(geceyeKes(havaNesnesi(-1), tarihler().gece), CICEK, null) // bitki -2,5; eşik -2,2
  assert.equal(r.seviye, 'yuksek')
  assert.equal(r.guven.seviye, 'orta')
})
test('eksik ya da kısa hava verisi hata verir', () => {
  const { gece } = tarihler()
  assert.throws(() => geceyeKes(havaNesnesi(0, { bosluk: true }), gece), /eksik/)
  const h = havaNesnesi(0)
  assert.throws(() => geceyeKes({ ...h, saatler: h.saatler.slice(0, h.simdi + 5) }, gece), /kapsamıyor/)
})
test('gece tarihi Türkiye saatine göre', () => {
  assert.equal(geceTarihi(new Date('2026-04-10T15:00:00Z')), '2026-04-11')
  assert.equal(geceTarihi(new Date('2026-04-10T21:30:00Z')), '2026-04-11') // 00.30
  assert.equal(geceTarihi(new Date('2026-12-31T15:59:00Z')), '2027-01-01')
})

// ---------- Görev ----------
test('riskli tarlaya mesaj gider, tekrar çalışınca gitmez', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], arazi: { cukur: true, fark: -5 } }, { merkez: [37.8, 30.4], profil: UYKU }])
  const r = await calistir()
  assert.equal(r.kod, 200)
  assert.deepEqual([r.govde.toplam, r.govde.gonderildi, r.govde.risk_yok, r.govde.bakilmadi], [2, 1, 1, 0])
  assert.equal(giden.length, 1)
  const m = giden[0].text
  for (const x of ['-4 °C', '05:00', 'Neden?', 'Ne yapmalı?', 'Güven: Yüksek', 'uyarıları kapat', 'otomatik geldi']) assert.ok(m.includes(x), x)
  assert.ok(!m.includes('çukurdaysa') && !m.includes('TEST') && !m.includes('ikinci kez'))
  const [k] = await sor("select * from don_uyarilari where durum = 'gonderildi'")
  assert.deepEqual([k.seviye, +k.hava_c, +k.bitki_c, k.deneme, k.en_soguk.slice(11)], ['kritik', -4, -6.5, 1, '05:00'])
  const r2 = await calistir()
  assert.equal(giden.length, 1)
  assert.equal(r2.govde.zatenTamam, 2)
  assert.equal((await sor('select * from don_gorevleri where bitti is not null')).length, 2)
})
test('aynı anda çalışan iki görev tek mesaj gönderir', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await Promise.all([calistir(), calistir()])
  assert.equal(giden.length, 1)
})
test('"otomatik geldi" açıklaması sadece ilk uyarıda; arazi yoksa çukur notu', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await calistir()
  await pg.exec('update don_uyarilari set gece = gece - 1')
  await calistir()
  assert.equal(giden.length, 2)
  assert.ok(giden[0].text.includes('otomatik geldi') && !giden[1].text.includes('otomatik geldi'))
  assert.ok(giden[1].text.includes('Tarlan çukurdaysa sıcaklık yaklaşık 1 °C daha düşük olabilir.'))
})
test('bir tarladaki hata diğerlerini durdurmaz, ikinci görev hatalıyı tamamlar', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3] }, { merkez: [37.2, 30.3] }, { merkez: [37.3, 30.3] }])
  sicaklik = (lat) => havaCevabi(-4, { bosluk: lat === 37.2 })
  const r = await calistir()
  assert.deepEqual([r.govde.gonderildi, r.govde.hata], [2, 1])
  assert.match((await sor("select hata from don_uyarilari where durum = 'hata'"))[0].hata, /eksik saat/)
  sicaklik = () => havaCevabi(-4)
  assert.equal((await calistir()).govde.gonderildi, 1)
  assert.equal(giden.length, 3)
})
test('belirsiz gönderim bir kez daha denenir ve notu taşır, üçüncü kez denenmez', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  const denenen = []
  telegram = (g) => { denenen.push(g.text); throw new DOMException('zaman aşımı', 'TimeoutError') }
  assert.equal((await calistir()).govde.belirsiz, 1)
  assert.equal((await calistir()).govde.belirsiz, 1)
  await calistir()
  assert.equal(denenen.length, 2)
  assert.ok(!denenen[0].includes('ikinci kez') && denenen[1].includes('Bu uyarı ikinci kez gelmiş olabilir'))
})
test('gönderim sırasında kesilen görev belirsiz sayılır', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  await calistir()
  await pg.exec("update don_uyarilari set durum = 'gonderiliyor'")
  await calistir()
  assert.equal(giden.length, 1) // hâlâ çalışıyor olabilir, beklenir
  await pg.exec("update don_uyarilari set guncellendi = now() - interval '20 minutes'")
  await calistir()
  assert.equal(giden.length, 2)
  assert.ok(giden[1].text.includes('ikinci kez'))
})
test('Telegram açıkça reddederse hata kaydedilir, sonra notsuz yeniden denenir', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  telegram = () => json({ ok: false, description: 'Forbidden: bot was blocked by the user' }, 403)
  assert.equal((await calistir()).govde.hata, 1)
  telegram = () => null
  await calistir()
  assert.equal(giden.length, 1)
  assert.ok(!giden[0].text.includes('ikinci kez'))
})
test('mesaj gitti ama kaydı ilk seferde yazılamadı: kayıt yeniden denenir, mesaj tekrarlanmaz', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3] }])
  let kaldi = 2
  const db = async (ad, g) => { if (ad === 'don_sonuc' && kaldi-- > 0) throw new Error('bağlantı koptu'); return rpc(ad, g) }
  await donGorevi({ db, bot: BOT, mod: 'canli', sureMs: 60000 })
  await calistir()
  assert.equal(giden.length, 1)
})
test('süre yetmezse kalan tarlalar bakılmadı kalır, ikinci görev tamamlar', async () => {
  await ciftciEkle(1, 1, Array.from({ length: 12 }, (_, i) => ({ merkez: [37 + i / 10, 30.3] })))
  telegram = async () => { await new Promise((r) => setTimeout(r, 1000)); return null }
  const o = await donGorevi({ db: rpc, bot: BOT, mod: 'canli', sureMs: 900 })
  assert.deepEqual([o.gonderildi, o.bakilmadi], [5, 7])
  assert.equal((await sor('select 1 from don_uyarilari')).length, 5)
  telegram = () => null
  assert.equal((await calistir()).govde.gonderildi, 7)
  assert.equal(giden.length, 12)
})
test('profilsiz ve eşiği bilinmeyen ürün değerlendirilemedi olur', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3], profil: { urun: 'yok' } }, { merkez: [37.2, 30.3], profil: { urun: 'diger', urunAdi: 'Ceviz', urunTur: 'agac', donem: 'cicek' } }])
  assert.equal((await calistir()).govde.degerlendirilemedi, 2)
  assert.equal(giden.length, 0)
})
test('test modunda sadece test sohbetine bakılır; test kaydı canlı uyarıyı engellemez', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3] }])
  await ciftciEkle(2, 2, [{ merkez: [37.2, 30.3] }])
  process.env.DON_UYARI_MODU = ''
  assert.equal((await calistir()).govde.toplam, 1)
  assert.deepEqual(giden.map((g) => g.chat_id), [1])
  assert.ok(giden[0].text.startsWith('🧪 TEST'))
  process.env.DON_UYARI_MODU = 'canli'
  await calistir()
  assert.deepEqual(giden.map((g) => g.chat_id).sort(), [1, 1, 2])
})
test('anahtarsız ya da yanlış anahtarlı istek reddedilir', async () => {
  assert.equal((await calistir({})).kod, 401)
  assert.equal((await calistir({ authorization: 'Bearer yanlis' })).kod, 401)
  delete process.env.CRON_SECRET
  assert.equal((await calistir({ authorization: 'Bearer undefined' })).kod, 500)
  process.env.CRON_SECRET = CRON
})
test('tarayıcı rolleri yeni tablo ve fonksiyonlara erişemez, eski RLS çalışır', async () => {
  await ciftciEkle(1, 1, [{ merkez: [37.1, 30.3] }])
  await ciftciEkle(2, 2, [{ merkez: [37.2, 30.3] }])
  const olarak = (rol, q) => pg.transaction(async (tx) => {
    await tx.exec(`set local role ${rol}; set local t.uid = '${id(1)}'`)
    return (await tx.query(q)).rows
  })
  for (const rol of ['anon', 'authenticated']) {
    for (const q of ['select * from don_aboneleri', 'select * from don_uyarilari', 'select * from don_gorevleri', "select don_is_listesi(current_date, 'canli', null)", 'select don_kapat(1)', "select don_abone_ac(1, 'x')"]) {
      await assert.rejects(olarak(rol, q), /permission denied/, `${rol}: ${q}`)
    }
  }
  assert.equal((await olarak('authenticated', 'select * from tarlalar')).length, 1)
})

// ---------- Bot ----------
test('komutlar', () => {
  for (const s of ['uyarıları kapat', 'Uyarıları kapat.', 'UYARILARI KAPAT', 'uyarıyı kapatır mısın', 'uyarıları kapatmak istiyorum', 'artık uyarı istemiyorum']) assert.equal(uyariKomutu(s), 'kapat', s)
  for (const s of ['uyarıları aç', 'Uyarıları aç!', 'don uyarılarını açar mısın']) assert.equal(uyariKomutu(s), 'ac', s)
  for (const s of ['uyarıları kapatma', 'uyarıları kapattım mı', 'uyarıları durdurma', 'Bu gece don var mı?', 'uyarı nedir', 'kapat']) assert.equal(uyariKomutu(s), null, s)
})
test('bot: onaysız kayıt yok, onayla açılır, uyarı gelir, kapatınca her şey silinir', async () => {
  const kod = kodla({ lat: 37.7, lon: 30.3 }, CICEK)
  sabit[7] = `📌 Tarla kodu: ${kod}`
  const [soru] = await botaYaz(7, 'uyarıları aç')
  assert.ok(soru.text.includes('sohbet numaran') && soru.reply_markup.keyboard.length === 2)
  assert.equal((await sor('select 1 from don_aboneleri')).length, 0)
  await botaYaz(7, 'Vazgeç')
  assert.equal((await sor('select 1 from don_aboneleri')).length, 0)
  await botaYaz(7, soru.reply_markup.keyboard[0][0].text)
  assert.equal((await sor('select kod from don_aboneleri'))[0].kod, kod)
  giden = []
  await calistir()
  assert.equal(giden[0].chat_id, 7)
  assert.ok(giden[0].text.includes('çukurdaysa'))
  assert.match((await botaYaz(7, 'uyarıları kapat'))[0].text, /silindi/)
  assert.equal((await sor('select 1 from don_aboneleri')).length + (await sor('select 1 from don_uyarilari')).length, 0)
  giden = []
  assert.equal((await calistir()).govde.toplam, 0)
  assert.equal(giden.length, 0)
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
  await pg.query('insert into don_aboneleri(chat, kod) values (1, $1)', [kodla({ lat: 37.7, lon: 30.3 }, CICEK)])
  await calistir()
  assert.equal(giden.length, 1)
})
test('bot: yeni tarla bağlanınca kayıt taşınır; sadece konumla açılmaz; test modunda başkası açamaz', async () => {
  const a = kodla({ lat: 37.7, lon: 30.3 }, CICEK), b = kodla({ lat: 38.7, lon: 31.3 }, CICEK)
  await pg.query('insert into don_aboneleri(chat, kod) values (7, $1)', [a])
  assert.match((await botaYaz(7, `/start ${b}`))[0].text, /artık bu tarla/)
  assert.equal((await sor('select kod from don_aboneleri'))[0].kod, b)
  sabit[8] = '📌 Konum: 37.70000,30.30000'
  assert.match((await botaYaz(8, 'uyarıları aç'))[0].text, /Ürününü bilmiyorum/)
  sabit[9] = `📌 Tarla kodu: ${a}`
  process.env.DON_UYARI_MODU = ''
  assert.match((await botaYaz(9, 'uyarıları aç'))[0].text, /deneme aşamasında/)
  assert.equal((await botaYaz(9, '/sohbetno'))[0].text, 'Sohbet numaran: 9')
})
test('bot: eski davranış sürüyor (tarla bağlama, kurum bağlantısı, soru)', async () => {
  await ciftciEkle(1, null, [{ merkez: [37.7, 30.3] }])
  const kod = kodla({ lat: 37.7, lon: 30.3 }, CICEK)
  const [m] = await botaYaz(5, `/start ${kod}_k${TOKEN(1)}`)
  assert.ok(m.text.includes('Tarlan kaydedildi') && m.text.endsWith(`📌 Tarla kodu: ${kod}`))
  assert.equal(+(await sor('select telegram_chat from ciftciler'))[0].telegram_chat, 5)
  sabit[5] = m.text
  assert.match((await botaYaz(5, 'Bu gece don var mı?'))[0].text, /-4 °C/)
})
