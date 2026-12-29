// Vercel fonksiyonu: POST /api/telegram  (Telegram webhook'u)
// Bot artık bilgisayarda değil burada çalışır: 7/24, n8n ve köprü gerekmez.
//
// Tarla bilgisi: Vercel'de kalıcı hafıza yok. Bot karşılama mesajını sohbette sabitler (pin) ve
// tarla kodunu her soruda oradan okur. Böylece veritabanı gerekmez.
//
// Ortam değişkenleri (Vercel proje ayarları):
//   TELEGRAM_BOT_TOKEN                       zorunlu
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY kurum bağlantısı için (sitede zaten var)
//   GROQ_API_KEY                             varsa sesli soru yazıya çevrilir (Whisper large v3)
//   SUPABASE_SECRET_KEY                      "uyarıları aç / kapat" için (sunucu/don-abonelik.mjs)
//   AZURE_SPEECH_KEY, AZURE_SPEECH_REGION    varsa cevap sesli de gönderilir (Türkçe sinirsel ses)
// Webhook'u kurmak/kaldırmak: node telegram-bot/webhook-ayarla.mjs [--sil]

import { createHash } from 'node:crypto'
import { havaGetir } from '../tarla-site/src/risk.js'
import { cevapYaz, tarlaOf } from './risk.mjs'
import { uyariKomutu, uyariIsle, uyariNotu } from '../sunucu/don-abonelik.mjs'

// Elle yapıştırırken tırnak, boşluk ya da "TELEGRAM_BOT_TOKEN=" kaçabiliyor: sadece anahtarın kendisini al
export const anahtarAyikla = (v) => String(v || '').match(/(\d{6,}:[\w-]{20,})/)?.[1] || ''
const BOT = anahtarAyikla(process.env.TELEGRAM_BOT_TOKEN)
const API = `https://api.telegram.org/bot${BOT}`
const SUPA_URL = (process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const SUPA_ANON = process.env.VITE_SUPABASE_ANON_KEY
const GROQ = process.env.GROQ_API_KEY
const AZ_KEY = process.env.AZURE_SPEECH_KEY
const AZ_BOLGE = process.env.AZURE_SPEECH_REGION
const AZ_SES = process.env.AZURE_SPEECH_VOICE || 'tr-TR-EmelNeural'

// Webhook gizli anahtarı bot anahtarından türetilir; ayrı bir ortam değişkeni gerekmez.
// telegram-bot/webhook-ayarla.mjs aynı hesabı yapar.
export const gizliAnahtar = (token) => createHash('sha256').update(`verimo-webhook:${token}`).digest('hex').slice(0, 48)

const KOD = /^\/start\s+(-?[0-9a-z]{1,8}_-?[0-9a-z]{1,8}_[a-z][0-9a][0-9][0-9])(?:_k([a-z0-9]{12}))?$/
const SABIT_KOD = /Tarla kodu: (\S+)/
const SABIT_KONUM = /Konum: (-?\d+\.\d+,-?\d+\.\d+)/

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

async function tarlaOku(chat_id) {
  const sabit = (await tg('getChat', { chat_id })).pinned_message
  if (!sabit?.from?.is_bot || !sabit.text) return null
  const kod = SABIT_KOD.exec(sabit.text)?.[1]
  if (kod) return { kod }
  const konum = SABIT_KONUM.exec(sabit.text)?.[1]
  return konum ? { konum } : null
}

async function kurumaBagla(token, chat) {
  if (!SUPA_URL || !SUPA_ANON) {
    console.log('[telegram] kurum bağlantısı atlandı: Supabase bilgisi yok')
    return false
  }
  const r = await fetch(`${SUPA_URL}/rest/v1/rpc/telegram_bagla`, {
    method: 'POST',
    // Eski anon anahtarı JWT'dir (eyJ...); yeni sb_publishable_ anahtarı Authorization ile gönderilmez
    headers: { apikey: SUPA_ANON, ...(SUPA_ANON.startsWith('eyJ') && { Authorization: `Bearer ${SUPA_ANON}` }), 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token, p_chat: chat }),
    signal: AbortSignal.timeout(10000),
  }).catch((e) => ({ ok: false, status: e.message }))
  const baglandi = r.ok && (await r.json()) === true
  console.log(`[telegram] kurum bağlantısı: ${baglandi ? 'bağlandı' : `kayıt yok (${r.status})`}`)
  return baglandi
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
    c = cevapYaz(hava, t.profil, soru)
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
    const kurumda = k[2] ? await kurumaBagla(k[2], chat) : false
    const not = await uyariNotu({ chat, kod: k[1], kurumda })
    return kaydetVeSabitle(chat, `Merhaba ${ad}! Tarlan kaydedildi 🌱\n\nBana sesli mesajla ya da yazarak soru sorabilirsin. Örneğin:\n• "Bu gece don var mı?"\n• "Tarlayı sulayayım mı?"\n• "Yarın ilaç atabilir miyim?"${not}\n\n📌 Tarla kodu: ${k[1]}`)
  }
  if (m.location) {
    const konum = `${m.location.latitude.toFixed(5)},${m.location.longitude.toFixed(5)}`
    const not = await uyariNotu({ chat, kod: null })
    return kaydetVeSabitle(chat, `Konumun kaydedildi 📍\nŞimdilik ürününü elma varsayıyorum. Ürününü seçmek için sitede tarlanı seçip "Telegram'a bağla"ya bas.\n\nŞimdi sor: "Bu gece don var mı?"${not}\n\n📌 Konum: ${konum}`)
  }

  if (metin === '/sohbetno') return yaz(chat, `Sohbet numaran: ${chat}`)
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
  } catch (e) {
    console.error(`[telegram] ${e.message}`)
  }
  // Hata olsa da 200 dön: yoksa Telegram aynı mesajı tekrar tekrar gönderir
  return res.status(200).json({ ok: true })
}
