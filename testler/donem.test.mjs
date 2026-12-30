// Kayıtlı dönem mevsimle eskir: kışın kaydedilen "uyku" nisanda don uyarısını gizlememeli (düzenek: ortak.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CICEK, o, kur, saat, ilerlet, gunSonra, sor, sabitle, calistir, botaYaz, ciftciEkle, aboneEkle, geceEn, havaNesnesi } from './ortak.mjs'
import { donemCoz, gecerliProfil, ekranDurumu, DONEM_SURE } from '../tarla-site/src/urunler.js'
import { kodla, coz, hamCoz, kodTarihle, kodCevapla } from '../tarla-site/src/telegramKodu.js'
import { riskleriHesapla } from '../tarla-site/src/risk.js'

kur()

const elle = (urun, donem, tarih) => ({ ...CICEK, urun, donem, donemElle: true, ...(tarih && { donemTarih: tarih }) })
const ceviz = (donem, esik, tarih) => ({ ...CICEK, urun: 'diger', urunAdi: 'Ceviz', urunTur: 'agac', donem, esik, donemElle: true, ...(tarih && { donemTarih: tarih }) })
const gun = (t) => new Date(`${t}T15:00:00Z`)
const donem = (p, t, soruldu) => { const c = donemCoz(p, gun(t), soruldu); return c.sor ? `${c.profil.donem}?` : c.profil.donem }
const EVET = '✅ Evet, hâlâ öyle', HAYIR = 'Hayır, o dönem geçti'

test('kışın uyku kaydedilen elma nisanda çiçeklenme eşiğiyle değerlendirilir ve uyarı gider', async () => {
  saat('2027-01-10T15:10:00Z')
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], profil: elle('elma', 'uyku', '2027-01-10T12:00:00Z') }])
  await aboneEkle(2, kodla({ lat: 37.9, lon: 30.3 }, elle('elma', 'uyku', '2027-01-10T12:00:00Z')))
  await aboneEkle(3, kodla({ lat: 38.1, lon: 30.3 }, elle('elma', 'uyku'))) // eski biçim: kodda tarih yok
  assert.equal((await calistir()).govde.risk_yok, 3) // ocakta -4 °C uykudaki ağaca zarar vermez
  saat('2027-04-10T15:10:00Z')
  assert.equal((await calistir()).govde.gonderildi, 3)
  for (const g of o.giden) assert.ok(g.text.includes('Elma · Çiçeklenme') && g.text.includes('-2,2 °C'))
})

test('kışın uyku kaydedilen ceviz nisanda değerlendirilmez, çiftçiye bir kez yazılır; güncellenince uyarı çalışır', async () => {
  saat('2027-01-10T15:10:00Z')
  await ciftciEkle(1, 1, [
    { merkez: [37.7, 30.3], ad: 'Alt', profil: ceviz('uyku', -15, '2027-01-10T12:00:00Z') },
    { merkez: [37.9, 30.3], ad: 'Üst', profil: ceviz('uyku', -15) }, // tarihsiz eski kayıt
  ])
  assert.equal((await calistir()).govde.risk_yok, 2)
  assert.equal(o.giden.length, 0)

  saat('2027-04-10T15:10:00Z')
  const r = await calistir()
  assert.deepEqual([r.govde.degerlendirilemedi, r.govde.risk_yok, r.govde.hatirlatma], [2, 0, 1])
  assert.match((await sor("select hata from don_uyarilari where durum = 'degerlendirilemedi' limit 1"))[0].hata, /eskidi/)
  assert.equal(o.giden.length, 1) // iki tarla tek mesajda
  assert.ok(o.giden[0].text.includes('Dönem bilgisi eskidi') && o.giden[0].text.includes('Alt · Ceviz') && o.giden[0].text.includes('Üst · Ceviz'))
  await calistir()
  gunSonra(1); await calistir()
  gunSonra(30); await calistir()
  assert.equal(o.giden.length, 1) // aynı mevsimde bir daha yazılmaz

  // Çiftçi aynı akşam günceller: ikinci görev o geceyi yakalar
  saat('2027-04-10T15:40:00Z')
  await o.pg.query('update tarlalar set profil = $1', [ceviz('cicek', -2, '2027-04-10T15:30:00Z')])
  saat('2027-04-10T16:10:00Z')
  assert.equal((await calistir()).govde.gonderildi, 2)
})

