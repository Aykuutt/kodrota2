// Eskiyen dönem için çiftçiye yazılanlar (akşam görevinin sonunda, uyarılardan sonra):
//  * soru: elle seçilen hassas dönem (çiçeklenme) takvime göre bitmiş görünüyor -> "Ağaçların hâlâ çiçekte mi?"
//    Cevap gelene kadar hassas dönem korunur; 21 gün cevap gelmezse takvime dönülür (urunler.js DONEM_SURE).
//  * guncelle: elle yazılan üründe dönem eskidi, don riski hesaplanamıyor -> dönemi ve eşiği güncelle
// Aynı kayıt için aynı mesaj bir kez gider (don_donem_sorulari).
import { URUNLER, DONEM_SURE, donemCoz } from '../tarla-site/src/urunler.js'
import { hamCoz, kodCevapla } from '../tarla-site/src/telegramKodu.js'
import { tarlaBasligi, metre } from './yer.mjs'
import { telegramaGonder } from './telegram-gonder.mjs'

const EVET = '✅ Evet, hâlâ öyle'
const HAYIR = 'Hayır, o dönem geçti'
const TEKRAR = '\n\n(Bu mesaj ikinci kez gelmiş olabilir.)'
const PARALEL = 5
const test = (mod) => (mod === 'test' ? '🧪 TEST\n' : '')
const derece = (v) => `${v.toLocaleString('tr-TR')} °C`

export const donemDugmesi = (metin) => metin === EVET || metin === HAYIR
// Düğmeye basılan ya da elle yazılan "evet" / "hayır": true | false | null
export function donemCevabi(metin) {
  const s = metin.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\s]/gu, '').replace(/\s+/g, ' ').trim()
  return /^evet( hâlâ öyle)?$/.test(s) ? true : /^hay[ıi]r( o dönem geçti)?$/.test(s) ? false : null
}

export function soruMetni(is, mod, tekrar) {
  const u = URUNLER[is.profil.urun], secilen = u.donemler[is.bekleyen.donem], takvim = u.donemler[is.bekleyen.takvim]
  const kimin = u.tur === 'agac' ? 'Ağaçların' : 'Bitkilerin'
  const soru = is.bekleyen.donem === 'cicek' ? `${kimin} hâlâ çiçekte mi?` : `${kimin} hâlâ "${secilen.ad}" döneminde mi?`
  return `${test(mod)}🌾 ${tarlaBasligi(is)}\n\nBu tarlada dönemi "${secilen.ad}" seçmiştin. Takvime göre bu tarihte "${takvim.ad}" olmalı; o dönem soğuğa daha dayanıklı.\n\n${soru}\n\nCevabın gelene kadar daha hassas olanı kullanıyorum: ${secilen.ad}, zarar ${derece(secilen.t10)} ve altında başlar. ${DONEM_SURE.cevap} gün cevap gelmezse takvime dönerim.${tekrar ? TEKRAR : ''}`
}

export const guncelleMetni = (isler, mod, tekrar) =>
  `${test(mod)}📝 Dönem bilgisi eskidi\n\nŞu tarla${isler.length > 1 ? 'larda' : 'da'} kayıtlı dönem artık güncel değil. Eski don eşiğini kullanmıyorum, bu yüzden don riskini hesaplayamıyorum ve uyarı gönderemiyorum:\n${isler.slice(0, 20).map((i) => `• ${[i.ad, i.profil.urunAdi, i.yer].filter(Boolean).join(' · ')}`).join('\n')}\n\nSitede (tarla-ajani.vercel.app) tarlanın profilini aç; dönemi ve biliyorsan kaç derecede zarar gördüğünü güncelle.${tekrar ? TEKRAR : ''}`

// Botun anlık cevabına eklenen satır: elle seçilen dönem sorgulanıyorsa ya da artık kullanılmıyorsa sessiz kalınmaz
export function donemNotu(kod) {
  const { profil: ham } = hamCoz(kod)
  const c = donemCoz(ham)
  if (!ham.donemElle || (!c.sor && c.profil.donem === ham.donem)) return ''
  const d = URUNLER[ham.urun].donemler
  return `\n\nℹ️ Dönemi "${d[ham.donem].ad}" seçmiştin; takvime göre bu tarihte "${d[c.takvim ?? c.profil.donem].ad}" olmalı. ${c.sor ? 'Şimdilik senin seçtiğini' : 'Artık takvimdekini'} kullanıyorum. Tarlanda farklıysa sitede güncelleyip "Telegram'a bağla"ya yeniden bas.`
}

