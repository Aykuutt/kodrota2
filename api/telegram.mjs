// Vercel fonksiyonu: POST /api/telegram  (Telegram webhook'u)
// Bot artık bilgisayarda değil burada çalışır: 7/24, n8n ve köprü gerekmez.
//
// Tarla bilgisi: Vercel'de kalıcı hafıza yok. Bot karşılama mesajını sohbette sabitler (pin) ve
// tarla kodunu her soruda oradan okur. Böylece veritabanı gerekmez.
//
// Ortam değişkenleri (Vercel proje ayarları):
//   TELEGRAM_BOT_TOKEN                       zorunlu
//   VITE_SUPABASE_URL, SUPABASE_SECRET_KEY   kurum bağlantısı ve "uyarıları aç / kapat" için
//   GROQ_API_KEY                             varsa sesli soru yazıya çevrilir (Whisper large v3)
//   AZURE_SPEECH_KEY, AZURE_SPEECH_REGION    varsa cevap sesli de gönderilir (Türkçe sinirsel ses)
// Webhook'u kurmak/kaldırmak: node telegram-bot/webhook-ayarla.mjs [--sil]

import { createHash } from 'node:crypto'
import { havaGetir } from '../tarla-site/src/risk.js'
import { KOD_BICIM, kodTarihle } from '../tarla-site/src/telegramKodu.js'
import { yerAdi } from '../tarla-site/src/yerAdi.js'
import { cevapYaz, tarlaOf } from './risk.mjs'
import { rpc, gizliAnahtarVar } from '../sunucu/supabase.mjs'
import { uyariKomutu, uyariIsle, uyariNotu } from '../sunucu/don-abonelik.mjs'
import { donemCevabi, donemDugmesi, donemCevapla, donemNotu } from '../sunucu/don-sorulari.mjs'
import { sabahCevabi, elleCevap } from '../sunucu/sabah-gorevi.mjs'
import { anahtarAyikla } from '../sunucu/telegram-gonder.mjs'
import { yerBul, tarlaBasligi, metre } from '../sunucu/yer.mjs'

const BOT = anahtarAyikla(process.env.TELEGRAM_BOT_TOKEN)
const API = `https://api.telegram.org/bot${BOT}`
const GROQ = process.env.GROQ_API_KEY
const AZ_KEY = process.env.AZURE_SPEECH_KEY
const AZ_BOLGE = process.env.AZURE_SPEECH_REGION
const AZ_SES = process.env.AZURE_SPEECH_VOICE || 'tr-TR-EmelNeural'

// Webhook gizli anahtarı bot anahtarından türetilir; ayrı bir ortam değişkeni gerekmez.
// telegram-bot/webhook-ayarla.mjs aynı hesabı yapar.
export const gizliAnahtar = (token) => createHash('sha256').update(`verimo-webhook:${token}`).digest('hex').slice(0, 48)

// Sonda kuruma bağlama anahtarı olabilir. 12 karakterliler eski sürümdendir, artık geçmez; çiftçi yeniden bağlamaya yönlendirilir.
const KOD = new RegExp(`^/start\\s+(${KOD_BICIM})(?:_k([a-z0-9]{12,32}))?$`)
// Sabitlenen mesajın satırları
const SABIT_KOD = /^📌 Tarla kodu: (\S+)$/m
const SABIT_KONUM = /^📌 Konum: (-?\d+\.\d+,-?\d+\.\d+)$/m
const SABIT_YER = /^📍 Yer: (.+)$/m
const SABIT_AD = /^🌾 Tarla: (.+)$/m

async function tg(yontem, govde) {
  const r = await fetch(`${API}/${yontem}`, {
    method: 'POST',
    ...(govde instanceof FormData ? { body: govde } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) }),
    signal: AbortSignal.timeout(20000),
  })
  const j = await r.json()
  if (!j.ok) throw new Error(`${yontem}: ${j.description || r.status}`)
  return j.result
}
const yaz = (chat_id, text, reply_markup) => tg('sendMessage', { chat_id, text, ...(reply_markup && { reply_markup }) })

// Karşılama mesajını gönderip sabitler; tarla bilgisi bu mesajda durur
async function kaydetVeSabitle(chat_id, text) {
  const m = await yaz(chat_id, text)
  await tg('pinChatMessage', { chat_id, message_id: m.message_id, disable_notification: true }).catch((e) => console.error(`[telegram] sabitlenemedi: ${e.message}`))
}

