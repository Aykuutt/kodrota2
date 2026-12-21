// Telegram köprüsü: Telegram'a "yeni mesaj var mı?" diye sorar (long polling) ve gelenleri n8n'e aktarır.
// Dışarıya açık adres (tünel) gerekmez; bazı ağlar Cloudflare tünelini engellediği için bu yöntem kullanılır.
// n8n'deki akış "Webhook" düğümüyle başlar: POST http://localhost:5678/webhook/tarla-telegram
//
// Bot anahtarı telegram-bot/.env dosyasında durur (GitHub'a gitmez):  TELEGRAM_BOT_TOKEN=123456:ABC...
// Anahtar hiçbir yere yazdırılmaz.

import { readFileSync } from 'node:fs'

// .env içinde "TELEGRAM_BOT_TOKEN=..." satırı; anahtar ayrı bir satıra yapıştırılmışsa onu da kabul et
function anahtarOku() {
  if (process.env.TELEGRAM_BOT_TOKEN) return process.env.TELEGRAM_BOT_TOKEN.trim()
  try {
    const metin = readFileSync(new URL('./.env', import.meta.url), 'utf8')
    const esit = metin.match(/^\s*TELEGRAM_BOT_TOKEN\s*=\s*["']?(\d+:[\w-]{20,})["']?\s*$/m)
    if (esit) return esit[1]
    const yalin = metin.match(/^\s*["']?(\d+:[\w-]{20,})["']?\s*$/m)
    if (yalin) return yalin[1]
  } catch {}
  return ''
}

const TOKEN = anahtarOku()
const N8N_ADRES = process.env.N8N_TELEGRAM_WEBHOOK || 'http://localhost:5678/webhook/tarla-telegram'
if (!TOKEN) {
  console.error('[köprü] telegram-bot/.env içinde TELEGRAM_BOT_TOKEN yok.')
  process.exit(1)
}
const API = `https://api.telegram.org/bot${TOKEN}`

// Kurum bağlantısı: site, kuruma bağlı çiftçinin linkine "_k<12 karakter>" ekler (bkz. tarla-site/src/bulut.js).
// Köprü bu eki görünce sohbet numarasını Supabase'deki çiftçi kaydına yazar (telegram_bagla), sonra eki silip
// mesajı n8n'e her zamanki gibi iletir. Supabase adresi ve anon anahtarı tarla-site/.env'den okunur.
function supabaseOku() {
  const ortam = { url: process.env.VITE_SUPABASE_URL, anahtar: process.env.VITE_SUPABASE_ANON_KEY }
  try {
    const metin = readFileSync(new URL('../tarla-site/.env', import.meta.url), 'utf8')
    ortam.url ||= metin.match(/^\s*VITE_SUPABASE_URL\s*=\s*(\S+)/m)?.[1]
    ortam.anahtar ||= metin.match(/^\s*VITE_SUPABASE_ANON_KEY\s*=\s*(\S+)/m)?.[1]
  } catch {}
  return ortam.url && ortam.anahtar ? ortam : null
}
const SUPABASE = supabaseOku()
const KURUM_EKI = /^\/start\s+(\S+?)_k([a-z0-9]{12})$/

async function kurumaBagla(mesaj) {
  const m = KURUM_EKI.exec(mesaj?.text || '')
  if (!m) return
  mesaj.text = `/start ${m[1]}` // n8n eski biçimi görür
  if (!SUPABASE) return console.log('[köprü] Kurum bağlantısı atlandı: tarla-site/.env içinde Supabase bilgisi yok.')
  try {
    const r = await fetch(`${SUPABASE.url.replace(/\/$/, '')}/rest/v1/rpc/telegram_bagla`, {
      method: 'POST',
      headers: { apikey: SUPABASE.anahtar, Authorization: `Bearer ${SUPABASE.anahtar}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: m[2], p_chat: mesaj.chat.id }),
      signal: AbortSignal.timeout(10000),
    })
    console.log(`[köprü] Kurum bağlantısı: ${r.ok && (await r.json()) ? 'Telegram çiftçi kaydına bağlandı' : `kayıt bulunamadı (${r.status})`}`)
  } catch (e) {
    console.error(`[köprü] Kurum bağlantısı yazılamadı: ${e.message}`)
  }
}
const bekle = (ms) => new Promise((r) => setTimeout(r, ms))

async function tg(yontem, parametre = {}) {
  const r = await fetch(`${API}/${yontem}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parametre),
    signal: AbortSignal.timeout(65000),
  })
  const j = await r.json()
  if (!j.ok) throw new Error(`${yontem}: ${j.description || r.status}`)
  return j.result
}

// Bot Vercel'de çalışıyorsa (api/telegram.mjs) köprü devreye girmez; webhook'u silip botu bozmasın.
// Bilgisayara geri dönmek için önce: node telegram-bot/webhook-ayarla.mjs --sil
const ben = await tg('getMe')
const webhook = await tg('getWebhookInfo')
if (webhook.url?.includes('/api/telegram')) {
  console.log(`[köprü] @${ben.username} Vercel'de 7/24 çalışıyor (${webhook.url}); köprüye gerek yok.`)
  console.log('[köprü] Bilgisayardan çalıştırmak istersen önce: node telegram-bot/webhook-ayarla.mjs --sil')
  process.exit(0)
}
// Eski webhook (tünel adresi) varsa kaldır; yoksa getUpdates çalışmaz
await tg('deleteWebhook', { drop_pending_updates: false })
console.log(`[köprü] @${ben.username} dinleniyor -> ${N8N_ADRES}`)

let offset = 0
for (;;) {
  try {
    const guncellemeler = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] })
    for (const g of guncellemeler) {
      offset = g.update_id + 1
      await kurumaBagla(g.message)
      const tur = g.message?.voice ? 'ses' : g.message?.location ? 'konum' : g.message?.text ? 'yazı' : 'diğer'
      try {
        const r = await fetch(N8N_ADRES, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(g),
          signal: AbortSignal.timeout(15000),
        })
        console.log(`[köprü] ${tur} mesajı -> n8n (${r.status})`)
        if (r.status === 404) console.log('[köprü] n8n akışı yayında değil gibi: n8n\'de akışı Publish et.')
      } catch (e) {
        console.error(`[köprü] n8n'e iletilemedi: ${e.message}`)
      }
    }
  } catch (e) {
    console.error(`[köprü] Telegram'a ulaşılamadı: ${e.message}`)
    await bekle(3000)
  }
}
