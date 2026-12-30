// Otomatik don uyarısının işi: tarlaları oku, risk.js'teki don kuralını sadece önümüzdeki geceye uygula,
// riskli olana Telegram'dan yaz, sonucu kaydet. Kural burada tekrar yazılmaz, risk.js'ten çağrılır.

import { havaGetir, donHesapla, SEVIYE_ADI, GUVEN_ADI, HAVA_KAYNAK } from '../tarla-site/src/risk.js'
import { donemCoz, soruAnahtari, guncelleAnahtari } from '../tarla-site/src/urunler.js'
import { hamCoz, kodTarihle } from '../tarla-site/src/telegramKodu.js'
import { yerAdi } from '../tarla-site/src/yerAdi.js'
import { geceTarihi, geceyeKes } from './gece.mjs'
import { koordinat, tarlaBasligi, metre } from './yer.mjs'
import { telegramaGonder } from './telegram-gonder.mjs'
import { sorulariGonder } from './don-sorulari.mjs'

const PARALEL = 5
const HAVA_SURE = 15000

const bekle = (ms) => new Promise((r) => setTimeout(r, ms))
const buyukHarf = (s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1)

// Sohbet + konum (yaklaşık 11 m). Aynı tarla iki kayıtta da dursa tek uyarı gider.
const anahtarOf = (chat, lat, lon) => `${chat}:${Math.round(lat * 1e4)}_${Math.round(lon * 1e4)}`

// Çiftçinin "hâlâ çiçekte mi?" cevabını kurumdaki tarlanın profiline uygular. Profil siteden geldiği için cevap ayrı
// durur; sitedeki seçim ile Telegram'daki cevaptan hangisi daha yeniyse o geçerlidir. (Bot kaydında cevap koda yazılır.)
function cevaplariUygula(p, sorular) {
  if (!p || p.urun === 'diger') return p
  for (const q of sorular) {
    if (!q.cevap || (p.donemElle && q.donem !== p.donem) || Date.parse(q.cevap_zamani) < Date.parse(p.donemTarih)) continue
    p = { ...p, donem: q.donem, donemElle: q.cevap === 'evet', donemTarih: q.cevap_zamani }
  }
  return p
}

// Veritabanı listesini tek biçime getirir, aynı tarlayı teke indirir ve bu gece işi bitenleri çıkarır
export function isleriHazirla({ tarlalar, aboneler, kayitlar, sorular = [] }, simdi = new Date()) {
  const isler = new Map()
  const bozuk = []
  // Bugün geçerli dönem; eskidiyse çiftçiye sorulacak ya da hatırlatılacak iş (don-sorulari.mjs)
  const donemi = (anahtar, ham, kurumda) => {
    const l = sorular.filter((q) => q.anahtar === anahtar)
    const p = kurumda ? cevaplariUygula(ham, l) : ham
    const soruldu = (p?.donemElle && l.find((q) => q.donem_anahtari === soruAnahtari(p))?.gonderildi) || null
    const c = donemCoz(p, simdi, soruldu)
    const bekleyen = c.sor ? { tur: 'soru', donem: p.donem, takvim: c.takvim, anahtar: soruAnahtari(p) }
      : c.eski ? { tur: 'guncelle', donem: p.donem, anahtar: guncelleAnahtari(p, simdi) } : null
    return { profil: c.profil, bekleyen }
  }
  for (const t of tarlalar) {
    const [lat, lon] = Array.isArray(t.merkez) ? t.merkez.map(Number) : []
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) { bozuk.push(t.id); continue }
    const anahtar = anahtarOf(t.chat, lat, lon)
    if (!isler.has(anahtar)) isler.set(anahtar, { anahtar, chat: t.chat, tarla: t.id, abone: null, kisi: t.kisi, ad: t.ad, yer: yerAdi(t) || koordinat(lat, lon), lat, lon, ...donemi(anahtar, t.profil, true), arazi: t.arazi, ilk: t.ilk })
  }
  const kurumdakiler = [...isler.values()]
  for (const a of aboneler) {
    let c
    // Tarihi olmayan eski kodda dönem, kaydın açıldığı gün seçilmiş sayılır
    try { c = hamCoz(kodTarihle(a.kod, Date.parse(a.tarih)), simdi) } catch { bozuk.push('bot kaydı'); continue }
    // Aynı çiftçinin aynı tarlası kurumda da kayıtlı: arazi bilgisi olan kurum kaydı kullanılır
    if (kurumdakiler.some((k) => k.chat === a.chat && metre(k, c) < 150)) continue
    const anahtar = anahtarOf(a.chat, c.lat, c.lon)
    isler.set(anahtar, { anahtar, chat: a.chat, tarla: null, abone: a.chat, kisi: null, ad: null, yer: a.yer || koordinat(c.lat, c.lon), lat: c.lat, lon: c.lon, ...donemi(anahtar, c.profil, false), arazi: null, ilk: false })
  }
  const durum = new Map(kayitlar.map((k) => [k.anahtar, k.denenebilir]))
  const hepsi = [...isler.values()]
  const liste = hepsi.filter((i) => durum.get(i.anahtar) !== false)
  // Önce hiç bakılmamış tarlalar, sonra yeniden denenecekler
  liste.sort((a, b) => durum.has(a.anahtar) - durum.has(b.anahtar))
  return { liste, hepsi, bozuk: bozuk.length }
}