// { kod | konum, ad, yer, mesajNo, metin } ya da null
async function tarlaOku(chat_id) {
  const sabit = (await tg('getChat', { chat_id })).pinned_message
  if (!sabit?.from?.is_bot || !sabit.text) return null
  const metin = sabit.text
  const kod = SABIT_KOD.exec(metin)?.[1], konum = SABIT_KONUM.exec(metin)?.[1]
  if (!kod && !konum) return null
  // Eski kodda dönemin seçildiği gün yok: tarlanın bağlandığı gün (mesajın tarihi) seçilmiş sayılır
  const tarla = { ...(kod ? { kod: kodTarihle(kod, sabit.date * 1000) } : { konum }), ad: SABIT_AD.exec(metin)?.[1], yer: SABIT_YER.exec(metin)?.[1], mesajNo: sabit.message_id, metin }
  if (!tarla.yer) await yerEkle(chat_id, tarla)
  return tarla
}

// Sabitlenen mesajdaki kodu ve yeri yeniler (mesaj sabit kalır)
async function sabitiYenile(chat_id, tarla) {
  const koy = (m, re, satir) => (re.test(m) ? m.replace(re, () => satir) : `${m}\n${satir}`)
  let text = tarla.metin
  if (tarla.yer) text = koy(text, SABIT_YER, `📍 Yer: ${tarla.yer}`)
  if (tarla.kod) text = koy(text, SABIT_KOD, `📌 Tarla kodu: ${tarla.kod}`)
  if (text === tarla.metin) return
  tarla.metin = text
  await tg('editMessageText', { chat_id, message_id: tarla.mesajNo, text }).catch((e) => console.error(`[telegram] sabit mesaj yenilenemedi: ${e.message}`))
}

// Yer adı eklenmeden önce bağlanmış tarla: adı bir kez bulup sabitlenen mesaja yaz, sonraki sorularda oradan oku
async function yerEkle(chat_id, tarla) {
  try {
    const t = tarlaOf(tarla)
    tarla.yer = await yerBul(t.lat, t.lon)
    await sabitiYenile(chat_id, tarla)
    if (tarla.kod && gizliAnahtarVar()) await rpc('don_abone_tasi', { p_chat: chat_id, p_kod: tarla.kod, p_yer: tarla.yer })
  } catch (e) {
    console.error(`[telegram] yer adı eklenemedi: ${e.message}`)
  }
}

// Gizli anahtarla çağrılır: telegram_bagla tarayıcıya kapalıdır (supabase/sema.sql)
async function kurumaBagla(token, chat) {
  try {
    const baglandi = (await rpc('telegram_bagla', { p_token: token, p_chat: chat })) === true
    console.log(`[telegram] kurum bağlantısı: ${baglandi ? 'bağlandı' : 'kayıt yok'}`)
    return baglandi
  } catch (e) {
    console.error(`[telegram] kurum bağlantısı kurulamadı: ${e.message}`)
    return false
  }
}

// Bu tarla sohbete bağlı kurum kaydında varsa adı ve yeri: { ad, yer } ya da null
async function kurumTarlasi(chat, t) {
  if (!gizliAnahtarVar()) return null
  try {
    const l = await rpc('don_sohbet_tarlalari', { p_chat: chat })
    const x = l.find((k) => Array.isArray(k.merkez) && metre(t, { lat: +k.merkez[0], lon: +k.merkez[1] }) < 150)
    return x ? { ad: x.ad?.replace(/\s+/g, ' ').trim(), yer: yerAdi(x) } : null
  } catch (e) {
    console.error(`[telegram] tarla adı okunamadı: ${e.message}`)
    return null
  }
}

