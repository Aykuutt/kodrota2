// Sabah sorusu: "Dün gece don vurdu mu?" Uyarıların tutup tutmadığını çiftçinin kendi cevabıyla ölçer.
// Sadece o gece uyarısı kesin gitmiş tarlaya, ertesi sabah bir kez sorulur; cevap o gecenin kaydına yazılır (don_uyarilari).
// Sınırı: uyarı gitmeyen geceler sorulmaz, bu yüzden kaçırılan donu bu yöntem göstermez.
import { koordinat } from './yer.mjs'
import { telegramaGonder } from './telegram-gonder.mjs'

const PARALEL = 5
const CEVAPLAR = { vurdu: 'Evet, vurdu', vurmadi: 'Hayır', bilmiyor: 'Bilmiyorum' }
const VERI = /^don:([0-9a-f-]{36}):(vurdu|vurmadi|bilmiyor)$/
const CEVAP_SATIRI = '\n\n✅ Cevabın: '

const dugmeler = (id) => {
  const d = (c) => ({ text: CEVAPLAR[c], callback_data: `don:${id}:${c}` }) // en fazla 64 bayt
  return { inline_keyboard: [[d('vurdu'), d('vurmadi')], [d('bilmiyor')]] }
}
const derece = (v) => `${(Math.round(v * 10) / 10).toLocaleString('tr-TR')} °C`

export function sabahMetni(k, mod) {
  const [lat, lon] = k.anahtar.split(':')[1].split('_').map((v) => v / 1e4)
  const bitki = k.bitki < k.hava - 0.05 ? ` (bitki seviyesinde yaklaşık ${derece(k.bitki)})` : ''
  return `${mod === 'test' ? '🧪 TEST\n' : ''}🌅 Dün gece don vurdu mu?\n🌾 ${k.baslik || koordinat(lat, lon)}\n\nDün akşam bu tarla için don uyarısı göndermiştim. Tahminim: saat ${k.en_soguk.slice(11, 16)} civarı ${derece(k.hava)}${bitki}.\n\nCevabın kaydedilir; uyarıların ne kadar tuttuğunu ölçmek için kullanırız.`
}

// "Evet", "hayır vurmadı", "bilmiyorum" gibi elle yazılmış kısa cevap ("Hayır, yarın sulayayım mı?" cevap değil sorudur)
export function elleCevap(metin) {
  const s = metin.trim().toLocaleLowerCase('tr-TR')
  return /^(evet|hay[ıi]r|bilmiyorum)([\s.,!]|$)/.test(s) && s.split(/\s+/).length <= 3
}

// Webhook düğme cevaplarını almıyorsa sorma: çiftçi basar, cevap hiçbir yere ulaşmaz (telegram-bot/webhook-ayarla.mjs)
async function dugmelerKapali(bot) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${bot}/getWebhookInfo`, { signal: AbortSignal.timeout(10000) })
    const l = (await r.json()).result?.allowed_updates
    return !!l?.length && !l.includes('callback_query')
  } catch {
    return false // bilinmiyor
  }
}

export async function sabahGorevi({ db, bot, mod, testChat, sureMs, simdi = new Date() }) {
  const t0 = Date.now()
  const yerel = new Date(+simdi + 3 * 36e5).toISOString() // Türkiye hep UTC+3
  if (yerel.slice(11, 13) < '09') throw new Error("Sabah sorusu 09.00'dan önce gönderilmez")
  const gece = yerel.slice(0, 10) // gecenin bittiği gün: bugün
  const gorev = await db('don_gorev_basla', { p_gece: gece, p_mod: mod, p_tur: 'sabah' })
  const ozet = { toplam: 0, soruldu: 0, hata: 0, belirsiz: 0, atlandi: 0, bakilmadi: 0 }

  const sor = async (k) => {
    if (!(await db('don_sabah_sahiplen', { p_id: k.id }))) return 'atlandi' // başka görev aldı ya da çiftçi bu arada kapattı
    const g = await telegramaGonder(bot, k.chat, sabahMetni(k, mod), dugmeler(k.id))
    if (g.durum !== 'gonderildi') console.error(`[sabah] soru gitmedi: ${g.hata}`)
    await db('don_sabah_sonuc', { p_id: k.id, p_durum: g.durum })
    return g.durum === 'gonderildi' ? 'soruldu' : g.durum
  }

  try {
    const liste = await db('don_sabah_listesi', { p_gece: gece, p_mod: mod, p_chat: mod === 'test' ? testChat : null })
    ozet.toplam = ozet.bakilmadi = liste.length
    if (liste.length && (await dugmelerKapali(bot))) throw new Error('Webhook düğme cevaplarını almıyor: node telegram-bot/webhook-ayarla.mjs çalıştırılmalı')
    for (let i = 0; i < liste.length && Date.now() - t0 < sureMs; i += PARALEL) {
      await Promise.all(liste.slice(i, i + PARALEL).map(async (k) => {
        let durum = 'hata'
        try { durum = await sor(k) } catch (e) { console.error(`[sabah] ${e.message}`) } // sohbet no ve konum loga yazılmaz
        ozet[durum]++
        ozet.bakilmadi--
      }))
    }
  } catch (e) {
    ozet.gorevHatasi = e.message
    throw e
  } finally {
    await db('don_gorev_bitir', { p_id: gorev, p_ozet: ozet }).catch((e) => console.error(`[sabah] özet yazılamadı: ${e.message}`))
  }
  return { gece, mod, ...ozet }
}

// Çiftçi düğmeye bastı (callback_query). Uyarının gittiği sohbet değilse veritabanı kabul etmez.
export async function sabahCevabi(q, { db, tg }) {
  const m = VERI.exec(q.data || ''), mesaj = q.message
  // Her basışa cevap verilmeli, yoksa düğme Telegram'da "yükleniyor" kalır
  const bildir = (text, show_alert) => tg('answerCallbackQuery', { callback_query_id: q.id, ...(text && { text, show_alert }) })
    .catch((e) => console.error(`[sabah] ${e.message}`))
  if (!m || !mesaj?.chat) return bildir()
  const [, id, cevap] = m
  let oldu
  try {
    oldu = await db('don_sabah_cevap', { p_id: id, p_chat: mesaj.chat.id, p_cevap: cevap })
  } catch (e) {
    console.error(`[sabah] cevap yazılamadı: ${e.message}`)
    return bildir('Cevabını şu an kaydedemedim. Biraz sonra yeniden bas.', true)
  }
  if (!oldu) return bildir('Bu uyarının kaydı artık yok, cevabını kaydedemedim.', true)
  await bildir(`Kaydettim: ${CEVAPLAR[cevap]}`, false)
  if (!mesaj.text) return // mesaj artık okunamıyor; cevap yine de kayıtlı
  const text = `${mesaj.text.split(CEVAP_SATIRI)[0]}${CEVAP_SATIRI}${CEVAPLAR[cevap]}\nDeğiştirmek istersen başka düğmeye bas.`
  if (text !== mesaj.text) await tg('editMessageText', { chat_id: mesaj.chat.id, message_id: mesaj.message_id, text, reply_markup: dugmeler(id) })
}
