// Vercel fonksiyonu: GET /api/tarla?sinir=lon,lat;lon,lat;...
// Seçilen tarlanın uydu sahnesini üretir. Vercel'de kalıcı disk olmadığı için görüntüler cevabın içine
// gömülür (data URL). Aynı tarla 12 saat boyunca Vercel'in önbelleğinden (CDN) gelir.
// CDSE_CLIENT_ID ve CDSE_CLIENT_SECRET, Vercel proje ayarlarındaki ortam değişkenlerinden okunur.

import { sinirCoz, sahneUret, gomulu } from '../uydu-servis/tarla.mjs'

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ hata: 'Sadece GET.' })

  let noktalar
  try {
    noktalar = sinirCoz(req.query.sinir)
  } catch (e) {
    return res.status(400).json({ hata: e.message })
  }

  try {
    const t0 = Date.now()
    const sonuc = await sahneUret(noktalar)
    console.log(`[tarla] ${sonuc.sahne.anahtar}: ${sonuc.sahne.tarihler.length} görüntü, ${((Date.now() - t0) / 1000).toFixed(1)} sn`)
    res.setHeader('Cache-Control', 'public, s-maxage=43200, stale-while-revalidate=86400')
    return res.status(200).json(gomulu(sonuc))
  } catch (e) {
    console.error(`[hata] ${e.message}`)
    return res.status(500).json({ hata: 'Uydu verisi alınamadı. Biraz sonra tekrar dene.' })
  }
}
