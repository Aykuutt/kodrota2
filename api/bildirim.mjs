// Vercel fonksiyonu: POST /api/bildirim -> kurum panelinden seçilen tarlaların çiftçilerine Telegram uyarısı.
// Gövde: { mesajlar: [{ tarla: <uuid>, metin: "..." }], not: "mühendis notu" }
// Yetki: çağıranın Supabase oturumu (Authorization: Bearer <jwt>). Tarlalar o oturumla okunur, yani satır
// bazlı yetki (RLS) gereği kurum sadece kendi çiftçilerine yazabilir. Bot anahtarı sadece burada (Vercel ortamı).
// Ortam: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, TELEGRAM_BOT_TOKEN

const URL_ = (process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const ANON = process.env.VITE_SUPABASE_ANON_KEY
const BOT = process.env.TELEGRAM_BOT_TOKEN
const UUID = /^[0-9a-f-]{36}$/

async function supabase(yol, jwt, secenek = {}) {
  const r = await fetch(`${URL_}${yol}`, {
    ...secenek,
    headers: { apikey: ANON, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json', ...secenek.headers },
  })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(j?.message || `Supabase ${r.status}`)
  return j
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ hata: 'Sadece POST.' })
  if (!URL_ || !ANON) return res.status(500).json({ hata: 'Sunucuda Supabase ayarı yok.' })
  if (!BOT) return res.status(500).json({ hata: 'Sunucuda Telegram bot anahtarı (TELEGRAM_BOT_TOKEN) yok.' })
  const jwt = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!jwt) return res.status(401).json({ hata: 'Oturum yok.' })

  const govde = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const mesajlar = (Array.isArray(govde.mesajlar) ? govde.mesajlar : [])
    .filter((m) => UUID.test(m?.tarla) && typeof m.metin === 'string')
    .slice(0, 300)
  const not = String(govde.not || '').trim().slice(0, 500)
  if (!mesajlar.length) return res.status(400).json({ hata: 'Gönderilecek tarla yok.' })

  try {
    // Kurum adı ve tarlalar: çağıranın yetkisiyle (başka kurumun tarlası gelmez)
    const [kurum] = await supabase('/rest/v1/kurumlar?select=ad&limit=1', jwt)
    if (!kurum) return res.status(403).json({ hata: 'Bir kuruma üye değilsin.' })
    const idler = mesajlar.map((m) => m.tarla).join(',')
    const tarlalar = await supabase(`/rest/v1/tarlalar?select=id,ad,ciftci_id,ciftciler(ad,telegram_chat)&id=in.(${idler})`, jwt)
    const bul = Object.fromEntries(tarlalar.map((t) => [t.id, t]))

    // Aynı çiftçinin birden çok tarlası tek mesajda toplanır
    const kisiler = new Map()
    for (const m of mesajlar) {
      const t = bul[m.tarla]
      const chat = t?.ciftciler?.telegram_chat
      if (!chat) continue
      if (!kisiler.has(chat)) kisiler.set(chat, { ad: t.ciftciler.ad, satirlar: [] })
      kisiler.get(chat).satirlar.push(`🌾 ${t.ad || 'Tarlan'}: ${m.metin.slice(0, 600)}`)
    }

    let ulasan = 0
    for (const [chat, k] of kisiler) {
      const metin = [
        `📢 ${kurum.ad}`,
        `${k.ad ? `Merhaba ${k.ad}, ` : ''}tarlan için uyarı:`,
        '',
        ...k.satirlar,
        ...(not ? ['', `Mühendis notu: ${not}`] : []),
      ].join('\n')
      const r = await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: metin.slice(0, 4000) }),
      })
      if (r.ok) ulasan++
    }

    const gecerli = mesajlar.map((m) => m.tarla).filter((id) => bul[id])
    await supabase('/rest/v1/rpc/bildirim_kaydet', jwt, {
      method: 'POST',
      body: JSON.stringify({ p_not: not, p_tarlalar: gecerli, p_ulasan: ulasan }),
    })
    res.status(200).json({ hedef: gecerli.length, telegramli: kisiler.size, ulasan })
  } catch (e) {
    res.status(500).json({ hata: e.message })
  }
}
