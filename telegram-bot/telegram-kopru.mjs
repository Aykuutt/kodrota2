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

// Eski webhook (tünel adresi) varsa kaldır; yoksa getUpdates çalışmaz
const ben = await tg('getMe')
await tg('deleteWebhook', { drop_pending_updates: false })
console.log(`[köprü] @${ben.username} dinleniyor -> ${N8N_ADRES}`)

let offset = 0
for (;;) {
  try {
    const guncellemeler = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] })
    for (const g of guncellemeler) {
      offset = g.update_id + 1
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