test('eskiyen cevizde site ve kurum paneli "risk yok" demez', () => {
  saat('2027-04-10T15:10:00Z')
  const p = gecerliProfil(ceviz('uyku', -15, '2027-01-10T12:00:00Z'))
  assert.deepEqual([p.donemEski, p.esik], [true, null])
  const don = riskleriHesapla(havaNesnesi(geceEn(-4)), p, null).liste[0]
  assert.equal(don.seviye, 'bilgi')
  assert.match(don.ozet, /dönem bilgin eskidi/)
  // Kışın boş kaydedilen tarla da nisanda "zarar görecek bitki yok" demez
  const bos = gecerliProfil({ ...ceviz('bos', null, '2027-01-10T12:00:00Z'), urunAdi: 'Domates', urunTur: 'tarla' })
  assert.equal(riskleriHesapla(havaNesnesi(geceEn(-4)), bos, null).liste[0].seviye, 'bilgi')
})

test('listedeki ürün: 14 gün korunur, sonra takvime döner; süreler', () => {
  assert.deepEqual(DONEM_SURE, { elle: 14, cevap: 21, kisa: 30 })
  // Geç kalan bahçe: 5 Nisan'da "uyanma" (takvim çiçek, daha hassas)
  const gec = elle('elma', 'uyanma', '2027-04-05T12:00:00Z')
  assert.equal(donem(gec, '2027-04-19'), 'uyanma') // 14. gün
  assert.equal(donem(gec, '2027-04-20'), 'cicek') // 15. gün, sormadan: takvim daha hassas
  assert.equal(gecerliProfil(gec, gun('2027-04-20')).donemElle, false)
  assert.equal(donem(gec, '2027-11-20'), 'uyku') // geçmişte kalan seçim kışın geri gelmez
  // Kış uykusu, takvim uykuyu bitirince hemen bırakılır
  assert.equal(donem(elle('elma', 'uyku', '2027-02-25T12:00:00Z'), '2027-02-28'), 'uyku')
  assert.equal(donem(elle('elma', 'uyku', '2027-02-25T12:00:00Z'), '2027-03-01'), 'uyanma')
  // Tarihsiz eski kayıt: iki dönemden hassas olanı
  assert.equal(donem(elle('elma', 'uyanma'), '2027-04-10'), 'cicek')
  assert.equal(donem(elle('elma', 'cicek'), '2027-01-10', null), 'cicek?')
  // Takvim sonradan daha dayanıklı döneme geçerse o gün sorulur (geç hasat edilen elma, kasım)
  const meyve = elle('elma', 'meyve', '2027-05-25T12:00:00Z')
  assert.equal(donem(meyve, '2027-10-31'), 'meyve')
  assert.equal(donem(meyve, '2027-11-02'), 'meyve?')
})

test('çiftçinin ekranı soruyu göstermeden takvime dönmez; kurum paneli süreyi tarihten sayar', () => {
  const p = elle('elma', 'cicek', '2026-12-30T12:00:00Z')
  saat('2027-02-20T12:00:00Z') // seçimden 52 gün sonra uygulama ilk kez açılıyor
  const e = ekranDurumu(p)
  assert.deepEqual([e.sor, e.profil.donem, e.takvim], [true, 'cicek', 'uyku'])
  assert.equal(gecerliProfil(p).donem, 'uyku')
  assert.equal(donem(p, '2027-02-03'), 'cicek?') // 14 + 21 gün
  assert.equal(donem(p, '2027-02-05'), 'uyku')
})