export function mesajYaz(is, r, { mod, tekrar }) {
  return [
    ...(mod === 'test' ? ['🧪 TEST'] : []),
    `❄️ Don uyarısı · ${SEVIYE_ADI[r.seviye]} risk`,
    `🌾 ${tarlaBasligi(is)}`,
    ...(tekrar ? ['(Bu uyarı ikinci kez gelmiş olabilir.)'] : []),
    '',
    `${is.kisi ? `Merhaba ${is.kisi}. ` : ''}${r.ozet}`,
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
    if (is.profil.donemEski) return await sonuc('degerlendirilemedi', 'Dönem bilgisi eskidi, eski eşik kullanılmadı')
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
  const metin = mesajYaz(is, r, { mod, tekrar: kayit.belirsiz })
  const basladi = await db('don_gonderim_basla', { p_id: kayit.id, p_risk: { seviye: r.seviye, hava: havaC, bitki: bitkiC, enSoguk: r.enSoguk.t, guven: r.guven.seviye, baslik: tarlaBasligi(is) } })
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
  const ozet = { toplam: 0, zatenTamam: 0, gonderildi: 0, risk_yok: 0, degerlendirilemedi: 0, hata: 0, belirsiz: 0, atlandi: 0, bakilmadi: 0, soru: 0, hatirlatma: 0, soruHatasi: 0 }
  const sureVar = () => Date.now() - t0 < sureMs
  try {
    const { liste, hepsi, bozuk } = isleriHazirla(await db('don_is_listesi', { p_gece: gece, p_mod: mod, p_chat: mod === 'test' ? testChat : null }), simdi)
    Object.assign(ozet, { toplam: hepsi.length + bozuk, zatenTamam: hepsi.length - liste.length, hata: bozuk, bakilmadi: liste.length })
    for (let i = 0; i < liste.length && sureVar(); i += PARALEL) {
      await Promise.all(liste.slice(i, i + PARALEL).map(async (is) => {
        let durum = 'hata'
        try { durum = await tarlayiIsle(is, { db, bot, gece, mod }) } catch (e) {
          console.error(`[don] tarla işlenemedi: ${e.message}`) // sohbet no ve konum loga yazılmaz
        }
        ozet[durum]++
        ozet.bakilmadi--
      }))
    }
    // Uyarılar bitti; kalan sürede eskiyen dönemler sorulur
    await sorulariGonder({ isler: hepsi, db, bot, mod, sureVar, ozet })
  } catch (e) {
    ozet.gorevHatasi = e.message
    throw e
  } finally {
    await db('don_gorev_bitir', { p_id: gorev, p_ozet: ozet }).catch((e) => console.error(`[don] özet yazılamadı: ${e.message}`))
  }
  return { gece, mod, ...ozet }
}