export async function sorulariGonder({ isler, db, bot, mod, sureVar, ozet }) {
  const kisiler = new Map()
  for (const is of isler) if (is.bekleyen) kisiler.set(is.chat, [...(kisiler.get(is.chat) || []), is])
  const ustlen = (is) => db('don_soru_sahiplen', {
    p_anahtar: is.anahtar, p_tur: is.bekleyen.tur, p_donem_anahtari: is.bekleyen.anahtar, p_donem: is.bekleyen.donem,
    p_chat: is.chat, p_tarla: is.tarla, p_abone: is.abone,
  })
  const bitir = (id, g) => db('don_soru_sonuc', { p_id: id, p_durum: g.durum, p_hata: g.hata ?? null })

  const kisiyeYaz = async ([chat, l]) => {
    // Eskiyen tarlaların hepsi tek mesajda
    const eski = []
    for (const is of l.filter((x) => x.bekleyen.tur === 'guncelle')) {
      const k = await ustlen(is)
      if (k) eski.push({ is, ...k })
    }
    if (eski.length) {
      const g = await telegramaGonder(bot, chat, guncelleMetni(eski.map((x) => x.is), mod, eski.some((x) => x.belirsiz)))
      for (const x of eski) await bitir(x.id, g)
      if (g.durum === 'gonderildi') ozet.hatirlatma++
    }
    // Cevap son soruya sayıldığı için bir sohbette aynı anda tek açık soru olur; sıradaki sonraki akşam sorulur
    for (const is of l.filter((x) => x.bekleyen.tur === 'soru')) {
      const k = await ustlen(is)
      if (!k) continue
      const g = await telegramaGonder(bot, chat, soruMetni(is, mod, k.belirsiz), { keyboard: [[{ text: EVET }], [{ text: HAYIR }]], resize_keyboard: true, one_time_keyboard: true })
      await bitir(k.id, g)
      if (g.durum === 'gonderildi') ozet.soru++
      break
    }
  }

  const liste = [...kisiler]
  for (let i = 0; i < liste.length && sureVar(); i += PARALEL) {
    await Promise.all(liste.slice(i, i + PARALEL).map((x) => kisiyeYaz(x).catch((e) => {
      ozet.soruHatasi++
      console.error(`[don] dönem sorusu gönderilemedi: ${e.message}`)
    })))
  }
}

// Çiftçi düğmeye bastı. sabit: sabitlenmiş mesajdaki tarla; koduYaz: o mesajdaki kodu yeniler
export async function donemCevapla({ chat, evet, db, sabit, koduYaz, yaz }) {
  const klavye = { remove_keyboard: true }
  const s = await db('don_acik_soru', { p_chat: chat })
  if (!s) return yaz(chat, 'Şu an cevabını beklediğim bir soru yok. Bana "Bu gece don var mı?" diye sorabilirsin.', klavye)
  const oldu = await db('don_donem_cevap', { p_id: s.id, p_chat: chat, p_cevap: evet ? 'evet' : 'hayir', p_kod: s.kod ? kodCevapla(s.kod, evet) : null })
  if (!oldu) return yaz(chat, 'Bu soruya zaten cevap vermiştin.', klavye)

  // Sabitlenen mesaj aynı tarlaysa oradaki kod da yenilensin: "Bu gece don var mı?" aynı dönemi kullansın
  if (sabit?.kod) {
    const t = hamCoz(sabit.kod)
    const [lat, lon] = s.anahtar.split(':')[1].split('_').map((v) => v / 1e4)
    if (metre(t, { lat, lon }) < 150 && t.profil.donemElle && t.profil.donem === s.donem) await koduYaz(kodCevapla(sabit.kod, evet))
  }
  const urun = s.urun || (s.kod && hamCoz(s.kod).profil.urun)
  const ad = URUNLER[urun]?.donemler[s.donem]?.ad
  const site = s.kod ? '' : ' Sitedeki profilinden de güncellersen kurumun da aynısını görür.'
  return yaz(chat, evet
    ? `Tamam, ${ad ? `"${ad}"` : 'seçtiğin'} dönemiyle devam ediyorum. ${DONEM_SURE.elle} gün sonra hâlâ farklıysa yine sorarım.`
    : `Tamam, bundan sonra takvimdeki dönemi kullanıyorum.${site}`, klavye)
}
