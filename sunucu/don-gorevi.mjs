// Otomatik don uyarısının işi: tarlaları oku, risk.js'teki don kuralını sadece önümüzdeki geceye uygula,
// riskli olana Telegram'dan yaz, sonucu kaydet. Kural burada tekrar yazılmaz, risk.js'ten çağrılır.

import { havaGetir, donHesapla, SEVIYE_ADI, GUVEN_ADI, HAVA_KAYNAK } from '../tarla-site/src/risk.js'
import { gecerliProfil } from '../tarla-site/src/urunler.js'
import { coz } from '../tarla-site/src/telegramKodu.js'

const GECE_BITIS = '10:00' // en soğuk an gün doğumu civarıdır; sabah 10'a kadar bakılır
const PARALEL = 5
const HAVA_SURE = 15000

const bekle = (ms) => new Promise((r) => setTimeout(r, ms))
const buyukHarf = (s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1)

// Önümüzdeki gecenin bittiği sabahın tarihi (Türkiye saati). Gece yarısından sonra çalışırsa içinde olunan gece.
export function geceTarihi(simdi = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(simdi).map((x) => [x.type, x.value]))
  const gun = Date.parse(`${p.year}-${p.month}-${p.day}T12:00:00Z`) + (+p.hour < 10 ? 0 : 864e5)
  return new Date(gun).toISOString().slice(0, 10)
}

// Saatleri gecenin sonunda keser. Sadece sondan kesildiği için "simdi" konumu değişmez.
// Eksik ölçüm varsa hata verir: boş sıcaklık hesapta 0 °C sayılır ve yanlış karar çıkar.
export function geceyeKes(hava, gece) {
  const son = hava.saatler.findIndex((s) => s.t > `${gece}T${GECE_BITIS}`)
  const saatler = son < 0 ? hava.saatler : hava.saatler.slice(0, son)
  const ileri = saatler.slice(hava.simdi)
  if (!ileri.length || saatler.at(-1).t !== `${gece}T${GECE_BITIS}`) throw new Error('Hava verisi bu geceyi kapsamıyor')
  if (ileri.some((s) => ![s.sicaklik, s.bulut, s.ruzgar].every(Number.isFinite))) throw new Error('Hava verisinde eksik saat var')
  return { ...hava, saatler }
}

// Sohbet + konum (yaklaşık 11 m). Aynı tarla iki kayıtta da dursa tek uyarı gider.
const anahtarOf = (chat, lat, lon) => `${chat}:${Math.round(lat * 1e4)}_${Math.round(lon * 1e4)}`
const metre = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180))

// Veritabanı listesini tek biçime getirir, aynı tarlayı teke indirir ve bu gece işi bitenleri çıkarır
export function isleriHazirla({ tarlalar, aboneler, kayitlar }) {
  const isler = new Map()
  const bozuk = []
  for (const t of tarlalar) {
    const [lat, lon] = Array.isArray(t.merkez) ? t.merkez.map(Number) : []
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) { bozuk.push(t.id); continue }
    const anahtar = anahtarOf(t.chat, lat, lon)
    if (!isler.has(anahtar)) isler.set(anahtar, { anahtar, chat: t.chat, tarla: t.id, abone: null, kisi: t.kisi, ad: t.ad, lat, lon, profil: gecerliProfil(t.profil), arazi: t.arazi, ilk: t.ilk })
  }
  const kurumdakiler = [...isler.values()]
  for (const a of aboneler) {
    let c
    try { c = coz(a.kod) } catch { bozuk.push('bot kaydı'); continue }
    // Aynı çiftçinin aynı tarlası kurumda da kayıtlı: arazi bilgisi olan kurum kaydı kullanılır
    if (kurumdakiler.some((k) => k.chat === a.chat && metre(k, c) < 150)) continue
    const anahtar = anahtarOf(a.chat, c.lat, c.lon)
    isler.set(anahtar, { anahtar, chat: a.chat, tarla: null, abone: a.chat, kisi: null, ad: null, lat: c.lat, lon: c.lon, profil: c.profil, arazi: null, ilk: false })
  }
  const durum = new Map(kayitlar.map((k) => [k.anahtar, k.denenebilir]))
  const liste = [...isler.values()].filter((i) => durum.get(i.anahtar) !== false)
  // Önce hiç bakılmamış tarlalar, sonra yeniden denenecekler
  liste.sort((a, b) => durum.has(a.anahtar) - durum.has(b.anahtar))
  return { liste, toplam: isler.size, bozuk: bozuk.length }
}

