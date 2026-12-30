// Testlerin ortak düzeneği. Veritabanı gerçek Postgres'tir (PGlite, bellekte) ve supabase/sema.sql'in tamamı çalıştırılır.
// Hava verisi, Telegram ve yer adı servisi taklittir: buradaki sıcaklıklar sadece kodu sınamak içindir, ölçüm değildir.
// Saat de taklittir (JS ve veritabanı birlikte): testler hangi gün çalışırsa çalışsın aynı sonucu verir.
import { before, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

export const BOT = '123456789:TESTtestTESTtestTESTtest'
export const CRON = 'test-cron-anahtari-123'
Object.assign(process.env, {
  TELEGRAM_BOT_TOKEN: BOT, VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_ANON_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test', CRON_SECRET: CRON, DON_UYARI_MODU: 'canli', TEST_CHAT_ID: '1',
})
const { default: aksamAdresi } = await import('../api/don-uyarisi.mjs')
const { default: sabahAdresi } = await import('../api/sabah-sorusu.mjs')
const { default: botAdresi, gizliAnahtar } = await import('../api/telegram.mjs')
const { geceTarihi } = await import('../sunucu/gece.mjs')

const SEMA = readFileSync(new URL('../supabase/sema.sql', import.meta.url), 'utf8')
export const VARSAYILAN_SAAT = '2027-04-10T15:10:00Z' // 10 Nisan 2027, 18.10 (Türkiye)
export const CICEK = { urun: 'elma', donem: 'cicek', donemElle: false, sulama: 'damla', ekipman: 'yok', sonSulama: '' }
export const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

// Testlerin okuyup değiştirdiği durum
// giden: gönderilen mesajlar; bildirim: düğmeye basınca çıkan yazılar; webhook: Telegram'ın bota ilettiği olay türleri;
// yerKonumu: yer adı servisine en son giden konum
export const o = { pg: null, giden: [], bildirim: [], webhook: [], sabit: {}, telegram: () => null, hava: () => geceEn(-4), yerSorgusu: 0, yerKonumu: null, yer: null }

export const saat = (t) => mock.timers.setTime(+new Date(t))
export const ilerlet = (ms) => mock.timers.setTime(Date.now() + ms)
export const gunSonra = (n) => ilerlet(n * 864e5)
export const yerelSaat = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 13) + ':00'

// Open-Meteo cevabı: her saat 8 °C, açık ve rüzgârsız (kural 1,5 °C düşer); noktalar: { 'YYYY-MM-DDTHH:00': sıcaklık }
export function havaCevabi(noktalar = {}, { bulut = 0, ruzgar = 2, taban = 8 } = {}) {
  const simdi = yerelSaat()
  const t0 = Date.parse(simdi.slice(0, 10) + 'T00:00:00Z') - 2 * 864e5
  const time = Array.from({ length: 7 * 24 }, (_, i) => new Date(t0 + i * 36e5).toISOString().slice(0, 16))
  const h = (v) => time.map(() => v)
  return {
    elevation: 900, current: { time: simdi.slice(0, 13) + ':15', temperature_2m: noktalar[simdi] ?? taban },
    hourly: {
      time, temperature_2m: time.map((t) => (t in noktalar ? noktalar[t] : taban)), relative_humidity_2m: h(50), cloud_cover: h(bulut), wind_speed_10m: h(ruzgar),
      precipitation: h(0), precipitation_probability: h(0), soil_moisture_3_to_9cm: h(0.3), et0_fao_evapotranspiration: h(0),
    },
  }
}
// Önümüzdeki gecenin 05.00'inde verilen sıcaklık
export const geceEn = (en, ek = {}, ayar) => havaCevabi({ [`${geceTarihi()}T05:00`]: en, ...ek }, ayar)
// havaGetir'in döndürdüğü biçim (ağ olmadan)
export function havaNesnesi(cevap) {
  const { hourly: h, current } = cevap
  const saatler = h.time.map((t, i) => ({ t, sicaklik: h.temperature_2m[i], bulut: h.cloud_cover[i], ruzgar: h.wind_speed_10m[i], nem: 50, yagis: 0, yagisOlasilik: 0, toprakNem: 0.3, et0: 0 }))
  return { saatler, simdi: saatler.findIndex((s) => s.t === current.time.slice(0, 13) + ':00'), anlik: current.temperature_2m, rakim: 900 }
}