// Telegram sesi (ogg/opus) -> yazı. GROQ_API_KEY varsa Groq Whisper, yoksa Azure Speech (aynı Azure anahtarı).
async function sesiYaziyaCevir(file_id) {
  const dosya = await tg('getFile', { file_id })
  const ses = await (await fetch(`https://api.telegram.org/file/bot${BOT}/${dosya.file_path}`, { signal: AbortSignal.timeout(20000) })).arrayBuffer()
  if (!GROQ) {
    // Azure kısa ses tanıma: en fazla 60 sn, ogg/opus doğrudan kabul edilir
    const r = await fetch(`https://${AZ_BOLGE}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=tr-TR&format=simple`, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': AZ_KEY, 'Content-Type': 'audio/ogg; codecs=opus', Accept: 'application/json' },
      body: ses,
      signal: AbortSignal.timeout(30000),
    })
    if (!r.ok) throw new Error(`Azure STT ${r.status}`)
    const j = await r.json()
    return j.RecognitionStatus === 'Success' ? String(j.DisplayText || '').trim() : ''
  }
  const form = new FormData()
  form.append('file', new Blob([ses], { type: 'audio/ogg' }), 'ses.ogg')
  form.append('model', 'whisper-large-v3')
  form.append('language', 'tr')
  form.append('response_format', 'json')
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${GROQ}` }, body: form, signal: AbortSignal.timeout(30000),
  })
  if (!r.ok) throw new Error(`Groq ${r.status}`)
  return String((await r.json()).text || '').trim()
}

// Cevap metni -> Azure Türkçe ses (ogg/opus, Telegram sesli mesajı olarak çalınır)
const xml = (s) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c])
async function seslendir(metin) {
  const r = await fetch(`https://${AZ_BOLGE}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': AZ_KEY,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'ogg-24khz-16bit-mono-opus',
      'User-Agent': 'verimo-bot',
    },
    body: `<speak version="1.0" xml:lang="tr-TR"><voice name="${AZ_SES}">${xml(metin.slice(0, 1500))}</voice></speak>`,
    signal: AbortSignal.timeout(20000),
  })
  if (!r.ok) throw new Error(`Azure ${r.status}`)
  return r.arrayBuffer()
}

async function soruyaCevap(chat_id, tarla, soru) {
  let c
  try {
    const t = tarlaOf(tarla)
    const hava = await havaGetir(t.lat, t.lon)
    c = cevapYaz(hava, t.profil, soru, tarla)
    if (tarla.kod) c.yazi += donemNotu(tarla.kod)
    if (t.varsayilan) c.yazi += '\n\nNot: Ürünün bilinmediği için elma varsaydım. Ürününü seçmek için sitede tarlanı seçip "Telegram\'a bağla"ya bas.'
  } catch (e) {
    console.error(`[telegram] cevap: ${e.message}`)
    return yaz(chat_id, 'Şu an hava verisine ulaşamadım, biraz sonra tekrar dene.')
  }
  await yaz(chat_id, `🗣️ "${soru}"\n\n${c.yazi}`)
  if (AZ_KEY && AZ_BOLGE && c.ses) {
    try {
      const form = new FormData()
      form.append('chat_id', String(chat_id))
      form.append('voice', new Blob([await seslendir(c.ses)], { type: 'audio/ogg' }), 'verimo.ogg')
      await tg('sendVoice', form)
    } catch (e) {
      console.error(`[telegram] ses: ${e.message}`)
    }
  }
}