export function mesajYaz(is, r, { mod, tekrar }) {
  return [
    ...(mod === 'test' ? ['🧪 TEST'] : []),
    `❄️ Don uyarısı · ${SEVIYE_ADI[r.seviye]} risk`,
    ...(tekrar ? ['(Bu uyarı ikinci kez gelmiş olabilir.)'] : []),
    '',
    `${is.kisi ? `Merhaba ${is.kisi}, ` : ''}🌾 ${is.ad || 'Tarlan'}:`,
    r.ozet,
    ...(r.oneri ? ['', `✅ Ne yapmalı? ${buyukHarf(r.oneri)}`] : []),
    '',
    'Neden?',
    ...r.nedenler.map((n) => `• ${n}`),
    ...(is.arazi ? [] : ['• Tarlan çukurdaysa sıcaklık yaklaşık 1 °C daha düşük olabilir.']),
    '',
    `Güven: ${GUVEN_ADI[r.guven.seviye]}. ${r.guven.neden}`,
    '',
    ...(is.ilk ? ['ℹ️ Bu uyarı otomatik geldi. Kurumuna bağlı olduğun için tarlanı her akşam kontrol ediyoruz; sadece don riski varsa yazıyoruz.'] : []),
    'Uyarı almak istemezsen "uyarıları kapat" yaz.',
    HAVA_KAYNAK,
  ].join('\n').slice(0, 4000)
}