export const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } })
export const sabitle = (chat, text, tarih = Date.now()) => { o.sabit[chat] = { message_id: 900 + chat, date: Math.floor(+new Date(tarih) / 1000), text, from: { is_bot: true } } }

globalThis.fetch = async (adres, secenek = {}) => {
  const u = new URL(adres)
  if (u.host === 'db.test') {
    assert.ok(!secenek.headers.Authorization, 'yeni Supabase anahtarları Authorization ile gönderilmez')
    const rol = secenek.headers.apikey === 'sb_secret_test' ? 'service_role' : 'anon'
    const govde = JSON.parse(secenek.body), ad = u.pathname.split('/').pop(), k = Object.keys(govde)
    try {
      return json(await olarak(rol, `select ${ad}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) v`, k.map((x) => govde[x])).then((r) => r[0]?.v ?? null))
    } catch (e) {
      return json({ message: e.message }, 400)
    }
  }
  if (u.host === 'nominatim.openstreetmap.org') {
    o.yerSorgusu++
    o.yerKonumu = [u.searchParams.get('lat'), u.searchParams.get('lon')]
    return o.yer ? json({ address: o.yer }) : json({ error: 'yok' }, 500)
  }
  if (u.host === 'api.telegram.org') {
    const y = u.pathname.split('/').pop(), g = JSON.parse(secenek.body || '{}')
    if (y === 'getWebhookInfo') return json({ ok: true, result: { allowed_updates: o.webhook } })
    if (y === 'answerCallbackQuery') { o.bildirim.push(g); return json({ ok: true, result: true }) }
    if (y === 'getChat') return json({ ok: true, result: { pinned_message: o.sabit[g.chat_id] } })
    if (y === 'pinChatMessage') { sabitle(g.chat_id, o.giden[g.message_id - 1].text); return json({ ok: true, result: true }) }
    if (y === 'editMessageText') {
      if (o.sabit[g.chat_id]?.message_id === g.message_id) o.sabit[g.chat_id].text = g.text
      else Object.assign(o.giden[g.message_id - 1], { text: g.text, reply_markup: g.reply_markup })
      return json({ ok: true, result: true })
    }
    if (y === 'sendMessage') {
      const c = await o.telegram(g)
      if (c) return c
      o.giden.push(g)
      return json({ ok: true, result: { message_id: o.giden.length } })
    }
    return json({ ok: true, result: true })
  }
  assert.equal(u.host, 'api.open-meteo.com')
  return json(o.hava(+u.searchParams.get('latitude')))
}

export const sor = async (q, p) => (await o.pg.query(q, p)).rows
// Sorguyu verilen veritabanı rolüyle çalıştırır (uid: oturumdaki kullanıcı)
export const olarak = (rol, q, p, uid = '') => o.pg.transaction(async (tx) => {
  await tx.exec(`set local role ${rol}; set local t.uid = '${uid}'`)
  return (await tx.query(q, p)).rows
})

// Çiftçi sitede "Telegram'a bağla"ya basar: sunucudan yeni bağlama anahtarı alır (bulut.js telegramAnahtari)
export const anahtarAl = async (n) => (await olarak('authenticated', 'select telegram_anahtari_al() k', [], id(n)))[0].k
export const semaCalistir = () => o.pg.exec(SEMA)

