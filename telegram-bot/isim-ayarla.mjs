// Botun Telegram'da görünen adını ve açıklamalarını ayarlar (BotFather'a gitmeden, Bot API ile).
// Çalıştır: node telegram-bot/isim-ayarla.mjs
// Not: kullanıcı adı (@TarlaAjaniBot) bu yolla değişmez; Telegram buna izin vermez, yeni bot gerekir.
import { readFileSync } from 'node:fs'

const metin = readFileSync(new URL('./.env', import.meta.url), 'utf8')
const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || metin.match(/(\d{6,}:[\w-]{20,})/)?.[1] || '').trim()
if (!TOKEN) { console.error('telegram-bot/.env içinde bot anahtarı yok.'); process.exit(1) }

const ayarlar = [
  ['setMyName', { name: 'Verimo' }],
  ['setMyShortDescription', { short_description: 'Tarlanı izler, nedenini anlatır. Don, hastalık, yağmur, sulama, ilaçlama ve biçim zamanı.' }],
  ['setMyDescription', {
    description: 'Verimo, tarlanın gerçek hava ve uydu verisiyle çalışan sesli asistanı.\n\n'
      + 'Sesli ya da yazılı sor: "Bu gece don var mı?", "Ne zaman ilaç atayım?", "Yoncayı ne zaman biçeyim?", "Ne kadar su lazım?"\n\n'
      + 'Her cevap nedeniyle gelir. Başlamak için sitede tarlanı seçip "Telegram\'a bağla"ya bas.',
  }],
]
for (const [yontem, govde] of ayarlar) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${yontem}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde),
  })
  const j = await r.json()
  console.log(`${yontem}: ${j.ok ? 'tamam' : `olmadı (${j.description})`}`)
}
const ben = await (await fetch(`https://api.telegram.org/bot${TOKEN}/getMe`)).json()
console.log(`Bot: ${ben.result?.first_name} (@${ben.result?.username})`)
