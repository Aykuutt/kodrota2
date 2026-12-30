// Botu Vercel'e bağlar: Telegram mesajları artık https://tarla-ajani.vercel.app/api/telegram adresine gider (7/24).
//   node telegram-bot/webhook-ayarla.mjs          -> webhook'u kur
//   node telegram-bot/webhook-ayarla.mjs --sil    -> kaldır (bilgisayardaki köprüye geri dönmek için)
//   node telegram-bot/webhook-ayarla.mjs --durum  -> sadece durumu göster
// callback_query: mesajın altındaki düğmelere basılınca gelir ("Dün gece don vurdu mu?" cevapları)
// Bot anahtarı telegram-bot/.env dosyasından okunur ve hiçbir yere yazdırılmaz.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

let metin = ''
try { metin = readFileSync(new URL('./.env', import.meta.url), 'utf8') } catch {}
const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || metin.match(/(\d{6,}:[\w-]{20,})/)?.[1] || '').trim()
if (!TOKEN) { console.error('telegram-bot/.env içinde bot anahtarı yok.'); process.exit(1) }

const ADRES = process.env.VERIMO_WEBHOOK || 'https://tarla-ajani.vercel.app/api/telegram'
// api/telegram.mjs içindeki gizliAnahtar ile aynı hesap
const GIZLI = createHash('sha256').update(`verimo-webhook:${TOKEN}`).digest('hex').slice(0, 48)

async function tg(yontem, govde = {}) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${yontem}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde),
  })
  const j = await r.json()
  if (!j.ok) throw new Error(`${yontem}: ${j.description}`)
  return j.result
}

const islem = process.argv[2]
if (islem === '--sil') {
  await tg('deleteWebhook', { drop_pending_updates: false })
  console.log('Webhook kaldırıldı. Bilgisayardaki köprü (node telegram-bot/baslat.mjs) tekrar kullanılabilir.')
} else if (islem !== '--durum') {
  await tg('setWebhook', { url: ADRES, secret_token: GIZLI, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false })
  console.log(`Webhook kuruldu: ${ADRES}`)
}
const d = await tg('getWebhookInfo')
// Liste boşsa Telegram'ın varsayılanı geçerlidir; düğmeler de ona dahildir
const dugme = !d.allowed_updates?.length || d.allowed_updates.includes('callback_query')
console.log(`Durum: ${d.url ? `Vercel'de (${d.url})` : 'webhook yok'} · bekleyen mesaj: ${d.pending_update_count} · düğme cevapları: ${dugme ? 'açık' : "KAPALI (webhook'u yeniden kur)"}${d.last_error_message ? ` · son hata: ${d.last_error_message}` : ''}`)
