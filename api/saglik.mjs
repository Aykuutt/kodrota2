// Vercel fonksiyonu: GET /api/saglik -> sunucu ayakta mı, CDSE bilgileri tanımlı mı
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.status(200).json({
    durum: 'ok',
    cdse: Boolean(process.env.CDSE_CLIENT_ID && process.env.CDSE_CLIENT_SECRET),
    // Bot: anahtar doğru biçimde mi ve hangi bota ait (bot numarası herkese açıktır, anahtar gösterilmez)
    telegram: {
      bicimDogru: /^\d{6,}:[\w-]{20,}$/.test(process.env.TELEGRAM_BOT_TOKEN || ''),
      botNo: (process.env.TELEGRAM_BOT_TOKEN || '').match(/(\d{6,}):/)?.[1] || null,
      sesliSoru: Boolean(process.env.GROQ_API_KEY || (process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION)),
      sesliCevap: Boolean(process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION),
    },
  })
}