test('elle yazılan ürün: kısa dönem 30 gün, diğerleri mevsim boyunca', () => {
  const eski = (p, t) => !!donemCoz(p, gun(t)).eski
  assert.equal(eski(ceviz('cicek', -2, '2027-04-01T12:00:00Z'), '2027-05-01'), false)
  assert.equal(eski(ceviz('cicek', -2, '2027-04-01T12:00:00Z'), '2027-05-02'), true)
  assert.equal(eski(ceviz('meyve', -2, '2027-05-10T12:00:00Z'), '2027-10-31'), false)
  assert.equal(eski(ceviz('meyve', -2, '2027-05-10T12:00:00Z'), '2027-11-01'), true)
  assert.equal(eski(ceviz('uyku', -15, '2027-03-05T12:00:00Z'), '2027-03-19'), false) // martta hâlâ uykuda, yeni seçilmiş
  assert.equal(eski(ceviz('uyku', -15, '2027-03-05T12:00:00Z'), '2027-03-20'), true)
  assert.equal(eski(ceviz('uyku', -15), '2027-02-28'), false)
  assert.equal(eski(ceviz('uyku', -15), '2027-03-01'), true)
})

test('aralıkta elle "Çiçeklenme" seçilen test tarlası bozulmaz: önce sorulur, cevap gelmezse 21 gün sonra takvim', async () => {
  // Canlıdaki kayıt gibi: kodda tarih yok, 30 Aralık 2026'da bağlanmış
  saat('2026-12-30T12:00:00Z')
  const kod = kodla({ lat: 39.9, lon: 41.27 }, elle('elma', 'cicek'))
  assert.match(kod, /_e300$/)
  await aboneEkle(1, kod)
  process.env.DON_UYARI_MODU = ''
  const calis = async (t) => { saat(t); o.giden = []; const g = (await calistir()).govde; return [g.gonderildi, g.soru] }
  assert.deepEqual(await calis('2026-12-30T15:10:00Z'), [1, 0])
  assert.deepEqual(await calis('2027-01-13T15:10:00Z'), [1, 0]) // 14. gün
  assert.deepEqual(await calis('2027-01-14T15:10:00Z'), [1, 1]) // 15. gün: uyarı sürer, bir de sorulur
  const s = o.giden[1]
  assert.ok(s.text.startsWith('🧪 TEST') && s.text.includes('Ağaçların hâlâ çiçekte mi?') && s.text.includes('-2,2 °C'))
  assert.deepEqual(s.reply_markup.keyboard.flat().map((b) => b.text), [EVET, HAYIR])
  assert.deepEqual(await calis('2027-01-15T15:10:00Z'), [1, 0]) // tekrar sorulmaz
  assert.deepEqual(await calis('2027-02-04T15:10:00Z'), [1, 0]) // sorudan 21 gün sonra hâlâ çiçek
  assert.deepEqual(await calis('2027-02-05T15:10:00Z'), [0, 0]) // artık takvim: kış uykusu
})

test('"evet" seçimi yeniler (bot kaydı ve sabitlenen mesaj), "hayır" takvime döndürür', async () => {
  saat('2027-01-01T12:00:00Z')
  const kod = kodla({ lat: 39.9, lon: 41.27 }, elle('elma', 'cicek', '2027-01-01T12:00:00Z'))
  await aboneEkle(1, kod, 'Yakutiye, Erzurum')
  sabitle(1, `📍 Yer: Yakutiye, Erzurum\n📌 Tarla kodu: ${kod}`)
  saat('2027-01-20T15:10:00Z')
  assert.equal((await calistir()).govde.soru, 1)
  saat('2027-01-21T08:00:00Z')
  assert.match((await botaYaz(1, EVET))[0].text, /"Çiçeklenme" dönemiyle devam/)
  const yeni = (await sor('select kod from don_aboneleri'))[0].kod
  assert.equal(hamCoz(yeni).profil.donemTarih.slice(0, 10), '2027-01-21')
  assert.ok(o.sabit[1].text.endsWith(yeni) && o.sabit[1].text.includes('Yer: Yakutiye'))
  assert.match((await botaYaz(1, EVET))[0].text, /soru yok/)

  saat('2027-02-10T15:10:00Z')
  assert.equal((await calistir()).govde.soru, 1) // yeni seçimin süresi doldu, yeniden sorulur
  await botaYaz(1, HAYIR)
  assert.equal(coz((await sor('select kod from don_aboneleri'))[0].kod).profil.donem, 'uyku')
  assert.ok(/_ea00$/.test(o.sabit[1].text))
  gunSonra(1)
  assert.equal((await calistir()).govde.risk_yok, 1)
})