export const cevap = () => ({ setHeader() {}, status(k) { this.kod = k; return this }, json(v) { this.govde = v; return this }, end() { return this } })
async function gorevCagir(adres, basliklar = { authorization: `Bearer ${CRON}` }) {
  const r = cevap()
  await adres({ method: 'GET', headers: basliklar }, r)
  return r
}
export const calistir = (basliklar) => gorevCagir(aksamAdresi, basliklar)
export const sabahCalistir = (basliklar) => gorevCagir(sabahAdresi, basliklar)
export async function botaGonder(govde) {
  const once = o.giden.length, r = cevap()
  await botAdresi({ method: 'POST', headers: { 'x-telegram-bot-api-secret-token': gizliAnahtar(BOT) }, body: govde }, r)
  assert.equal(r.kod, 200)
  return o.giden.slice(once)
}
export const botaYaz = (chat, text, ek = {}) => botaGonder({ message: { chat: { id: chat, type: 'private' }, from: { first_name: 'Test' }, text, ...ek } })

// Giden mesajın altındaki düğmeye basar; dönüş: çiftçinin gördüğü bildirim
export async function dugmeyeBas(mesaj, yazi, { chat = mesaj.chat_id, okunur = true } = {}) {
  const { callback_data: data } = mesaj.reply_markup.inline_keyboard.flat().find((d) => d.text === yazi)
  assert.ok(Buffer.byteLength(data) <= 64, 'Telegram sınırı')
  const message = { chat: { id: chat }, message_id: o.giden.indexOf(mesaj) + 1, ...(okunur && { text: mesaj.text }) }
  await botaGonder({ callback_query: { id: 'q', from: { id: chat }, message, data } })
  return o.bildirim.at(-1).text
}

// Kuruma bağlı çiftçi ve tarlaları
export async function ciftciEkle(n, chat, tarlalar) {
  await o.pg.query('insert into auth.users(id) values ($1)', [id(n)])
  await o.pg.query("insert into ciftciler(id, ad, telefon, telegram_chat) values ($1, 'Test', '0555', $2)", [id(n), chat])
  await o.pg.query('insert into baglantilar(ciftci_id, kurum_id) values ($1, $2)', [id(n), id(999)])
  for (const [i, t] of tarlalar.entries()) {
    await o.pg.query("insert into tarlalar(id, ciftci_id, ad, il, ilce, noktalar, merkez, profil, uydu) values ($1,$2,$3,$4,$5,'[]',$6,$7,$8)",
      [id(n * 1000 + i), id(n), t.ad ?? `Tarla ${n}-${i}`, t.il ?? null, t.ilce ?? null, t.merkez, t.profil ?? CICEK, t.arazi ? { arazi: t.arazi } : null])
  }
}
export const aboneEkle = (chat, kod, yer = null) => o.pg.query('insert into don_aboneleri(chat, kod, yer) values ($1, $2, $3)', [chat, kod, yer])

// Supabase'in hazır gelen parçalarının en küçük karşılığı
export const SUPABASE_TABAN = `create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`

export function kur() {
  before(async () => {
    o.pg = new PGlite()
    await o.pg.exec(SUPABASE_TABAN)
    await o.pg.exec(SEMA)
    await o.pg.exec(SEMA) // tekrar çalıştırmak güvenli olmalı
    mock.timers.enable({ apis: ['Date'], now: new Date(VARSAYILAN_SAAT) })
  })
  beforeEach(async () => {
    saat(VARSAYILAN_SAAT)
    Object.assign(o, { giden: [], bildirim: [], webhook: ['message', 'callback_query'], sabit: {}, telegram: () => null, hava: () => geceEn(-4), yerSorgusu: 0, yerKonumu: null, yer: { city: 'Burdur Merkez', province: 'Burdur' } })
    process.env.DON_UYARI_MODU = 'canli'
    for (const t of ['auth.users', 'kurumlar', 'don_aboneleri', 'don_gorevleri']) await o.pg.exec(`delete from ${t}`)
    await o.pg.query("insert into kurumlar(id, ad, davet_kodu) values ($1, 'Test Kurum', 'TA-TEST')", [id(999)])
  })
}
