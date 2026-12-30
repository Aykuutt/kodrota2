// Zamanlanmış görevlerin ortak girişi (api/don-uyarisi.mjs, api/sabah-sorusu.mjs).
// Yetki: Authorization: Bearer <CRON_SECRET> (Vercel zamanlanmış görevde kendisi ekler).
// Ortam: CRON_SECRET, SUPABASE_SECRET_KEY, VITE_SUPABASE_URL, TELEGRAM_BOT_TOKEN, TEST_CHAT_ID,
//        DON_UYARI_MODU ("canli" yazılmadıkça test modu)
import { createHash, timingSafeEqual } from 'node:crypto'
import { anahtarAyikla } from './telegram-gonder.mjs'
import { rpc, gizliAnahtarVar } from './supabase.mjs'
import { uyariModu, testSohbeti } from './uyari-modu.mjs'

const ozetle = (s) => createHash('sha256').update(String(s)).digest()

export const gorevAdresi = (ad, gorev) => async function handler(req, res) {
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
    const ozet = await gorev({ db: rpc, bot, mod, testChat, sureMs: 160000 })
    console.log(`[${ad}] ${JSON.stringify(ozet)}`)
    return res.status(200).json(ozet)
  } catch (e) {
    console.error(`[${ad}] görev durdu: ${e.message}`)
    return res.status(500).json({ hata: e.message })
  }
}
