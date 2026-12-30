// Elle yapıştırırken tırnak, boşluk ya da "TELEGRAM_BOT_TOKEN=" kaçabiliyor: sadece anahtarın kendisini al
export const anahtarAyikla = (v) => String(v || '').match(/(\d{6,}:[\w-]{20,})/)?.[1] || ''

// Sonuç: { durum: 'gonderildi', mesajNo } | { durum: 'hata' } (Telegram reddetti, gitmediği kesin)
//      | { durum: 'belirsiz' } (zaman aşımı, bağlantı kopması ya da Telegram sunucu hatası)
export async function telegramaGonder(bot, chat_id, text, reply_markup) {
  for (let deneme = 0; ; deneme++) {
    let r, j
    try {
      r = await fetch(`https://api.telegram.org/bot${bot}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id, text, ...(reply_markup && { reply_markup }) }), signal: AbortSignal.timeout(20000),
      })
      j = await r.json()
    } catch (e) {
      return { durum: 'belirsiz', hata: `Telegram yanıtı alınamadı (${e.name})` }
    }
    if (j?.ok) return { durum: 'gonderildi', mesajNo: j.result?.message_id ?? null }
    if (r.status === 429 && deneme === 0 && j?.parameters?.retry_after <= 10) {
      await new Promise((c) => setTimeout(c, j.parameters.retry_after * 1000))
      continue
    }
    return { durum: r.status >= 400 && r.status < 500 ? 'hata' : 'belirsiz', hata: `Telegram ${r.status}: ${j?.description || 'bilinmeyen yanıt'}` }
  }
}