// Sonuç: { durum: 'gonderildi', mesajNo } | { durum: 'hata' } (Telegram reddetti, gitmediği kesin)
//      | { durum: 'belirsiz' } (zaman aşımı, bağlantı kopması ya da Telegram sunucu hatası)
export async function telegramaGonder(bot, chat_id, text) {
  for (let deneme = 0; ; deneme++) {
    let r, j
    try {
      r = await fetch(`https://api.telegram.org/bot${bot}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id, text }), signal: AbortSignal.timeout(20000),
      })
      j = await r.json()
    } catch (e) {
      return { durum: 'belirsiz', hata: `Telegram yanıtı alınamadı (${e.name})` }
    }
    if (j?.ok) return { durum: 'gonderildi', mesajNo: j.result?.message_id ?? null }
    if (r.status === 429 && deneme === 0 && j?.parameters?.retry_after <= 10) { await bekle(j.parameters.retry_after * 1000); continue }
    return { durum: r.status >= 400 && r.status < 500 ? 'hata' : 'belirsiz', hata: `Telegram ${r.status}: ${j?.description || 'bilinmeyen yanıt'}` }
  }
}

const sureli = (soz, ms) => {
  let z
  return Promise.race([soz, new Promise((_, ret) => { z = setTimeout(() => ret(new Error('Hava verisi zaman aşımı')), ms) })]).finally(() => clearTimeout(z))
}

async function tarlayiIsle(is, { db, bot, gece, mod }) {
  const kayit = await db('don_sahiplen', { p_anahtar: is.anahtar, p_gece: gece, p_mod: mod, p_tarla: is.tarla, p_abone: is.abone })
  if (!kayit) return 'atlandi' // aynı anda çalışan başka görev aldı
  const sonuc = async (durum, hata = null, mesajNo = null) => {
    // Gönderilmiş mesajın kaydı kaçarsa ikinci görev onu yeniden gönderir; bu yüzden kayıt ısrarla denenir
    for (let i = 0; ; i++) {
      try { await db('don_sonuc', { p_id: kayit.id, p_durum: durum, p_hata: hata, p_mesaj_no: mesajNo }); return durum } catch (e) {
        if (i === 3) throw e
        await bekle(300 * 2 ** i)
      }
    }
  }

  let r
  try {
    if (!is.profil) return await sonuc('degerlendirilemedi', 'Ürün profili yok')
    if (is.profil.urun === 'diger' && is.profil.donem !== 'bos' && is.profil.esik == null) return await sonuc('degerlendirilemedi', 'Bu ürünün don eşiği bilinmiyor')
    const hava = geceyeKes(await sureli(havaGetir(is.lat, is.lon), HAVA_SURE), gece)
    r = donHesapla(hava, is.profil, is.arazi ? { arazi: is.arazi } : null)
  } catch (e) {
    return sonuc('hata', e.message)
  }
  if (r.seviye !== 'yuksek' && r.seviye !== 'kritik') {
    return sonuc('risk_yok', kayit.belirsiz ? 'İlk mesajın gidip gitmediği belirsizdi; ikinci kontrolde risk görülmedi' : null)
  }

  const havaC = r.hesap[0].deger, bitkiC = r.hesap.at(-1).deger
  const enSoguk = r.gunler.find((g) => g.en.sicaklik === havaC && g.etkin === bitkiC)?.en.t ?? null
  const metin = mesajYaz(is, r, { mod, tekrar: kayit.belirsiz })
  const basladi = await db('don_gonderim_basla', { p_id: kayit.id, p_risk: { seviye: r.seviye, hava: havaC, bitki: bitkiC, enSoguk, guven: r.guven.seviye } })
  if (!basladi) return 'atlandi' // çiftçi bu arada uyarıyı kapattı
  const g = await telegramaGonder(bot, is.chat, metin)
  return sonuc(g.durum, g.hata ?? null, g.mesajNo ?? null)
}

// Tarlaları küçük gruplar halinde işler. Süre dolunca yeni grup başlatmaz; kalanlara kayıt açılmaz ("bakılmadı"),
// ikinci görev onları tamamlar.
export async function donGorevi({ db, bot, mod, testChat, sureMs, simdi = new Date() }) {
  const t0 = Date.now()
  const gece = geceTarihi(simdi)
  const gorev = await db('don_gorev_basla', { p_gece: gece, p_mod: mod })
  const ozet = { toplam: 0, zatenTamam: 0, gonderildi: 0, risk_yok: 0, degerlendirilemedi: 0, hata: 0, belirsiz: 0, atlandi: 0, bakilmadi: 0 }
  try {
    const { liste, toplam, bozuk } = isleriHazirla(await db('don_is_listesi', { p_gece: gece, p_mod: mod, p_chat: mod === 'test' ? testChat : null }))
    Object.assign(ozet, { toplam: toplam + bozuk, zatenTamam: toplam - liste.length, hata: bozuk, bakilmadi: liste.length })
    for (let i = 0; i < liste.length && Date.now() - t0 < sureMs; i += PARALEL) {
      await Promise.all(liste.slice(i, i + PARALEL).map(async (is) => {
        let durum = 'hata'
        try { durum = await tarlayiIsle(is, { db, bot, gece, mod }) } catch (e) {
          console.error(`[don] tarla işlenemedi: ${e.message}`) // sohbet no ve konum loga yazılmaz
        }
        ozet[durum]++
        ozet.bakilmadi--
      }))
    }
  } catch (e) {
    ozet.gorevHatasi = e.message
    throw e
  } finally {
    await db('don_gorev_bitir', { p_id: gorev, p_ozet: ozet }).catch((e) => console.error(`[don] özet yazılamadı: ${e.message}`))
  }
  return { gece, mod, ...ozet }
}