test('kurumdaki tarlada cevap uygulanır; çiftçi sitede yeniden seçerse eski cevap geçersizdir', async () => {
  saat('2027-01-20T15:10:00Z')
  const p = elle('elma', 'cicek', '2027-01-01T12:00:00Z')
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], profil: p }, { merkez: [37.9, 30.3], profil: p }])
  assert.deepEqual((({ gonderildi, soru }) => [gonderildi, soru])((await calistir()).govde), [2, 1]) // sohbette tek açık soru
  gunSonra(1); await botaYaz(1, HAYIR)
  let g = (await calistir()).govde
  assert.deepEqual([g.gonderildi, g.risk_yok, g.soru], [1, 1, 1]) // cevaplanan takvime döndü, sıradaki soruldu
  gunSonra(1); await botaYaz(1, EVET)
  g = (await calistir()).govde
  assert.deepEqual([g.gonderildi, g.risk_yok, g.soru], [1, 1, 0])
  await o.pg.query('update tarlalar set profil = $1', [elle('elma', 'cicek', new Date().toISOString())])
  gunSonra(1)
  assert.equal((await calistir()).govde.gonderildi, 2)
})

test('sitedeki seçim ile Telegram cevabından yeni olan geçerlidir', async () => {
  saat('2027-01-20T15:10:00Z')
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], profil: elle('elma', 'cicek', '2027-01-01T12:00:00Z') }])
  assert.equal((await calistir()).govde.soru, 1)
  // Önce sitede "takvime dön", sonra Telegram'da "evet"
  await o.pg.query('update tarlalar set profil = $1', [{ ...CICEK, donem: 'uyku', donemElle: false, donemTarih: '2027-01-21T09:00:00Z' }])
  saat('2027-01-21T12:00:00Z')
  assert.match((await botaYaz(1, EVET))[0].text, /"Çiçeklenme" dönemiyle devam/)
  saat('2027-01-21T15:10:00Z')
  assert.equal((await calistir()).govde.gonderildi, 1)
  // Sonra yeniden sitede takvim
  await o.pg.query('update tarlalar set profil = $1', [{ ...CICEK, donem: 'uyku', donemElle: false, donemTarih: '2027-01-22T09:00:00Z' }])
  saat('2027-01-22T15:10:00Z')
  assert.equal((await calistir()).govde.risk_yok, 1)
})

test('elle yazılan "evet" / "hayır" da cevaptır; açık soru yoksa söylenir', async () => {
  saat('2027-01-20T15:10:00Z')
  await aboneEkle(1, kodla({ lat: 39.9, lon: 41.27 }, elle('elma', 'cicek', '2027-01-01T12:00:00Z')))
  await calistir()
  for (const x of ['evet mi acaba', 'hayırlı işler', 'don']) assert.equal((await sor('select cevap from don_donem_sorulari'))[0].cevap, null, x)
  assert.match((await botaYaz(1, 'Hayır.'))[0].text, /takvimdeki dönemi kullanıyorum/)
  assert.equal((await sor('select cevap from don_donem_sorulari'))[0].cevap, 'hayir')
  assert.match((await botaYaz(1, 'evet'))[0].text, /soru yok/)
})