async function isle(m) {
  const chat = m.chat?.id
  if (!chat) return
  const ad = m.from?.first_name || ''
  const metin = (m.text || '').trim()

  const k = KOD.exec(metin)
  if (k) {
    const kod = kodTarihle(k[1], Date.now())
    let t
    try { t = tarlaOf({ kod }) } catch { return yaz(chat, 'Bu tarla bağlantısını okuyamadım. Sitede tarlanı açıp "Telegram\'a bağla"ya yeniden bas.') }
    const kurumda = k[2] ? await kurumaBagla(k[2], chat) : false
    const kayit = await kurumTarlasi(chat, t)
    const yer = kayit?.yer || (await yerBul(t.lat, t.lon))
    const not = await uyariNotu({ chat, kod, yer, kurumda })
    const kurumNotu = k[2] && !kurumda ? '\n\n⚠️ Kurumunla Telegram bağlantın kurulamadı: bağlantının süresi dolmuş ya da daha önce kullanılmış olabilir. Siteyi yenile, "Telegram\'a bağla"ya yeniden bas.' : ''
    return kaydetVeSabitle(chat, `Merhaba ${ad}! Tarlan kaydedildi 🌱\n${tarlaBasligi({ ad: kayit?.ad, profil: t.profil, yer })}\n\nBana sesli mesajla ya da yazarak soru sorabilirsin. Örneğin:\n• "Bu gece don var mı?"\n• "Tarlayı sulayayım mı?"\n• "Yarın ilaç atabilir miyim?"${not}${kurumNotu}\n\nYer adı: © OpenStreetMap\n${kayit?.ad ? `🌾 Tarla: ${kayit.ad}\n` : ''}📍 Yer: ${yer}\n📌 Tarla kodu: ${kod}`)
  }
  if (m.location) {
    const { latitude, longitude } = m.location
    const konum = `${latitude.toFixed(5)},${longitude.toFixed(5)}`
    const yer = await yerBul(latitude, longitude)
    const not = await uyariNotu({ chat, kod: null })
    return kaydetVeSabitle(chat, `Konumun kaydedildi: ${yer} 📍\nŞimdilik ürününü elma varsayıyorum. Ürününü seçmek için sitede tarlanı seçip "Telegram'a bağla"ya bas.\n\nŞimdi sor: "Bu gece don var mı?"${not}\n\nYer adı: © OpenStreetMap\n📍 Yer: ${yer}\n📌 Konum: ${konum}`)
  }

  if (metin === '/sohbetno') return yaz(chat, `Sohbet numaran: ${chat}`)
  // Sabah sorusunun cevabı düğmeyle alınır. Elle yazılan "evet" hangi soruya, hangi tarlaya belli olmaz.
  const sabahaCevap = async (m) => elleCevap(m) && !donemDugmesi(m) && (await rpc('don_sabah_bekleyen', { p_chat: chat }).catch(() => false))
  const dugmeIste = () => yaz(chat, 'Cevabını kaydedebilmem için "Dün gece don vurdu mu?" mesajının altındaki düğmelerden birine bas.')
  if (await sabahaCevap(metin)) return dugmeIste()
  const evet = donemCevabi(metin)
  if (evet !== null) {
    try {
      const sabit = await tarlaOku(chat).catch(() => null)
      const koduYaz = (kod) => sabitiYenile(chat, Object.assign(sabit, { kod }))
      return await donemCevapla({ chat, evet, db: rpc, sabit, koduYaz, yaz })
    } catch (e) {
      console.error(`[telegram] dönem cevabı: ${e.message}`)
      return yaz(chat, 'Cevabını şu an kaydedemedim. Biraz sonra düğmeye tekrar basar mısın?')
    }
  }
  const uyari = (komut) => uyariIsle(komut, { chat, ozel: m.chat.type === 'private', tarlaOku: () => tarlaOku(chat), yaz })
  const komut = uyariKomutu(metin)
  if (komut) return uyari(komut)

  const tarla = await tarlaOku(chat)
  if (!tarla) {
    return yaz(chat, `Merhaba ${ad}! Ben Verimo 🌱\n\nÖnce tarlanı tanımam lazım:\n1) tarla-ajani.vercel.app adresinde tarlanı seç ve "Telegram'a bağla"ya bas, ya da\n2) bana 📎 → Konum ile tarlanın konumunu gönder.`)
  }

  const ses = m.voice || m.audio
  if (ses) {
    if (!GROQ && !(AZ_KEY && AZ_BOLGE)) return yaz(chat, 'Sesli mesajı şu an anlayamıyorum. Sorunu yazarak sorar mısın? Örneğin: "Bu gece don var mı?"')
    let soru = ''
    try {
      soru = await sesiYaziyaCevir(ses.file_id)
    } catch (e) {
      console.error(`[telegram] yazıya çevirme: ${e.message}`)
    }
    if (!soru) return yaz(chat, 'Sesini anlayamadım. Bir daha söyler misin, ya da yazarak sorar mısın?')
    const sesliKomut = uyariKomutu(soru)
    if (sesliKomut === 'ac' || sesliKomut === 'kapat') return uyari(sesliKomut)
    if (await sabahaCevap(soru)) return dugmeIste()
    return soruyaCevap(chat, tarla, soru)
  }
  if (metin && !metin.startsWith('/')) return soruyaCevap(chat, tarla, metin)
  return yaz(chat, 'Sesli mesajla ya da yazarak soru sorabilirsin: "Bu gece don var mı?"')
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ hata: 'Sadece POST.' })
  if (!BOT) return res.status(500).json({ hata: 'TELEGRAM_BOT_TOKEN tanımlı değil.' })
  if (req.headers['x-telegram-bot-api-secret-token'] !== gizliAnahtar(BOT)) return res.status(401).end()
  try {
    const g = typeof req.body === 'string' ? JSON.parse(req.body) : req.body
    if (g?.message) await isle(g.message)
    else if (g?.callback_query) await sabahCevabi(g.callback_query, { db: rpc, tg })
  } catch (e) {
    console.error(`[telegram] ${e.message}`)
  }
  // Hata olsa da 200 dön: yoksa Telegram aynı mesajı tekrar tekrar gönderir
  return res.status(200).json({ ok: true })
}
