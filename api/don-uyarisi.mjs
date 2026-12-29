// Vercel fonksiyonu: GET /api/don-uyarisi -> her akşam don uyarısı (vercel.json "crons": 15.00 ve 16.00 UTC =
// Türkiye 18.00 ve 19.00). İkinci çalışma sadece bakılmamış ya da hata vermiş tarlaları dener.
// Yetki: Authorization: Bearer <CRON_SECRET> (Vercel zamanlanmış görevde kendisi ekler).
// Ortam: CRON_SECRET, SUPABASE_SECRET_KEY, VITE_SUPABASE_URL, TELEGRAM_BOT_TOKEN, TEST_CHAT_ID,
//        DON_UYARI_MODU ("canli" yazılmadıkça test modu)

import { createHash, timingSafeEqual } from 'node:crypto'
import { anahtarAyikla } from './telegram.mjs'
import { rpc, gizliAnahtarVar } from '../sunucu/supabase.mjs'
import { uyariModu, testSohbeti } from '../sunucu/uyari-modu.mjs'
import { donGorevi } from '../sunucu/don-gorevi.mjs'

const ozetle = (s) => createHash('sha256').update(String(s)).digest()

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ hata: 'Sadece GET.' })
  const gizli = process.env.CRON_SECRET || ''
  if (gizli.length < 16) return res.status(500).json({ hata: 'CRON_SECRET tanımlı değil ya da 16 karakterden kısa.' })
  if (!timingSafeEqual(ozetle(req.headers.authorization || ''), ozetle(`Bearer ${gizli}`))) return res.status(401).json({ hata: 'Yetki yok.' })

  const bot = anahtarAyikla(process.env.TELEGRAM_BOT_TOKEN)
  if (!bot) return res.status(500).json({ hata: 'TELEGRAM_BOT_TOKEN tanımlı değil.' })
  if (!gizliAnahtarVar()) return res.status(500).json({ hata: 'SUPABASE_SECRET_KEY tanımlı değil ya da sb_secret_ ile başlamıyor.' })
  const mod = uyariModu(), testChat = testSohbeti()
  if (mod === 'test' && testChat === null) return res.status(500).json({ hata: 'Test modunda TEST_CHAT_ID gerekli.' })

  try {
    // Fonksiyon sınırı 300 sn (vercel.json). 160 sn sonra yeni grup başlamaz, başlamış olan bitecek zamanı bulur.
    const ozet = await donGorevi({ db: rpc, bot, mod, testChat, sureMs: 160000 })
    console.log(`[don] ${JSON.stringify(ozet)}`)
    return res.status(200).json(ozet)
  } catch (e) {
    console.error(`[don] görev durdu: ${e.message}`)
    return res.status(500).json({ hata: e.message })
  }
}