test('gidip gitmediği belirsiz soru ve hatırlatma bir kez daha, notuyla gider', async () => {
  saat('2027-04-10T15:10:00Z')
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], profil: ceviz('uyku', -15, '2027-01-10T12:00:00Z') }])
  await aboneEkle(2, kodla({ lat: 39.9, lon: 41.27 }, elle('elma', 'uyanma', '2027-03-01T12:00:00Z')))
  o.telegram = () => { throw new TypeError('bağlantı koptu') }
  assert.equal((await calistir()).govde.hatirlatma, 0)
  o.telegram = () => null
  ilerlet(36e5)
  assert.equal((await calistir()).govde.hatirlatma, 1)
  assert.match(o.giden.find((g) => g.text.includes('eskidi')).text, /ikinci kez gelmiş olabilir/)
  for (let i = 0; i < 3; i++) { gunSonra(1); assert.equal((await calistir()).govde.hatirlatma, 0) }
})

test('botun anlık cevabı: elle seçilen dönem sorgulanırken ve bırakıldıktan sonra sessiz kalmaz', async () => {
  const kod = kodla({ lat: 39.9, lon: 41.27 }, elle('elma', 'cicek', '2026-12-30T12:00:00Z'))
  sabitle(5, `📍 Yer: Yakutiye, Erzurum\n📌 Tarla kodu: ${kod}`)
  const cevap = async (t) => { saat(t); return (await botaYaz(5, 'Bu gece don var mı?'))[0].text }
  assert.ok(!(await cevap('2027-01-10T12:00:00Z')).includes('ℹ️ Dönemi'))
  const soruda = await cevap('2027-01-20T12:00:00Z')
  assert.ok(soruda.includes('Elma · Çiçeklenme') && /ℹ️ Dönemi "Çiçeklenme" seçmiştin; takvime göre bu tarihte "Kış uykusu".*Şimdilik senin seçtiğini/.test(soruda))
  const sonra = await cevap('2027-02-20T12:00:00Z')
  assert.ok(sonra.includes('Elma · Kış uykusu') && /Artık takvimdekini kullanıyorum/.test(sonra))
})

test('soru Telegram hatasında ertesi akşam yeniden denenir; "uyarıları kapat" soruları da siler', async () => {
  saat('2027-01-20T15:10:00Z')
  await ciftciEkle(1, 1, [{ merkez: [37.7, 30.3], profil: elle('elma', 'cicek', '2027-01-01T12:00:00Z') }])
  o.telegram = (g) => (g.reply_markup ? new Response('{"ok":false,"description":"x"}', { status: 400 }) : null)
  assert.equal((await calistir()).govde.soru, 0)
  o.telegram = () => null
  gunSonra(1)
  assert.equal((await calistir()).govde.soru, 1)
  await botaYaz(1, 'uyarıları kapat')
  assert.equal((await sor('select 1 from don_donem_sorulari')).length, 0)
  gunSonra(1)
  assert.equal((await calistir()).govde.toplam, 0)
})

test('tarla kodu: tarih eklenir, eski kod okunur, 64 karakter sınırına sığar', () => {
  const p = elle('elma', 'cicek', '2026-12-30T21:30:00Z') // Türkiye'de 31 Aralık 00.30
  const kod = kodla({ lat: 37.7786, lon: 30.351 }, p)
  assert.equal(hamCoz(kod).profil.donemTarih.slice(0, 10), '2026-12-31')
  assert.ok(`${kod}_k${'a'.repeat(32)}`.length <= 64)
  const eski = kod.slice(0, -3)
  assert.equal(hamCoz(eski).profil.donem, 'cicek')
  assert.equal(kodTarihle(eski, Date.parse('2026-12-30T21:30:00Z')), kod)
  assert.equal(kodTarihle(kod, 0), kod) // tarihi olan değişmez
  const oto = kodla({ lat: 37.7, lon: 30.3 }, CICEK)
  assert.equal(kodTarihle(oto, Date.now()), oto)
  assert.equal(kodCevapla(kod, false), `${eski.slice(0, -3)}a00`)
  assert.throws(() => coz('bozuk'), /geçersiz/)
})
